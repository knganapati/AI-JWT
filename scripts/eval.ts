import { RunnerService } from "../apps/server/src/services/runner.service";
import { env } from "../packages/env/src/server";
import { PromptStrategy } from "../packages/shared/src";

async function main() {
  const args = process.argv.slice(2);
  const strategyArg = args.find(a => a.startsWith("--strategy="))?.split("=")[1] as PromptStrategy || "zero_shot";
  const modelArg = args.find(a => a.startsWith("--model="))?.split("=")[1] || "claude-3-5-haiku";

  console.log(`Starting evaluation with strategy: ${strategyArg}, model: ${modelArg}`);
  
  const runner = new RunnerService(env.GOOGLE_API_KEY);
  const runId = await runner.startRun(strategyArg, modelArg);
  
  console.log(`Run started: ${runId}`);
  console.log(`View progress at: http://localhost:3000/dashboard`);
}

main().catch(console.error);
