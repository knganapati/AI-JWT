import { GoogleGenerativeAI, SchemaType } from "@google/generative-ai";
import type { Extraction, PromptStrategy } from "@test-evals/shared";
import { ExtractionSchema } from "@test-evals/shared";
import { strategies } from "./strategies";

export class LLMService {
  private genAI: GoogleGenerativeAI;

  constructor(apiKey: string) {
    this.genAI = new GoogleGenerativeAI(apiKey);
  }

  async extract(
    transcript: string,
    strategyName: PromptStrategy,
    modelName: string = "gemini-1.5-flash"
  ): Promise<{
    prediction: Extraction;
    tokens: {
      input: number;
      output: number;
      cache_read: number;
      cache_write: number;
    };
    attempts: any[];
  }> {
    const strategy = strategies[strategyName];
    const attempts: any[] = [];
    let retryCount = 0;
    const maxRetries = 3;

    const model = this.genAI.getGenerativeModel({
      model: modelName,
      generationConfig: {
        responseMimeType: "application/json",
      },
    });

    // Gemini doesn't always need "tools" for simple JSON extraction if we use responseMimeType
    // but the README asked for tool use / structured output. 
    // Gemini 1.5 supports response_schema which is even better.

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
        plan: { type: SchemaType.ARRAY, items: { SchemaType: SchemaType.STRING } },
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

    let chat = model.startChat({
      history: [],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: responseSchema as any,
      },
    });

    const systemPrompt = strategy.systemPrompt;
    const userPrompt = strategy.userPrompt(transcript);

    // Gemini 1.5 Flash supports system instructions
    const modelWithSystem = this.genAI.getGenerativeModel({
      model: modelName,
      systemInstruction: systemPrompt,
    });

    let currentInput = userPrompt;

    while (retryCount <= maxRetries) {
      const result = await modelWithSystem.generateContent({
        contents: [{ role: "user", parts: [{ text: currentInput }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: responseSchema as any,
        },
      });

      const response = await result.response;
      const text = response.text();
      
      attempts.push({
        role: "assistant",
        content: text,
      });

      try {
        const rawExtraction = JSON.parse(text);
        const validation = ExtractionSchema.safeParse(rawExtraction);

        if (validation.success) {
          return {
            prediction: validation.data,
            tokens: {
              input: response.usageMetadata?.promptTokenCount || 0,
              output: response.usageMetadata?.candidatesTokenCount || 0,
              cache_read: 0, // Gemini caching is handled differently
              cache_write: 0,
            },
            attempts,
          };
        }

        // Retry logic with error feedback
        retryCount++;
        if (retryCount > maxRetries) {
          throw new Error(`Failed after ${maxRetries} retries: ${JSON.stringify(validation.error.format())}`);
        }
        currentInput = `Validation failed: ${JSON.stringify(validation.error.format())}. Please correct the extraction and provide only the JSON.`;
      } catch (e: any) {
        retryCount++;
        if (retryCount > maxRetries) throw e;
        currentInput = `Invalid JSON: ${e.message}. Please provide the extraction in correct JSON format following the schema.`;
      }
    }

    throw new Error("Unreachable");
  }
}
