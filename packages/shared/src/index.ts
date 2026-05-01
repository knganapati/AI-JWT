import { z } from "zod";

export const VitalsSchema = z.object({
  bp: z.string().regex(/^[0-9]{2,3}\/[0-9]{2,3}$/).nullable(),
  hr: z.number().int().min(20).max(250).nullable(),
  temp_f: z.number().min(90).max(110).nullable(),
  spo2: z.number().int().min(50).max(100).nullable(),
});

export const MedicationSchema = z.object({
  name: z.string().min(1),
  dose: z.string().nullable(),
  frequency: z.string().nullable(),
  route: z.string().nullable(),
});

export const DiagnosisSchema = z.object({
  description: z.string().min(1),
  icd10: z.string().regex(/^[A-Z][0-9]{2}(\.[0-9A-Z]{1,4})?$/).optional(),
});

export const FollowUpSchema = z.object({
  interval_days: z.number().int().min(0).max(730).nullable(),
  reason: z.string().nullable(),
});

export const ExtractionSchema = z.object({
  chief_complaint: z.string().min(1),
  vitals: VitalsSchema,
  medications: z.array(MedicationSchema),
  diagnoses: z.array(DiagnosisSchema),
  plan: z.array(z.string().min(1)),
  follow_up: FollowUpSchema,
});

export type Extraction = z.infer<typeof ExtractionSchema>;
export type Vitals = z.infer<typeof VitalsSchema>;
export type Medication = z.infer<typeof MedicationSchema>;
export type Diag = z.infer<typeof DiagnosisSchema>;
export type FollowUp = z.infer<typeof FollowUpSchema>;

export type PromptStrategy = "zero_shot" | "few_shot" | "cot";

export interface EvalRun {
  id: string;
  strategy: PromptStrategy;
  model: string;
  dataset_filter?: string;
  status: "running" | "completed" | "failed";
  aggregate_f1: number;
  total_cost: number;
  total_tokens: number;
  duration_ms: number;
  created_at: string;
}

export interface EvalCase {
  id: string;
  run_id: string;
  transcript_id: string;
  prediction: Extraction | null;
  gold: Extraction;
  scores: Record<string, number>;
  hallucinations: string[];
  schema_errors: string[];
  tokens: {
    input: number;
    output: number;
    cache_read: number;
    cache_write: number;
  };
  duration_ms: number;
}
