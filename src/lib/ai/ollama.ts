/** Server-only Ollama transport. Request headers never control the destination. */
export function isOllamaEnabled(): boolean {
  return process.env.OLLAMA_ENABLED === "true" ||
    (process.env.NODE_ENV === "development" && process.env.OLLAMA_ENABLED !== "false");
}

function resolveOllamaChatEndpoint(): string {
  if (!isOllamaEnabled()) {
    throw new Error("Ollama is disabled on this Ruvren server. The server owner must set OLLAMA_ENABLED=true.");
  }
  const base = new URL(process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434");
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password || base.search || base.hash) {
    throw new Error("Invalid server OLLAMA_BASE_URL. Use an HTTP(S) base URL without credentials, query or fragment.");
  }
  return `${base.toString().replace(/\/$/, "")}/api/chat`;
}

export async function callOllama(
  prompt: string,
  systemInstruction?: string,
  isJson = false,
  requestedModel?: string,
  images?: string[],
): Promise<{ raw: string; model: string }> {
  const endpoint = resolveOllamaChatEndpoint();
  const model = requestedModel?.trim() || "llama3.2";
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(120_000),
      body: JSON.stringify({
        model,
        stream: false,
        ...(isJson ? { format: "json" } : {}),
        messages: [
          ...(systemInstruction ? [{ role: "system", content: systemInstruction }] : []),
          { role: "user", content: prompt, ...(images && images.length > 0 ? { images } : {}) },
        ],
      }),
    });
  } catch {
    throw new Error("Cannot reach Ollama from the Ruvren server (or request timed out). Start Ollama and check OLLAMA_BASE_URL.");
  }
  if (!response.ok) {
    throw new Error(response.status === 404
      ? `Ollama model not found. Download it on the server with: ollama pull ${model}`
      : `Ollama request failed (${response.status}). Check the server and model.`);
  }
  const data = await response.json();
  const raw = data?.message?.content;
  if (typeof raw !== "string" || !raw.trim()) throw new Error("Ollama returned an empty or invalid response.");
  return { raw, model };
}

export async function streamOllama(
  prompt: string,
  systemInstruction: string | undefined,
  requestedModel: string | undefined,
  onDelta: (piece: string) => void,
): Promise<{ ok: boolean; model: string }> {
  const endpoint = resolveOllamaChatEndpoint();
  const model = requestedModel?.trim() || "llama3.2";
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(120_000),
      body: JSON.stringify({
        model,
        stream: true,
        messages: [
          ...(systemInstruction ? [{ role: "system", content: systemInstruction }] : []),
          { role: "user", content: prompt },
        ],
      }),
    });
  } catch {
    throw new Error("Cannot reach Ollama from the Ruvren server (or request timed out). Start Ollama and check OLLAMA_BASE_URL.");
  }
  if (!response.ok || !response.body) {
    throw new Error(response.status === 404
      ? `Ollama model not found. Download it on the server with: ollama pull ${model}`
      : `Ollama request failed (${response.status}). Check the server and model.`);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let got = "";
  function processLine(line: string) {
    if (!line.trim()) return;
    let chunk: { message?: { content?: string }; error?: string };
    try {
      chunk = JSON.parse(line);
    } catch {
      throw new Error("Ollama returned an invalid streaming response.");
    }
    if (chunk.error) throw new Error(chunk.error);
    const piece = chunk.message?.content ?? "";
    if (piece) {
      got += piece;
      onDelta(piece);
    }
  }
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, idx);
      buf = buf.slice(idx + 1);
      processLine(line);
    }
  }
  processLine(buf + decoder.decode());
  return { ok: got.trim().length >= 30, model };
}
