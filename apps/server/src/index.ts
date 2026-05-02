import "dotenv/config";
import { env } from "@test-evals/env/server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { createServer } from "node:http";

import { RunnerService } from "./services/runner.service";
import { db } from "@test-evals/db";
import { evalRuns, evalCases } from "@test-evals/db/schema/index";
import { eq, desc } from "drizzle-orm";
import fs from "fs/promises";
import path from "path";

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

app.get("/", (c) => {
  return c.text("OK — HealosBench Eval Server running");
});

// ── API v1 ───────────────────────────────────────────────────

// Start a new eval run
app.post("/api/v1/runs", async (c) => {
  const { strategy, model, dataset_filter } = await c.req.json();
  const runId = await runner.startRun(strategy, model || "gemini-1.5-flash", dataset_filter);
  return c.json({ runId });
});

// List all runs
app.get("/api/v1/runs", async (c) => {
  const runs = await db.query.evalRuns.findMany({
    orderBy: [desc(evalRuns.createdAt)],
  });
  return c.json(runs);
});

// Get run detail with cases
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

// Resume a run
app.post("/api/v1/runs/:id/resume", async (c) => {
  const id = c.req.param("id");
  const run = await db.query.evalRuns.findFirst({
    where: eq(evalRuns.id, id),
  });
  if (!run) return c.json({ error: "Run not found" }, 404);
  await runner.resumeRun(id, run.strategy as any, run.model, run.datasetFilter ?? undefined);
  return c.json({ status: "resumed", runId: id });
});

// Get transcript content
app.get("/api/v1/transcripts/:id", async (c) => {
  const id = c.req.param("id");
  const transcriptsDir = path.join(process.cwd(), "..", "..", "data", "transcripts");
  try {
    const content = await fs.readFile(path.join(transcriptsDir, `${id}.txt`), "utf-8");
    return c.json({ id, content });
  } catch {
    return c.json({ error: "Transcript not found" }, 404);
  }
});

// ── Start server using Node built-in http ────────────────────

const port = 8787;

const server = createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://localhost:${port}`);
  const headers = new Headers();
  if (req.headers) {
    for (const [key, value] of Object.entries(req.headers)) {
      if (value) headers.set(key, Array.isArray(value) ? value.join(", ") : value);
    }
  }

  let body: BodyInit | null = null;
  if (req.method !== "GET" && req.method !== "HEAD") {
    body = await new Promise<string>((resolve) => {
      let data = "";
      req.on("data", (chunk: Buffer) => { data += chunk.toString(); });
      req.on("end", () => resolve(data));
    });
  }

  const request = new Request(url.toString(), {
    method: req.method || "GET",
    headers,
    body,
  });

  const response = await app.fetch(request);
  
  res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
  const responseBody = await response.text();
  res.end(responseBody);
});

server.listen(port, () => {
  console.log(`🚀 HealosBench server running on http://localhost:${port}`);
});
