import { db } from "@test-evals/db";
import { evalRuns, evalCases } from "@test-evals/db/schema/index";
import { LLMService } from "@test-evals/llm";
import { EvaluationService } from "./evaluate.service";
import { PromptStrategy, Extraction } from "@test-evals/shared";
import fs from "fs/promises";
import path from "path";
import pLimit from "p-limit";
import { v4 as uuidv4 } from "uuid";
import { eq, and } from "drizzle-orm";

export class RunnerService {
  private llm: LLMService;
  private evaluator: EvaluationService;

  constructor(apiKey: string) {
    this.llm = new LLMService(apiKey);
    this.evaluator = new EvaluationService();
  }

  async startRun(strategy: PromptStrategy, model: string, datasetFilter?: string) {
    const runId = uuidv4();
    
    await db.insert(evalRuns).values({
      id: runId,
      strategy,
      model,
      datasetFilter,
      status: "running",
    });

    // Start background processing
    this.processRun(runId, strategy, model, datasetFilter).catch(console.error);

    return runId;
  }

  private async processRun(runId: string, strategy: PromptStrategy, model: string, datasetFilter?: string) {
    const transcriptsDir = path.join(process.cwd(), "..", "..", "data", "transcripts");
    const goldDir = path.join(process.cwd(), "..", "..", "data", "gold");
    
    const files = (await fs.readdir(transcriptsDir)).filter(f => f.endsWith(".txt"));
    const limit = pLimit(5);

    const tasks = files.map((file) => limit(async () => {
      const caseId = file.replace(".txt", "");
      if (datasetFilter && !caseId.includes(datasetFilter)) return;

      // Idempotency check
      const existing = await db.query.evalCases.findFirst({
        where: and(eq(evalCases.runId, runId), eq(evalCases.transcriptId, caseId)),
      });
      if (existing) return;

      const transcript = await fs.readFile(path.join(transcriptsDir, file), "utf-8");
      const goldRaw = await fs.readFile(path.join(goldDir, `${caseId}.json`), "utf-8");
      const gold = JSON.parse(goldRaw) as Extraction;

      const startTime = Date.now();
      try {
        let result: any;
        if (strategy === "mock" as any) {
          result = {
            prediction: gold, // Perfect prediction for mock
            tokens: { input: 100, output: 50, cache_read: 0, cache_write: 0 },
            attempts: [{ role: "assistant", content: "MOCK" }],
          };
        } else {
          result = await this.llm.extract(transcript, strategy, model);
        }
        const { prediction, tokens, attempts } = result;
        const { scores, aggregate_f1 } = this.evaluator.evaluate(prediction, gold);
        const hallucinations = this.evaluator.detectHallucinations(prediction, transcript);
        const durationMs = Date.now() - startTime;

        await db.insert(evalCases).values({
          id: uuidv4(),
          runId,
          transcriptId: caseId,
          prediction,
          gold,
          scores,
          hallucinations,
          inputTokens: tokens.input,
          outputTokens: tokens.output,
          cacheReadTokens: tokens.cache_read,
          cacheWriteTokens: tokens.cache_write,
          durationMs,
        });
      } catch (error: any) {
        console.error(`Error processing case ${caseId}:`, error);
        await db.insert(evalCases).values({
          id: uuidv4(),
          runId,
          transcriptId: caseId,
          gold,
          schemaErrors: [error.message],
          durationMs: Date.now() - startTime,
        });
      }
    }));

    await Promise.all(tasks);

    // Update run status
    const cases = await db.query.evalCases.findMany({
      where: eq(evalCases.runId, runId),
    });

    const totalF1 = cases.reduce((acc, c) => acc + (c.scores as any).aggregate_f1 || 0, 0);
    const avgF1 = cases.length > 0 ? totalF1 / cases.length : 0;
    
    const totalInput = cases.reduce((acc, c) => acc + c.inputTokens, 0);
    const totalOutput = cases.reduce((acc, c) => acc + c.outputTokens, 0);
    
    // Simple cost estimation (Haiku prices)
    const cost = (totalInput * 0.25 / 1000000) + (totalOutput * 1.25 / 1000000);

    await db.update(evalRuns).set({
      status: "completed",
      aggregateF1: avgF1,
      totalTokens: totalInput + totalOutput,
      totalCost: cost,
      durationMs: 0, // Could compute from start
    }).where(eq(evalRuns.id, runId));
  }
}
