import { describe, expect, it, vi, beforeEach } from "vitest";

const generateQuizMock = vi.fn();
vi.mock("@/lib/ai/gateway", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/gateway")>();
  return {
    ...actual,
    generateQuiz: (...args: unknown[]) => generateQuizMock(...args),
  };
});

import { POST } from "@/app/api/ai/generate-quiz/route";
import { GatewayError } from "@/lib/ai/gateway";
beforeEach(async () => {
  const { __resetRateLimitsForTests } = await import("@/lib/rate-limit");
  __resetRateLimitsForTests();
});

function req(body: unknown = { text: "This is a valid long study text about mitochondria being the powerhouse of the cell." }) {
  return new Request("http://localhost/api/ai/generate-quiz", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-byok-key": "AIzaSyTestKey12345",
      "x-byok-provider": "gemini",
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("POST /api/ai/generate-quiz", () => {
  beforeEach(() => {
    generateQuizMock.mockReset();
  });

  it("returns 400 NO_API_KEY without an API key", async () => {
    const res = await POST(
      new Request("http://localhost/api/ai/generate-quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "This is a valid long study text for quota testing purposes." }),
      })
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("NO_API_KEY");
    expect(generateQuizMock).not.toHaveBeenCalled();
  });

  it("returns 400 for text that is too short", async () => {
    const res = await POST(req({ text: "too short" }));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("TEXT_TOO_SHORT");
  });

  it("returns 400 for invalid JSON body", async () => {
    const res = await POST(req("invalid json string"));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("INVALID_BODY");
  });

  it("returns 503 when no AI API keys are configured", async () => {
    generateQuizMock.mockRejectedValueOnce(new GatewayError("No keys", "NO_API_KEY"));
    const res = await POST(req());
    expect(res.status).toBe(503);
    const data = await res.json();
    expect(data.error).toBe("NO_API_KEY");
  });

  it("returns 429 when all providers are rate-limited", async () => {
    generateQuizMock.mockRejectedValueOnce(new GatewayError("Rate limited", "RATE_LIMIT"));
    const res = await POST(req());
    expect(res.status).toBe(429);
    const data = await res.json();
    expect(data.error).toBe("RATE_LIMIT");
  });

  it("returns 200 with generated questions on gateway success", async () => {
    const mockQuestions = [
      {
        question: "What is the powerhouse of the cell?",
        options: ["Mitochondria", "Nucleus", "Ribosome", "Golgi"],
        correctIndex: 0,
        explanation: "Mitochondria generate ATP.",
      },
    ];

    generateQuizMock.mockResolvedValueOnce({
      data: mockQuestions,
      rawText: JSON.stringify({ questions: mockQuestions }),
      provider: "groq",
      model: "llama-3.3-70b-versatile",
      elapsedMs: 250,
    });

    const res = await POST(req());
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.questions).toHaveLength(1);
    expect(data.questions[0].question).toBe("What is the powerhouse of the cell?");
    expect(data.model).toBe("llama-3.3-70b-versatile");
    expect(data.elapsedMs).toBe(250);
  });
});
