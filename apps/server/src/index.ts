import { auth } from "@test-evals/auth";
import { env } from "@test-evals/env/server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";

import { RunnerService } from "./services/runner.service";
import { db } from "@test-evals/db";
import { evalRuns, evalCases } from "@test-evals/db/schema/index";
import { eq, desc } from "drizzle-orm";

const app = new Hono();
const runner = new RunnerService(env.GOOGLE_API_KEY);

app.use(logger());
app.use(
  "/*",
  cors({
    origin: env.CORS_ORIGIN,
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  }),
);

app.on(["POST", "GET"], "/api/auth/*", (c) => auth.handler(c.req.raw));

app.get("/", (c) => {
  return c.text("OK");
});

// API v1
app.post("/api/v1/runs", async (c) => {
  const { strategy, model, dataset_filter } = await c.req.json();
  const runId = await runner.startRun(strategy, model, dataset_filter);
  return c.json({ runId });
});

app.get("/api/v1/runs", async (c) => {
  const runs = await db.query.evalRuns.findMany({
    orderBy: [desc(evalRuns.createdAt)],
  });
  return c.json(runs);
});

app.get("/api/v1/runs/:id", async (c) => {
  const id = c.req.param("id");
  const run = await db.query.evalRuns.findFirst({
    where: eq(evalRuns.id, id),
    with: {
      cases: true,
    },
  });
  if (!run) return c.json({ error: "Run not found" }, 404);
  return c.json(run);
});

export default app;
