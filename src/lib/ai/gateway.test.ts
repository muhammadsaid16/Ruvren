import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

const groqCreateMock = vi.fn();
vi.mock("groq-sdk", () => {
  return {
    default: class MockGroq {
      chat = {
        completions: {
          create: (...args: unknown[]) => groqCreateMock(...args),
        },
      };
    },
  };
});

import {
  extractAndParseJson,
  generateStudyContent,
  generateFlashcards,
  generateQuiz,
  getExplainSystemPrompt,
  resolveAiLang,
  GatewayError,
} from "./gateway";
import { FlashcardsResponseSchema, QuizResponseSchema, type QuizResponse } from "./types";

describe("AI Gateway JSON Extraction & Schema Validation", () => {
  it("parses pure JSON string correctly", () => {
    const raw = JSON.stringify({ questions: [{ question: "Q1", options: ["A", "B"], correctIndex: 0, explanation: "E1" }] });
    const parsed = extractAndParseJson<QuizResponse>(raw, QuizResponseSchema);
    expect(parsed.questions).toHaveLength(1);
    expect(parsed.questions[0].question).toBe("Q1");
  });

  it("strips markdown code fences ```json ... ```", () => {
    const raw = "```json\n" + JSON.stringify({ questions: [{ question: "Q2", options: ["A", "B"], correctIndex: 0, explanation: "" }] }) + "\n```";
    const parsed = extractAndParseJson<QuizResponse>(raw, QuizResponseSchema);
    expect(parsed.questions[0].question).toBe("Q2");
  });

  it("extracts JSON when surrounded by conversational text", () => {
    const raw = "Here is your requested output:\n" + JSON.stringify({ questions: [{ question: "Q3", options: ["A", "B"], correctIndex: 0, explanation: "" }] }) + "\nHope this helps!";
    const parsed = extractAndParseJson<QuizResponse>(raw, QuizResponseSchema);
    expect(parsed.questions[0].question).toBe("Q3");
  });

  it("throws descriptive error on invalid schema", () => {
    const invalid = JSON.stringify({ questions: [{ question: "Q4", options: ["A"] }] }); // Needs >= 2 options
    expect(() => extractAndParseJson(invalid, QuizResponseSchema)).toThrowError(/Schema mismatch/);
  });
});

describe("AI Gateway Cascade Failover", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    groqCreateMock.mockReset();
    process.env.GEMINI_API_KEY = "test-gemini";
    process.env.GROQ_API_KEY = "test-groq";
    delete process.env.MISTRAL_API_KEY;
    delete process.env.GITHUB_TOKEN;
    delete process.env.OPENROUTER_API_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("throws GatewayError when no keys configured", async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GROQ_API_KEY;

    await expect(
      generateStudyContent({
        prompt: "test",
        isJson: false,
      })
    ).rejects.toThrowError(GatewayError);
  });

  it("fails over to secondary provider (Groq) when primary (Gemini) returns 429", async () => {
    // Mock global fetch for Gemini (fails with 429)
    const fetchMock = vi.fn().mockResolvedValue(new Response("Rate limited", { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);

    groqCreateMock.mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: JSON.stringify({ cards: [{ front: "F1", back: "B1" }] }),
          },
        },
      ],
    });

    const res = await generateStudyContent({
      prompt: "test prompt",
      schema: FlashcardsResponseSchema,
      isJson: true,
    });

    expect(res.provider).toBe("groq");
    expect(res.data.cards).toHaveLength(1);
    expect(res.data.cards[0].front).toBe("F1");
  });

  it("selects system prompts matching the UI language (ar vs en)", async () => {
    const reqAr = new Request("http://localhost/api/ai/explain", { headers: { "x-ruvren-lang": "ar" } });
    const reqEn = new Request("http://localhost/api/ai/explain", { headers: { "x-ruvren-lang": "en" } });

    expect(resolveAiLang(reqAr)).toBe("ar");
    expect(resolveAiLang(reqEn)).toBe("en");
    expect(resolveAiLang(reqAr, "en")).toBe("en");

    expect(getExplainSystemPrompt("en")).toContain("You are an expert tutor");
    expect(getExplainSystemPrompt("ar")).toContain("أنت معلم خبير");

    groqCreateMock.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify({ cards: [{ front: "سؤال", back: "جواب", kind: "basic" }] }) } }],
    });
    await generateFlashcards("درس تجريبي طويل بما يكفي للتوليد.", {
      lang: "ar",
      byok: { provider: "groq", apiKey: "gsk_test12345" },
    });
    const cardsArArgs = groqCreateMock.mock.calls[0]?.[0];
    expect(cardsArArgs.messages[0].content).toContain("أنت معلم خبير");

    groqCreateMock.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify({ questions: [{ question: "Q?", options: ["A", "B"], correctIndex: 0, explanation: "E" }] }) } }],
    });
    await generateQuiz("Sample study material for English prompt verification.", {
      lang: "en",
      byok: { provider: "groq", apiKey: "gsk_test12345" },
    });
    const quizEnArgs = groqCreateMock.mock.calls[1]?.[0];
    expect(quizEnArgs.messages[0].content).toContain("You are a practice quiz generator");
  });
});
