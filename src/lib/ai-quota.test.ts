import { describe, expect, it, afterEach } from "vitest";
import { checkAiQuota, consumeAiCredit } from "./ai-quota";

function reqWithByok(key: string | null, provider = "gemini") {
  const headers: Record<string, string> = {};
  if (key !== null) {
    headers["x-byok-key"] = key;
    headers["x-byok-provider"] = provider;
  } else if (provider === "ollama") {
    headers["x-byok-provider"] = "ollama";
  }
  return new Request("http://localhost/api/ai/generate-cards", {
    method: "POST",
    headers,
    body: JSON.stringify({ text: "x".repeat(100) }),
  });
}

describe("BYOK AI Gate (Bring Your Own Key)", () => {
  const prevOllamaEnabled = process.env.OLLAMA_ENABLED;

  afterEach(() => {
    if (prevOllamaEnabled === undefined) {
      delete process.env.OLLAMA_ENABLED;
    } else {
      process.env.OLLAMA_ENABLED = prevOllamaEnabled;
    }
  });

  it("rejects requests without an API key with 400 NO_API_KEY", async () => {
    const gate = await checkAiQuota(reqWithByok(null));
    expect(gate.allowed).toBe(false);
    if (!gate.allowed) {
      expect(gate.status).toBe(400);
      expect(gate.error).toBe("NO_API_KEY");
      expect(gate.message).toContain("إضافة مفتاح الـ API الخاص بك");
    }
  });

  it("rejects requests with an invalid/too-short API key (< 8 chars)", async () => {
    const gate = await checkAiQuota(reqWithByok("short"));
    expect(gate.allowed).toBe(false);
    if (!gate.allowed) {
      expect(gate.status).toBe(400);
      expect(gate.error).toBe("NO_API_KEY");
    }
  });

  it("allows BYOK requests without session authentication or quotas", async () => {
    const gate = await checkAiQuota(reqWithByok("AIzaSyTestGoogleGeminiKey123456"));
    expect(gate.allowed).toBe(true);
    if (gate.allowed) {
      expect(gate.userId).toBe("byok-user");
      expect(gate.isPro).toBe(true);
      await expect(consumeAiCredit(gate.userId, gate.isPro)).resolves.toBeUndefined();
    }
  });

  it("rejects Ollama requests with 403 when OLLAMA_ENABLED is not true in test/prod", async () => {
    delete process.env.OLLAMA_ENABLED;
    const gate = await checkAiQuota(reqWithByok(null, "ollama"));
    expect(gate.allowed).toBe(false);
    if (!gate.allowed) {
      expect(gate.status).toBe(403);
      expect(gate.error).toBe("NO_API_KEY");
    }
  });

  it("allows Ollama requests without an API key when OLLAMA_ENABLED=true", async () => {
    process.env.OLLAMA_ENABLED = "true";
    const gate = await checkAiQuota(reqWithByok("", "ollama"));
    expect(gate.allowed).toBe(true);
    if (gate.allowed) {
      expect(gate.userId).toBe("byok-ollama");
      expect(gate.isPro).toBe(true);
    }
  });
});
