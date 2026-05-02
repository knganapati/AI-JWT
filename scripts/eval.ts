import { RunnerService } from "../apps/server/src/services/runner.service";
import { env } from "../packages/env/src/server";
import { PromptStrategy } from "../packages/shared/src";
import { db } from "../packages/db/src";
import { evalRuns, evalCases } from "../packages/db/src/schema/evals";
import { eq } from "drizzle-orm";

async function main() {
  const args = process.argv.slice(2);
  const strategyArg = args.find(a => a.startsWith("--strategy="))?.split("=")[1] as PromptStrategy || "zero_shot";
  const modelArg = args.find(a => a.startsWith("--model="))?.split("=")[1] || "gemini-1.5-flash";

  console.log(`\n🚀 Starting evaluation with strategy: ${strategyArg}, model: ${modelArg}`);
  
  const runner = new RunnerService(env.GOOGLE_API_KEY);
  const runId = await runner.startRun(strategyArg, modelArg);
  
  console.log(`Run ID: ${runId}`);
  console.log(`Dashboard: http://localhost:3001/dashboard\n`);

  // Poll for completion
  let completed = false;
  while (!completed) {
    const run = await db.query.evalRuns.findFirst({
      where: eq(evalRuns.id, runId),
      with: { cases: true }
    });

    if (!run) throw new Error("Run not found");

    const finished = run.cases.length;
    const total = 50; // Expected total
    process.stdout.write(`\rProgress: ${finished}/${total} cases processed...`);

    if (run.status === "completed" || run.status === "failed") {
      completed = true;
      console.log(`\n\n🏁 Run ${run.status === "completed" ? "Completed" : "Failed"}!`);
      
      if (run.status === "completed") {
        console.log("\nSummary Results:");
        console.table({
          "Strategy": run.strategy,
          "Model": run.model,
          "Avg F1 Score": run.aggregateF1.toFixed(4),
          "Total Tokens": run.totalTokens,
          "Total Cost": `$${run.totalCost.toFixed(6)}`,
          "Duration": `${(run.durationMs / 1000).toFixed(1)}s`
        });

        // Print per-field breakdown if cases exist
        if (run.cases.length > 0) {
            const firstCase = run.cases[0];
            const fields = Object.keys(firstCase.scores as object).filter(f => f !== 'aggregate_f1');
            const fieldAverages: Record<string, string> = {};
            
            fields.forEach(field => {
                const total = run.cases.reduce((acc, c) => acc + ((c.scores as any)[field] || 0), 0);
                fieldAverages[field] = (total / run.cases.length).toFixed(4);
            });
            
            console.log("\nPer-Field Average Scores:");
            console.table(fieldAverages);
        }
      }
      break;
    }

    await new Promise(r => setTimeout(r, 2000));
  }
}

main().catch(console.error);
