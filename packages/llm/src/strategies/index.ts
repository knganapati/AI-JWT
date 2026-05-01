import { PromptStrategy } from "@test-evals/shared";

export interface StrategyDefinition {
  name: PromptStrategy;
  systemPrompt: string;
  userPrompt: (transcript: string) => string;
}

export const strategies: Record<PromptStrategy, StrategyDefinition> = {
  zero_shot: {
    name: "zero_shot",
    systemPrompt: "You are a clinical assistant. Extract structured information from the provided transcript.",
    userPrompt: (transcript) => `Extract clinical information from this transcript:\n\n${transcript}`,
  },
  few_shot: {
    name: "few_shot",
    systemPrompt: "You are a clinical assistant. Extract structured information from the provided transcript. Follow the style of the examples.",
    userPrompt: (transcript) => `Extract clinical information from this transcript:\n\n${transcript}`,
  },
  cot: {
    name: "cot",
    systemPrompt: "You are a clinical assistant. Carefully analyze the transcript and think step-by-step before extracting structured information.",
    userPrompt: (transcript) => `Extract clinical information from this transcript. First, think about each section (chief complaint, vitals, etc.) and then provide the structured output.\n\nTranscript:\n${transcript}`,
  },
  mock: {
    name: "mock" as any,
    systemPrompt: "MOCK",
    userPrompt: (transcript) => transcript,
  },
};
