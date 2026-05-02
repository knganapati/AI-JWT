import { db } from "@test-evals/db";
import { evalRuns, evalCases } from "@test-evals/db/schema/index";
import { LLMService } from "@test-evals/llm";
import { EvaluationService } from "./evaluate.service";
import type { PromptStrategy, Extraction } from "@test-evals/shared";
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
    this.processRun(runId, strategy, model, datasetFilter).catch((err) => {
      console.error(`Run ${runId} failed:`, err);
      db.update(evalRuns).set({ status: "failed" }).where(eq(evalRuns.id, runId)).catch(console.error);
    });

    return runId;
  }

  // Resume an interrupted run — only processes cases that haven't been completed yet
  async resumeRun(runId: string, strategy: PromptStrategy, model: string, datasetFilter?: string) {
    await db.update(evalRuns).set({ status: "running" }).where(eq(evalRuns.id, runId));
    
    this.processRun(runId, strategy, model, datasetFilter).catch((err) => {
      console.error(`Resumed run ${runId} failed:`, err);
      db.update(evalRuns).set({ status: "failed" }).where(eq(evalRuns.id, runId)).catch(console.error);
    });
  }

  private async processRun(runId: string, strategy: PromptStrategy, model: string, datasetFilter?: string) {
    const transcriptsDir = path.join(process.cwd(), "..", "..", "data", "transcripts");
    const goldDir = path.join(process.cwd(), "..", "..", "data", "gold");
    
    const files = (await fs.readdir(transcriptsDir)).filter(f => f.endsWith(".txt"));
    
    // Concurrency: 5 in-flight at most (no naive Promise.all on all 50)
    const limit = pLimit(5);
    const startTime = Date.now();

    const tasks = files.map((file) => limit(async () => {
      const caseId = file.replace(".txt", "");
      if (datasetFilter && !caseId.includes(datasetFilter)) return;

      // Idempotency check — skip already-completed cases (supports resume)
      const existing = await db.query.evalCases.findFirst({
        where: and(eq(evalCases.runId, runId), eq(evalCases.transcriptId, caseId)),
      });
      if (existing) {
        console.log(`⏩ Skipping ${caseId} — already exists`);
        return;
      }

      const transcript = await fs.readFile(path.join(transcriptsDir, file), "utf-8");
      const goldRaw = await fs.readFile(path.join(goldDir, `${caseId}.json`), "utf-8");
      const gold = JSON.parse(goldRaw) as Extraction;

      const caseStart = Date.now();
      try {
        let result: any;
        if ((strategy as any) === "mock") {
          result = {
            prediction: gold,
            tokens: { input: 100, output: 50, cache_read: 0, cache_write: 0 },
            attempts: [{ role: "assistant", content: "MOCK" }],
          };
        } else {
          // Rate limit retry: if we get 429, wait and retry
          let retries = 0;
          while (true) {
            try {
              result = await this.llm.extract(transcript, strategy, model);
              break;
            } catch (err: any) {
              if ((err.status === 429 || err.message?.includes("429")) && retries < 5) {
                retries++;
                const waitMs = Math.min(1000 * Math.pow(2, retries), 30000);
                console.log(`⏳ Rate limited on ${caseId}, waiting ${waitMs}ms (retry ${retries}/5)`);
                await new Promise(r => setTimeout(r, waitMs));
              } else {
                throw err;
              }
            }
          }
        }

        const { prediction, tokens, attempts } = result;
        const { scores, aggregate_f1 } = this.evaluator.evaluate(prediction, gold);
        const hallucinations = this.evaluator.detectHallucinations(prediction, transcript);
        const durationMs = Date.now() - caseStart;

        console.log(`✅ ${caseId} — F1: ${aggregate_f1.toFixed(3)}, hallucinations: ${hallucinations.length}`);

        await db.insert(evalCases).values({
          id: uuidv4(),
          runId,
          transcriptId: caseId,
          prediction,
          gold,
          scores: { ...scores, aggregate_f1 },
          hallucinations,
          schemaErrors: [],
          inputTokens: tokens.input,
          outputTokens: tokens.output,
          cacheReadTokens: tokens.cache_read,
          cacheWriteTokens: tokens.cache_write,
          durationMs,
        });
      } catch (error: any) {
        console.error(`❌ Error processing case ${caseId}:`, error.message);
        await db.insert(evalCases).values({
          id: uuidv4(),
          runId,
          transcriptId: caseId,
          prediction: null,
          gold,
          scores: {},
          hallucinations: [],
          schemaErrors: [error.message],
          inputTokens: 0,
          outputTokens: 0,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          durationMs: Date.now() - caseStart,
        });
      }
    }));

    await Promise.all(tasks);

    // Update run status
    const cases = await db.query.evalCases.findMany({
      where: eq(evalCases.runId, runId),
    });

    const validCases = cases.filter(c => c.scores && typeof (c.scores as any).aggregate_f1 === 'number');
    const totalF1 = validCases.reduce((acc, c) => acc + ((c.scores as any).aggregate_f1 || 0), 0);
    const avgF1 = validCases.length > 0 ? totalF1 / validCases.length : 0;
    
    const totalInput = cases.reduce((acc, c) => acc + (c.inputTokens || 0), 0);
    const totalOutput = cases.reduce((acc, c) => acc + (c.outputTokens || 0), 0);
    const totalCacheRead = cases.reduce((acc, c) => acc + (c.cacheReadTokens || 0), 0);
    
    // Gemini Flash pricing (very cheap): ~$0.075/1M input, $0.30/1M output
    const cost = (totalInput * 0.075 / 1_000_000) + (totalOutput * 0.30 / 1_000_000);

    const totalDurationMs = Date.now() - startTime;

    await db.update(evalRuns).set({
      status: "completed",
      aggregateF1: avgF1,
      totalTokens: totalInput + totalOutput,
      totalCost: cost,
      durationMs: totalDurationMs,
    }).where(eq(evalRuns.id, runId));

    console.log(`\n🏁 Run ${runId} completed — Avg F1: ${avgF1.toFixed(3)}, Cost: $${cost.toFixed(6)}, Duration: ${(totalDurationMs/1000).toFixed(1)}s`);
  }
}
