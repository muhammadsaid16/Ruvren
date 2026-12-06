import { z } from "zod";

export type AIProvider = "gemini" | "groq" | "mistral" | "github" | "openrouter" | "openai" | "anthropic" | "ollama";

export type FlashcardKindPreference = "all" | "basic" | "cloze" | "choice";

export interface GatewayResult<T> {
  data: T;
  rawText: string;
  provider: AIProvider;
  model: string;
  elapsedMs: number;
}

export interface GenerateStudyContentOptions<T> {
  prompt: string;
  systemInstruction?: string;
  schema?: z.ZodSchema<T>;
  parser?: (raw: string) => T;
  isJson?: boolean;
  taskName?: string;
  preferredProvider?: AIProvider;
  byok?: {
    provider?: string;
    apiKey?: string;
    model?: string;
  };
}

// ─── Shared Schemas ──────────────────────────────────────────────────

export const FlashcardItemSchema = z.object({
  front: z.string().min(1).max(2000),
  back: z.string().min(1).max(8000),
  frontDescription: z.string().max(2000).optional(),
  backDescription: z.string().max(2000).optional(),
  description: z.string().max(2000).optional(),
  meaning: z.string().max(2000).optional(),
  example: z.string().max(2000).optional(),
  type: z.string().max(200).optional(),
  tags: z.array(z.string().min(1).max(50)).max(20).optional(),
  difficulty: z.number().int().min(1).max(5).optional(),
  kind: z.enum(["basic", "cloze", "choice"]).optional(),
  choices: z.array(z.string().min(1).max(300)).max(8).optional(),
});
export type FlashcardItem = z.infer<typeof FlashcardItemSchema>;

export const FlashcardsResponseSchema = z.object({
  cards: z.array(FlashcardItemSchema).min(1),
});
export type FlashcardsResponse = z.infer<typeof FlashcardsResponseSchema>;

export const MCQItemSchema = z.object({
  question: z.string().min(1).max(500),
  options: z.array(z.string().min(1).max(500)).min(2).max(8),
  correctIndex: z.number().int().min(0).max(7).default(0),
  explanation: z.string().max(1000).default(""),
});
export type MCQItem = z.infer<typeof MCQItemSchema>;

export const QuizResponseSchema = z.object({
  questions: z.array(MCQItemSchema).min(1),
});
export type QuizResponse = z.infer<typeof QuizResponseSchema>;
