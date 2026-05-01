import { GoogleGenerativeAI, SchemaType } from "@google/generative-ai";
import { z } from "zod";
import fs from "fs/promises";
import path from "path";
import stringSimilarity from "string-similarity";

// Inline Schemas and Types to avoid import issues
const VitalsSchema = z.object({
  bp: z.string().regex(/^[0-9]{2,3}\/[0-9]{2,3}$/).nullable(),
  hr: z.number().int().min(20).max(250).nullable(),
  temp_f: z.number().min(90).max(110).nullable(),
  spo2: z.number().int().min(50).max(100).nullable(),
});

const MedicationSchema = z.object({
  name: z.string().min(1),
  dose: z.string().nullable(),
  frequency: z.string().nullable(),
  route: z.string().nullable(),
});

const DiagnosisSchema = z.object({
  description: z.string().min(1),
  icd10: z.string().regex(/^[A-Z][0-9]{2}(\.[0-9A-Z]{1,4})?$/).optional(),
});

const FollowUpSchema = z.object({
  interval_days: z.number().int().min(0).max(730).nullable(),
  reason: z.string().nullable(),
});

const ExtractionSchema = z.object({
  chief_complaint: z.string().min(1),
  vitals: VitalsSchema,
  medications: z.array(MedicationSchema),
  diagnoses: z.array(DiagnosisSchema),
  plan: z.array(z.string().min(1)),
  follow_up: FollowUpSchema,
});

type Extraction = z.infer<typeof ExtractionSchema>;

const GOOGLE_API_KEY = "AIzaSyCxc835IQgs-9w-X8qTzUR1CGnMKIjEHiA";
const genAI = new GoogleGenerativeAI(GOOGLE_API_KEY);

async function extract(transcript: string) {
  const model = genAI.getGenerativeModel({
    model: "gemini-1.5-flash",
    systemInstruction: "You are a clinical assistant. Extract structured clinical data.",
  });

  const responseSchema = {
    type: SchemaType.OBJECT,
    properties: {
      chief_complaint: { type: SchemaType.STRING },
      vitals: {
        type: SchemaType.OBJECT,
        properties: {
          bp: { type: SchemaType.STRING, nullable: true },
          hr: { type: SchemaType.INTEGER, nullable: true },
          temp_f: { type: SchemaType.NUMBER, nullable: true },
          spo2: { type: SchemaType.INTEGER, nullable: true },
        },
        required: ["bp", "hr", "temp_f", "spo2"],
      },
      medications: {
        type: SchemaType.ARRAY,
        items: {
          type: SchemaType.OBJECT,
          properties: {
            name: { type: SchemaType.STRING },
            dose: { type: SchemaType.STRING, nullable: true },
            frequency: { type: SchemaType.STRING, nullable: true },
            route: { type: SchemaType.STRING, nullable: true },
          },
          required: ["name", "dose", "frequency", "route"],
        },
      },
      diagnoses: {
        type: SchemaType.ARRAY,
        items: {
          type: SchemaType.OBJECT,
          properties: {
            description: { type: SchemaType.STRING },
            icd10: { type: SchemaType.STRING, nullable: true },
          },
          required: ["description"],
        },
      },
      plan: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
      follow_up: {
        type: SchemaType.OBJECT,
        properties: {
          interval_days: { type: SchemaType.INTEGER, nullable: true },
          reason: { type: SchemaType.STRING, nullable: true },
        },
        required: ["interval_days", "reason"],
      },
    },
    required: ["chief_complaint", "vitals", "medications", "diagnoses", "plan", "follow_up"],
  };

  const result = await model.generateContent({
    contents: [{ role: "user", parts: [{ text: transcript }] }],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: responseSchema as any,
    },
  });

  return JSON.parse(result.response.text());
}

function evaluate(prediction: Extraction, gold: Extraction) {
  // Simple F1 calculation for medications as example
  const matched = prediction.medications.filter(p => gold.medications.some(g => stringSimilarity.compareTwoStrings(p.name.toLowerCase(), g.name.toLowerCase()) > 0.8)).length;
  const precision = matched / (prediction.medications.length || 1);
  const recall = matched / (gold.medications.length || 1);
  const f1 = (2 * precision * recall) / (precision + recall || 1);
  return f1;
}

async function main() {
  const transcriptsDir = "./data/transcripts";
  const goldDir = "./data/gold";
  const files = (await fs.readdir(transcriptsDir)).filter(f => f.endsWith(".txt")).slice(0, 5); // Just 5 for test

  console.log(`Processing ${files.length} cases...`);

  for (const file of files) {
    const caseId = file.replace(".txt", "");
    const transcript = await fs.readFile(path.join(transcriptsDir, file), "utf-8");
    const gold = JSON.parse(await fs.readFile(path.join(goldDir, `${caseId}.json`), "utf-8"));

    process.stdout.write(`Case ${caseId}: `);
    try {
      const prediction = await extract(transcript);
      const f1 = evaluate(prediction, gold);
      console.log(`F1: ${f1.toFixed(3)}`);
    } catch (err: any) {
      console.log(`Error: ${err.message}`);
    }
  }
}

main().catch(console.error);
