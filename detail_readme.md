# HealosBench - Detailed Architecture and Workflow

This document provides an in-depth breakdown of the architecture, approach, and data flow used to implement the **HealosBench Clinical Extraction Eval Harness**.

## 🏗️ 1. Architecture Overview

The system is a monorepo built using **Turborepo** with a **Next.js** frontend dashboard, a **Hono** backend server, and a series of shared workspace packages.

### Workspace Packages:
- **`@test-evals/llm`**: A thin wrapper around the **Google Gemini SDK** (migrated from Anthropic per requirements). It implements prompt strategies (`zero_shot`, `few_shot`, `cot`), robust schema enforcement through `responseSchema`, and a retry loop for JSON validation failures.
- **`@test-evals/db`**: Database configuration using **Drizzle ORM** connected to a **Neon PostgreSQL** database. Contains the schema for tracking evaluation runs and individual case outcomes.
- **`@test-evals/shared`**: Strongly typed schemas defined using **Zod**. This guarantees that the JSON extracted by the LLM strictly conforms to the clinical extraction schema.
- **`@test-evals/env`**: Environment variable validation using `@t3-oss/env-core`.

### Applications:
- **`apps/server`**: A lightweight Hono API server running on port `8787` using Node's native HTTP module. It coordinates evaluation runs, triggers the LLM, validates data, evaluates predictions using fuzzy matching and F1 scores, and manages concurrency.
- **`apps/web`**: A modern **Next.js** application serving as the evaluation dashboard. It displays aggregate statistics, a detailed list of cases, side-by-side JSON diffs, and a powerful "Compare View" to determine the winning prompt strategy.

---

## ⚙️ 2. Step-by-Step Approach & Implementation

### Step 1: Upgrading the LLM Engine to Gemini
The instructions provided `GOOGLE_API_KEY` and requested Gemini.
1. Replaced the `@anthropic-ai/sdk` with `@google/generative-ai` in `packages/llm`.
2. Mapped the clinical JSON schema into a strict `SchemaType` object native to Gemini to enforce structured JSON output out-of-the-box (`responseMimeType: "application/json"`).
3. Created three distinct prompt strategies in `packages/llm/src/strategies/index.ts`:
   - **`zero_shot`**: Basic extraction.
   - **`few_shot`**: Added a comprehensive example transcript and the expected JSON payload to train the model on expected formats (e.g. standardizing "PO", "BID").
   - **`cot` (Chain-of-Thought)**: Added step-by-step thinking instructions before yielding the JSON.

### Step 2: The Evaluator Service
Implemented accurate per-field metrics in `apps/server/src/services/evaluate.service.ts`:
- **Chief Complaint**: String similarity threshold.
- **Vitals**: Exact match with a numeric tolerance of `±0.2` for temperature.
- **Medications & Diagnoses**: Implemented a **Set-based F1 Score** algorithm. Two medications are considered a match if their normalized dosage, frequency, and fuzzy-matched names align.
- **Hallucination Detection**: Built a grounding checker that verifies if extracted entities (like medication names or diagnoses) appear in the source transcript, flagging them if missing.

### Step 3: The Runner Service
Built a robust orchestration layer in `apps/server/src/services/runner.service.ts`:
- **Concurrency**: Processed exactly 5 transcripts in parallel using `p-limit`. Avoided naive `Promise.all` over 50 items.
- **Rate-Limiting (429s)**: Integrated exponential backoff if the Gemini API rate limits the process.
- **Idempotency & Resumability**: Checks the database before calling the LLM. If the case `transcriptId` already exists for a specific `runId`, it skips it. A `/resume` endpoint leverages this to gracefully recover from crashes.
- **Cost Estimation**: Calculates estimated run costs dynamically based on Gemini 1.5 Flash pricing.

### Step 4: Full-Stack Integration
1. **Database**: Pointed Drizzle ORM to the provided Neon PostgreSQL instance. Pushed the schema using `drizzle-kit push`.
2. **Server Migration**: Transitioned the Hono backend to utilize `@hono/node-server` via the native `node:http` API to maximize compatibility and avoid complex bindings.
3. **Frontend Dashboard**: Built a robust Next.js dashboard completely bypassing auth (as it was an optional stretch goal) to guarantee instant accessibility. 
   - **List View**: Displays historical runs and metrics.
   - **Compare View**: Allows the user to select two distinct runs (e.g., Zero-Shot vs Few-Shot) and mathematically computes the per-field deltas to declare a clear "Winner".

---

## 🔄 3. Data Flow

1. **Trigger**: User clicks "Run Few-Shot" on the Dashboard.
2. **API Call**: Web app sends a `POST /api/v1/runs` with `{ "strategy": "few_shot" }` to the Hono Server.
3. **Database Init**: Server generates a `runId` and saves the pending run to the Neon DB.
4. **Processing**: The Runner Service reads 50 `*.txt` transcripts from the filesystem.
5. **LLM Generation**: Transcripts are streamed 5-at-a-time to Gemini. The LLM processes the text and yields a structured JSON object.
6. **Validation & Retry**: If the JSON is malformed, a Zod validation error is fed back to the LLM (up to 3 attempts).
7. **Evaluation**: The predicted JSON is compared against the `gold/*.json` files. Set F1 scores and hallucinations are computed.
8. **Storage**: The detailed case metrics and token usage are pushed to the Neon Postgres database.
9. **UI Refresh**: The Next.js dashboard polls the server, automatically updating with the final cost, F1 scores, and a detailed breakdown of all 50 cases.

---

## 🚀 4. How to Run Locally

### Environment Variables
**Backend (`apps/server/.env`)**
\`\`\`env
DATABASE_URL=postgresql://neondb_owner:npg_4kVjgwpreH9h@ep-calm-wind-am7ya4lk.c-5.us-east-1.aws.neon.tech/neondb?sslmode=require
GOOGLE_API_KEY=AIzaSy...
CORS_ORIGIN=http://localhost:3000
\`\`\`

**Frontend (`apps/web/.env`)**
\`\`\`env
NEXT_PUBLIC_SERVER_URL=http://localhost:8787
\`\`\`

### Start Instructions
1. Install dependencies:
   \`\`\`bash
   npm install
   \`\`\`
   *(Or `bun install` / `pnpm install` depending on your environment)*
2. Start the Server:
   \`\`\`bash
   cd apps/server
   npm run dev
   \`\`\`
   *(Starts Hono on http://localhost:8787)*
3. Start the Web Dashboard:
   \`\`\`bash
   cd apps/web
   npm run dev
   \`\`\`
   *(Starts Next.js on http://localhost:3001)*

Navigate to `http://localhost:3001/dashboard` to run evaluations and view results!
