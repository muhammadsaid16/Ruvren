import { describe, expect, it, vi, beforeEach } from "vitest";

const generateStudyContentMock = vi.fn();
vi.mock("@/lib/ai/gateway", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/gateway")>();
  return {
    ...actual,
    generateStudyContent: (...args: unknown[]) => generateStudyContentMock(...args),
  };
});

import { POST } from "@/app/api/ai/tutor/route";

beforeEach(async () => {
  const { __resetRateLimitsForTests } = await import("@/lib/rate-limit");
  __resetRateLimitsForTests();
});

function req(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/ai/tutor", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-byok-provider": "gemini",
      "x-byok-key": "AIzaSyFakeKeyForTest12345",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("POST /api/ai/tutor", () => {
  beforeEach(() => {
    generateStudyContentMock.mockReset();
  });

  it("returns 400 NO_API_KEY without an API key", async () => {
    const res = await POST(
      new Request("http://localhost/api/ai/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "probe", topic: "FSRS algorithm" }),
      })
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("NO_API_KEY");
    expect(generateStudyContentMock).not.toHaveBeenCalled();
  });

  it("bypasses quota check when valid BYOK key is provided", async () => {
    generateStudyContentMock.mockResolvedValueOnce({
      data: {
        clarifiedGoal: "Master FSRS algorithm",
        diagnosticQuestions: [{ id: "1", question: "What is FSRS?", purpose: "Test prior recall" }],
        overviewNote: "Let's start!",
      },
      rawText: "{}",
      provider: "gemini",
      model: "gemini-3.8-flash",
      elapsedMs: 120,
    });

    const res = await POST(
      new Request("http://localhost/api/ai/tutor", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-byok-provider": "gemini",
          "x-byok-key": "AIzaSyFakeKeyForTest12345",
        },
        body: JSON.stringify({ action: "probe", topic: "FSRS algorithm" }),
      })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.data.clarifiedGoal).toBe("Master FSRS algorithm");
  });

  it("handles 'side_question' crisp answering action", async () => {
    generateStudyContentMock.mockResolvedValueOnce({
      data: { answer: "Entropy is a measure of molecular randomness." },
      rawText: "{}",
      provider: "gemini",
      model: "gemini-3.8-flash",
      elapsedMs: 80,
    });

    const res = await POST(
      req({
        action: "side_question",
        sideQuestion: "What is entropy?",
        currentStepContext: "Thermodynamics step 2",
      })
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.data.answer).toContain("Entropy");
  });

  it("returns 400 for unknown actions", async () => {
    const res = await POST(req({ action: "non_existent_action" }));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("UNKNOWN_ACTION");
  });

  it("uses English systemInstruction when lang is en and Arabic when lang is ar", async () => {
    generateStudyContentMock.mockResolvedValue({
      data: {
        clarifiedGoal: "Goal",
        diagnosticQuestions: [{ id: "q1", question: "Q?", options: ["A", "B"], purpose: "P" }],
        overviewNote: "Note",
      },
      rawText: "{}",
      provider: "gemini",
      model: "gemini-3.8-flash",
      elapsedMs: 50,
    });

    await POST(req({ action: "probe", topic: "FSRS", lang: "en" }));
    expect(generateStudyContentMock.mock.calls[0]?.[0]?.systemInstruction).toContain("You are the Ruvren Socratic Tutor");

    await POST(req({ action: "probe", topic: "FSRS", lang: "ar" }));
    expect(generateStudyContentMock.mock.calls[1]?.[0]?.systemInstruction).toContain("أنت المعلم السقراطي الذكي");
  });
});
