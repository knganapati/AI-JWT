import { relations } from "drizzle-orm";
import { pgTable, text, timestamp, integer, doublePrecision, jsonb, index } from "drizzle-orm/pg-core";

export const evalRuns = pgTable("eval_runs", {
  id: text("id").primaryKey(),
  strategy: text("strategy").notNull(), // zero_shot, few_shot, cot
  model: text("model").notNull(),
  datasetFilter: text("dataset_filter"),
  status: text("status").notNull().default("running"), // running, completed, failed
  aggregateF1: doublePrecision("aggregate_f1").notNull().default(0),
  totalCost: doublePrecision("total_cost").notNull().default(0),
  totalTokens: integer("total_tokens").notNull().default(0),
  durationMs: integer("duration_ms").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const evalCases = pgTable("eval_cases", {
  id: text("id").primaryKey(),
  runId: text("run_id")
    .notNull()
    .references(() => evalRuns.id, { onDelete: "cascade" }),
  transcriptId: text("transcript_id").notNull(),
  prediction: jsonb("prediction"),
  gold: jsonb("gold").notNull(),
  scores: jsonb("scores").notNull().default({}),
  hallucinations: jsonb("hallucinations").notNull().default([]),
  schemaErrors: jsonb("schema_errors").notNull().default([]),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
  cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
  durationMs: integer("duration_ms").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  index("eval_cases_runId_idx").on(table.runId),
  index("eval_cases_transcriptId_idx").on(table.transcriptId),
]);

export const evalRunRelations = relations(evalRuns, ({ many }) => ({
  cases: many(evalCases),
}));

export const evalCaseRelations = relations(evalCases, ({ one }) => ({
  run: one(evalRuns, {
    fields: [evalCases.runId],
    references: [evalRuns.id],
  }),
}));
