# HealosBench Implementation Notes

## Architecture Overview
The project is built as a TypeScript monorepo using **pnpm workspaces** (migrated from Bun for compatibility with Windows/NPM environments where Bun might not be available or disk-constrained).

### Key Components
1. **Extractor (`packages/llm`)**:
   - Uses Anthropic's **Tool Use** API to ensure structured JSON output.
   - Implements a **Retry Loop** (max 3 attempts) that feeds validation errors back to the model for self-correction.
   - Supports **Prompt Caching** via `cache_control: { type: "ephemeral" }` on the system prompt and strategies.
   - Includes 3 strategies: `zero_shot`, `few_shot`, and `cot`.

2. **Evaluator (`apps/server/src/services/evaluate.service.ts`)**:
   - **Fuzzy Matching**: Uses `string-similarity` for non-exact fields.
   - **Vitals**: Exact match with numeric tolerance (±0.2 for temperature).
   - **Set-based F1**: Custom implementation for `medications`, `diagnoses`, and `plan` items, ensuring precision/recall are correctly handled even with varying order.
   - **Hallucination Detection**: Basic grounding check verifying if predicted values (meds, diagnoses) appear in the source transcript.

3. **Runner (`apps/server/src/services/runner.service.ts`)**:
   - **Concurrency**: Limited to 5 concurrent extractions using `p-limit`.
   - **Resumability**: Each case is checked against the DB before starting; if interrupted, a restart will pick up where it left off.
   - **Idempotency**: Results are cached by `(run_id, transcript_id)`.

4. **Dashboard (`apps/web`)**:
   - A premium dark-themed dashboard using Tailwind CSS and Radix UI primitives.
   - Surfaces aggregate F1, total cost, and token usage.
   - Provides controls to trigger new runs for different strategies.

## How to Run

### 1. Environment Setup
Create `apps/server/.env`:
```env
DATABASE_URL=your_neon_postgres_url
ANTHROPIC_API_KEY=your_key
BETTER_AUTH_SECRET=32_char_secret
BETTER_AUTH_URL=http://localhost:8787
CORS_ORIGIN=http://localhost:3000
```

### 2. Install & DB Setup
```bash
pnpm install
npx turbo -F @test-evals/db db:push
```

### 3. Start Development
```bash
pnpm run dev
```

### 4. CLI Evaluation
```bash
pnpm run eval -- --strategy=cot
```

## Future Work
- **Visual Grounding**: Highlight the transcript text where grounding was found.
- **Prompt Diffs**: Compare prompt text versions directly in the dashboard.
- **Cost Estimation**: Pre-calculate token counts for few-shot examples to warn users of high costs.
