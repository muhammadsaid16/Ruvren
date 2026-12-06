import { afterEach, describe, expect, it, vi } from "vitest";
import { streamOllama } from "./ollama";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function mockStream(chunks: string[]) {
  vi.stubEnv("OLLAMA_ENABLED", "true");
  const encoder = new TextEncoder();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  }))));
}

describe("Ollama streaming", () => {
  it("emits a split final record even without a trailing newline", async () => {
    mockStream(['{"message":{"content":"First part of the answer. "}}\n{"message":', '{"content":"The final part."}}']);
    const received: string[] = [];
    const result = await streamOllama("question", undefined, "model", (piece) => received.push(piece));
    expect(received.join("")).toBe("First part of the answer. The final part.");
    expect(result).toEqual({ ok: true, model: "model" });
  });

  it("reports invalid records instead of silently dropping text", async () => {
    mockStream(['{"message": invalid}\n']);
    await expect(streamOllama("question", undefined, "model", () => {}))
      .rejects.toThrow("Ollama returned an invalid streaming response.");
  });

  it("reports an error in a final record without a newline", async () => {
    mockStream(['{"error":"model failed"}']);
    await expect(streamOllama("question", undefined, "model", () => {})).rejects.toThrow("model failed");
  });
});
