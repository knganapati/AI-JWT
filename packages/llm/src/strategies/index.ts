import type { PromptStrategy } from "@test-evals/shared";

export interface StrategyDefinition {
  name: PromptStrategy;
  systemPrompt: string;
  userPrompt: (transcript: string) => string;
}

const SCHEMA_DESCRIPTION = `
The output JSON must follow this schema exactly:
{
  "chief_complaint": "string — patient's primary reason for visit",
  "vitals": {
    "bp": "string like '120/80' or null",
    "hr": "integer or null",
    "temp_f": "number or null",
    "spo2": "integer or null"
  },
  "medications": [
    { "name": "string", "dose": "string or null", "frequency": "string or null", "route": "string (PO, IV, IM, topical, inhaled, SL, PR) or null" }
  ],
  "diagnoses": [
    { "description": "string", "icd10": "string like 'J06.9' (optional)" }
  ],
  "plan": ["string — one item per discrete action"],
  "follow_up": {
    "interval_days": "integer or null",
    "reason": "string or null"
  }
}

Rules:
- If a vital sign is not mentioned in the transcript, set it to null.
- For medications, include all medications discussed (existing, started, stopped, or changed).
- Use standard abbreviations for route: PO (oral), IV, IM, topical, inhaled, SL, PR.
- For frequency, use the exact phrasing from the transcript (e.g., "twice daily", "every 6 hours").
- For ICD-10 codes, provide them if you can confidently determine them; otherwise omit the field.
- Only include information explicitly stated in the transcript. Do NOT hallucinate or infer details.
`;

const FEW_SHOT_EXAMPLE = `
Example transcript:
"""
[Visit type: in-person follow-up]
[Vitals taken at intake: BP 138/88, HR 76, Temp 98.6, SpO2 97%]

Doctor: Good morning, how are you doing with the blood pressure medication?
Patient: I've been taking the lisinopril every day, but I still get occasional headaches.
Doctor: Your BP is 138/88 today, which is a bit high. Let's increase your lisinopril from 10 mg to 20 mg daily. I'd also like to add hydrochlorothiazide 25 mg once daily.
Patient: Okay.
Doctor: Let's check back in 4 weeks to see how the new dose is working. We'll also get a metabolic panel.
"""

Example output:
{
  "chief_complaint": "follow-up for blood pressure management with occasional headaches",
  "vitals": { "bp": "138/88", "hr": 76, "temp_f": 98.6, "spo2": 97 },
  "medications": [
    { "name": "lisinopril", "dose": "20 mg", "frequency": "daily", "route": "PO" },
    { "name": "hydrochlorothiazide", "dose": "25 mg", "frequency": "once daily", "route": "PO" }
  ],
  "diagnoses": [
    { "description": "hypertension", "icd10": "I10" }
  ],
  "plan": [
    "increase lisinopril from 10 mg to 20 mg daily",
    "add hydrochlorothiazide 25 mg once daily",
    "order metabolic panel"
  ],
  "follow_up": { "interval_days": 28, "reason": "recheck blood pressure on new medication regimen" }
}
`;

export const strategies: Record<PromptStrategy, StrategyDefinition> = {
  zero_shot: {
    name: "zero_shot",
    systemPrompt: `You are a clinical data extraction assistant. Your task is to extract structured medical information from doctor-patient transcripts into a precise JSON format.

${SCHEMA_DESCRIPTION}

Return ONLY the JSON object. No commentary, no markdown fences.`,
    userPrompt: (transcript) =>
      `Extract all clinical information from the following transcript into the structured JSON format.\n\nTranscript:\n"""\n${transcript}\n"""`,
  },

  few_shot: {
    name: "few_shot",
    systemPrompt: `You are a clinical data extraction assistant. Your task is to extract structured medical information from doctor-patient transcripts into a precise JSON format.

${SCHEMA_DESCRIPTION}

Here is an example of how to extract information from a transcript:
${FEW_SHOT_EXAMPLE}

Follow this example's style and precision. Return ONLY the JSON object. No commentary, no markdown fences.`,
    userPrompt: (transcript) =>
      `Now extract all clinical information from the following transcript using the same format as the example.\n\nTranscript:\n"""\n${transcript}\n"""`,
  },

  cot: {
    name: "cot",
    systemPrompt: `You are a clinical data extraction assistant. Your task is to carefully analyze doctor-patient transcripts and extract structured medical information.

${SCHEMA_DESCRIPTION}

Use the following step-by-step process:
1. CHIEF COMPLAINT: Identify why the patient is visiting. Summarize in a short phrase.
2. VITALS: Look for BP, HR, temperature, and SpO2 readings. Use null for any not mentioned.
3. MEDICATIONS: List every medication discussed — name, dose, frequency, route. Include existing, new, stopped, or changed medications.
4. DIAGNOSES: Identify working or confirmed diagnoses. Include ICD-10 codes if determinable.
5. PLAN: List each discrete action item from the plan.
6. FOLLOW-UP: Note the follow-up interval in days (e.g. "2 weeks" = 14 days) and reason.

Think through each step carefully, then output ONLY the final JSON object. No markdown fences.`,
    userPrompt: (transcript) =>
      `Carefully analyze the following transcript step by step. Think about each field (chief complaint, vitals, medications, diagnoses, plan, follow-up), then provide the structured JSON extraction.\n\nTranscript:\n"""\n${transcript}\n"""`,
  },

  // Mock strategy for testing
  mock: {
    name: "mock" as any,
    systemPrompt: "MOCK",
    userPrompt: (transcript) => transcript,
  },
};
