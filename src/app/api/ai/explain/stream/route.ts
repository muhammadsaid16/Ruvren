import { NextResponse } from "next/server";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { checkAiQuota, consumeAiCredit } from "@/lib/ai-quota";
import { cleanApiKey, getExplainSystemPrompt, resolveAiLang } from "@/lib/ai/gateway";
import { streamOllama } from "@/lib/ai/ollama";

// ─── POST /api/ai/explain — SSE streaming variant ───────────────
// Same guards + provider chain as route.ts, but streams tokens to the
// client as server-sent events so the explanation appears as it is
// generated (no more full wait then fake typewriter).
//
// Events:
//   { type: "meta",  model }
//   { type: "delta", text }        (repeat)
//   { type: "done",  elapsedMs }
//   { type: "error", error, message }
//
// Both Gemini (streamGenerateContent) and Groq (OpenAI-style
// stream:true) emit incremental chunks; whichever provider is used, the
// chunks are normalized to {type:"delta"} frames.

export const runtime = "nodejs";
export const maxDuration = 60;

const GEMINI_MODEL = "gemini-3.8-flash";
const GROQ_MODEL = "llama-3.3-70b-versatile";
const MIN_SOURCE_CHARS = 20;
const MAX_SOURCE_CHARS = 12_000;

function sseFrame(obj: unknown): string {
  return `data: ${JSON.stringify(obj)}\n\n`;
}

function sseStream() {
  const encoder = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
  const stream = new ReadableStream<Uint8Array>({
    start(c) { controller = c; },
  });
  return {
    stream,
    send(obj: unknown) {
      controller?.enqueue(encoder.encode(sseFrame(obj)));
    },
    close() {
      try { controller?.close(); } catch {}
    },
  };
}

async function streamGemini(apiKey: string, source: string, systemInstruction: string, out: ReturnType<typeof sseStream>, model = GEMINI_MODEL): Promise<boolean> {
  // alt=sse gives text/event-stream with data: {...} Gemini chunks.
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${apiKey}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: source }] }],
      systemInstruction: { parts: [{ text: systemInstruction }] },
      generationConfig: {
        temperature: 0.5,
        topP: 0.9,
        maxOutputTokens: 8192,
        thinkingConfig: { thinkingBudget: 0 },
      },
    }),
  });
  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => "");
    throw Object.assign(new Error(`Gemini ${res.status}. ${detail.slice(0, 280)}`), { code: res.status === 429 || res.status === 402 || res.status === 403 ? "FALLBACK" : "UPSTREAM" });
  }
  // Parse the SSE lines incrementally.
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let got = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true }).replaceAll("\r\n", "\n");
    let idx: number;
    // Gemini SSE frames end with \n\n after CR normalization; accept bare \n\n too.
    while ((idx = buf.indexOf("\n\n")) !== -1) {
      const frame = buf.slice(0, idx); buf = buf.slice(idx + 2);
      for (const line of frame.split("\n")) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const j = JSON.parse(payload) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
          const piece = j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
          if (piece) { got += piece; out.send({ type: "delta", text: piece }); }
        } catch { /* partial frame — skip */ }
      }
    }
  }
  return got.trim().length >= 30;
}

async function streamOpenAICompatible(
  endpoint: string,
  apiKey: string,
  model: string,
  source: string,
  systemInstruction: string,
  out: ReturnType<typeof sseStream>,
  extraHeaders?: Record<string, string>
): Promise<boolean> {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}`, ...extraHeaders },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemInstruction },
        { role: "user", content: source },
      ],
      temperature: 0.5,
      max_tokens: 8192,
      stream: true,
    }),
  });
  if (res.status === 429) throw Object.assign(new Error("Rate-limited (429)"), { code: "RATE_LIMIT" });
  if (!res.ok || !res.body) {
    const t = await res.text().catch(() => "");
    throw Object.assign(new Error(`API Error ${res.status}. ${t.slice(0, 280)}`), { code: "UPSTREAM" });
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let got = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, idx); buf = buf.slice(idx + 1);
      const payload = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (!payload || payload === "[DONE]") continue;
      try {
        const j = JSON.parse(payload) as { choices?: Array<{ delta?: { content?: string } }> };
        const piece = j.choices?.[0]?.delta?.content ?? "";
        if (piece) { got += piece; out.send({ type: "delta", text: piece }); }
      } catch { /* partial — skip */ }
    }
  }
  return got.trim().length >= 30;
}

async function streamGroq(apiKey: string, source: string, systemInstruction: string, out: ReturnType<typeof sseStream>, model = GROQ_MODEL): Promise<boolean> {
  return streamOpenAICompatible("https://api.groq.com/openai/v1/chat/completions", apiKey, model, source, systemInstruction, out);
}

export async function POST(req: Request) {
  // Streaming generations run long and bill the whole time, so this endpoint
  // gets a tighter cap than its sibling AI routes (10/60s).
  const rl = rateLimit(`ai:explain-stream:` + clientIp(req), 4, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { ok: false, error: "RATE_LIMIT", message: "Too many explanations in a row — wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(Math.ceil(rl.retryAfterMs / 1000)) } }
    );
  }

  const t0 = Date.now();
  const byokKey = cleanApiKey(req.headers.get("x-byok-key"));
  const byokProvider = (req.headers.get("x-byok-provider") || "gemini").toLowerCase();
  const byokModel = req.headers.get("x-byok-model")?.trim();

  const groqKey = cleanApiKey(process.env.GROQ_API_KEY);
  const geminiKey = cleanApiKey(process.env.GEMINI_API_KEY);

  let body: { text?: string; title?: string; lang?: "ar" | "en" };
  try { body = await req.json(); } catch {
    return NextResponse.json({ ok: false, error: "INVALID_OUTPUT", message: "Request body must be JSON." }, { status: 400 });
  }
  const lang = resolveAiLang(req, body.lang);
  const systemInstruction = getExplainSystemPrompt(lang);
  const title = (body.title ?? "").trim();
  const text = (body.text ?? "").trim();
  if (text.length < MIN_SOURCE_CHARS) {
    return NextResponse.json({ ok: false, error: "TEXT_TOO_SHORT", message: `Lesson is too short (${text.length} chars). Add at least ${MIN_SOURCE_CHARS} characters.` }, { status: 400 });
  }
  if (text.length > MAX_SOURCE_CHARS) {
    return NextResponse.json({ ok: false, error: "TEXT_TOO_LONG", message: `Lesson is ${text.length} chars; cap is ${MAX_SOURCE_CHARS}. Split it or use NotebookLM import.` }, { status: 413 });
  }
  const source = title
    ? `${lang === "ar" ? "العنوان" : "TITLE"}: ${title}\n\n${lang === "ar" ? "الدرس" : "LESSON"}:\n"""\n${text}\n"""`
    : `${lang === "ar" ? "الدرس" : "LESSON"}:\n"""\n${text}\n"""`;

  // Server-side quota gate runs before any LLM tokens are burned.
  const gate = await checkAiQuota(req);
  if (!gate.allowed) {
    return NextResponse.json({ ok: false, error: gate.error, message: gate.message }, { status: gate.status });
  }
  await consumeAiCredit(gate.userId, gate.isPro);

  const { stream, send, close } = sseStream();
  (async () => {
    // ─── If user brought their own key (BYOK) or local Ollama ───
    if (byokKey || byokProvider === "ollama") {
      try {
        if (byokProvider === "ollama") {
          const model = byokModel || "llama3.2";
          send({ type: "meta", model });
          const res = await streamOllama(source, systemInstruction, model, (piece) => {
            send({ type: "delta", text: piece });
          });
          if (res.ok) { send({ type: "done", elapsedMs: Date.now() - t0 }); close(); return; }
        } else if (byokProvider === "gemini") {
          const model = byokModel || GEMINI_MODEL;
          send({ type: "meta", model });
          const ok = await streamGemini(byokKey!, source, systemInstruction, { stream, send, close } as unknown as ReturnType<typeof sseStream>, model);
          if (ok) { send({ type: "done", elapsedMs: Date.now() - t0 }); close(); return; }
        } else if (byokProvider === "groq") {
          const model = byokModel || GROQ_MODEL;
          send({ type: "meta", model });
          const ok = await streamGroq(byokKey!, source, systemInstruction, { stream, send, close } as unknown as ReturnType<typeof sseStream>, model);
          if (ok) { send({ type: "done", elapsedMs: Date.now() - t0 }); close(); return; }
        } else if (byokProvider === "openai") {
          const model = byokModel || "gpt-4o-mini";
          send({ type: "meta", model });
          const ok = await streamOpenAICompatible("https://api.openai.com/v1/chat/completions", byokKey!, model, source, systemInstruction, { stream, send, close } as unknown as ReturnType<typeof sseStream>);
          if (ok) { send({ type: "done", elapsedMs: Date.now() - t0 }); close(); return; }
        } else if (byokProvider === "openrouter") {
          const model = byokModel || "meta-llama/llama-3.3-70b-instruct";
          send({ type: "meta", model });
          const ok = await streamOpenAICompatible("https://openrouter.ai/api/v1/chat/completions", byokKey!, model, source, systemInstruction, { stream, send, close } as unknown as ReturnType<typeof sseStream>, { "HTTP-Referer": "https://ruvren.vercel.app", "X-Title": "Ruvren Knowledge OS" });
          if (ok) { send({ type: "done", elapsedMs: Date.now() - t0 }); close(); return; }
        } else {
          // Default to Gemini stream
          const model = byokModel || GEMINI_MODEL;
          send({ type: "meta", model });
          const ok = await streamGemini(byokKey!, source, systemInstruction, { stream, send, close } as unknown as ReturnType<typeof sseStream>, model);
          if (ok) { send({ type: "done", elapsedMs: Date.now() - t0 }); close(); return; }
        }
        send({ type: "error", error: "INVALID_OUTPUT", message: "Provider returned an empty explanation. Please check your key or try again." }); close(); return;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        send({ type: "error", error: "BYOK_ERROR", message: `BYOK Error (${byokProvider}): ${msg.slice(0, 350)}` }); close(); return;
      }
    }

    // ─── Fall back to Server environment keys ───
    if (geminiKey) {
      try {
        send({ type: "meta", model: GEMINI_MODEL });
        const ok = await streamGemini(geminiKey, source, systemInstruction, { stream, send, close } as unknown as ReturnType<typeof sseStream>);
        if (ok) { send({ type: "done", elapsedMs: Date.now() - t0 }); close(); return; }
        throw Object.assign(new Error("Gemini returned empty/short output"), { code: "FALLBACK" });
      } catch (e) {
        const code = (e as { code?: string })?.code;
        if (code === "RATE_LIMIT" && !groqKey) {
          send({ type: "error", error: "RATE_LIMIT", message: "Gemini rate-limited. Try NotebookLM import or add your own free Gemini key in Settings." }); close(); return;
        }
        // fall through to Groq
      }
    }

    if (groqKey) {
      try {
        send({ type: "meta", model: GROQ_MODEL });
        const ok = await streamGroq(groqKey, source, systemInstruction, { stream, send, close } as unknown as ReturnType<typeof sseStream>);
        if (ok) { send({ type: "done", elapsedMs: Date.now() - t0 }); close(); return; }
        send({ type: "error", error: "INVALID_OUTPUT", message: "Provider returned an empty explanation. Try again." }); close(); return;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        const code = (e as { code?: string })?.code;
        if (code === "RATE_LIMIT") {
          send({ type: "error", error: "RATE_LIMIT", message: "Providers rate-limited. Add your own free key in Settings (Google gives 1,000 free requests/day)." }); close(); return;
        }
        send({ type: "error", error: "UPSTREAM_ERROR", message: `${msg.slice(0, 380)} — If this persists, configure your key in Settings.` }); close(); return;
      }
    }

    if (!geminiKey && !groqKey) {
      send({ type: "error", error: "NO_API_KEY", message: "No AI API key set. Add your own free key in Settings (Google gives 1,000 free requests/day)." }); close(); return;
    }
    send({ type: "error", error: "UPSTREAM_ERROR", message: "AI providers failed. Try adding your own free key in Settings." }); close();
  })();

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      "x-accel-buffering": "no",
    },
  });
}
