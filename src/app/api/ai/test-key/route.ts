import { NextResponse } from "next/server";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { cleanApiKey } from "@/lib/ai/gateway";
import { callOllama } from "@/lib/ai/ollama";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: Request) {
  const rl = rateLimit(`ai:test-key:` + clientIp(req), 15, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many key tests. Please wait a moment." },
      { status: 429 }
    );
  }

  let body: { provider?: string; apiKey?: string; model?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const apiKey = cleanApiKey(body.apiKey);
  if (!apiKey && body.provider !== "ollama") {
    return NextResponse.json({ ok: false, error: "API Key is required" }, { status: 400 });
  }

  const provider = (body.provider || "gemini").toLowerCase();
  const customModel = body.model?.trim();
  const t0 = Date.now();

  try {
    if (provider === "ollama") {
      const result = await callOllama("Reply with OK.", undefined, false, customModel);
      return NextResponse.json({ ok: true, provider, model: result.model, elapsedMs: Date.now() - t0, message: "Ollama connected successfully!" });
    }
    if (provider === "gemini") {
      const model = customModel || "gemini-3.8-flash";
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: "Ping" }] }],
          generationConfig: { maxOutputTokens: 5 },
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`Google Gemini error (${res.status}): ${errText.slice(0, 180)}`);
      }
      return NextResponse.json({ ok: true, provider: "gemini", model, elapsedMs: Date.now() - t0, message: "Google Gemini key is valid!" });
    }

    if (provider === "groq") {
      const model = customModel || "llama-3.3-70b-versatile";
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: "Ping" }],
          max_tokens: 5,
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`Groq error (${res.status}): ${errText.slice(0, 180)}`);
      }
      return NextResponse.json({ ok: true, provider: "groq", model, elapsedMs: Date.now() - t0, message: "Groq key is valid!" });
    }

    if (provider === "openai") {
      const model = customModel || "gpt-4o-mini";
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: "Ping" }],
          max_tokens: 5,
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`OpenAI error (${res.status}): ${errText.slice(0, 180)}`);
      }
      return NextResponse.json({ ok: true, provider: "openai", model, elapsedMs: Date.now() - t0, message: "OpenAI key is valid!" });
    }

    if (provider === "anthropic") {
      const model = customModel || "claude-3-5-haiku-20241022";
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: 5,
          messages: [{ role: "user", content: "Ping" }],
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`Anthropic error (${res.status}): ${errText.slice(0, 180)}`);
      }
      return NextResponse.json({ ok: true, provider: "anthropic", model, elapsedMs: Date.now() - t0, message: "Anthropic key is valid!" });
    }

    if (provider === "openrouter") {
      const model = customModel || "meta-llama/llama-3.3-70b-instruct";
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
          "HTTP-Referer": "https://ruvren.vercel.app",
          "X-Title": "Ruvren Knowledge OS",
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: "Ping" }],
          max_tokens: 5,
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`OpenRouter error (${res.status}): ${errText.slice(0, 180)}`);
      }
      return NextResponse.json({ ok: true, provider: "openrouter", model, elapsedMs: Date.now() - t0, message: "OpenRouter key is valid!" });
    }

    return NextResponse.json({ ok: false, error: `Unsupported provider: ${provider}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message },
      { status: 400 }
    );
  }
}
