import { NextResponse } from "next/server";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { checkAiQuota, consumeAiCredit } from "@/lib/ai-quota";
import { cleanApiKey, getExplainSystemPrompt, resolveAiLang } from "@/lib/ai/gateway";
import { callOllama } from "@/lib/ai/ollama";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_SOURCE_CHARS = 12_000;
const MIN_SOURCE_CHARS = 20;
const GEMINI_MODEL = "gemini-3.8-flash";
const GROQ_MODEL = "llama-3.3-70b-versatile";
const GEMINI_URL = (key: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${key}`;
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

interface ExplainOk {
  ok: true;
  explanation: string;
  model: string;
  elapsedMs: number;
}
interface ExplainErr {
  ok: false;
  error: "NO_API_KEY" | "TEXT_TOO_SHORT" | "TEXT_TOO_LONG" | "RATE_LIMIT" | "UPSTREAM_ERROR" | "INVALID_OUTPUT" | "UNAUTHENTICATED" | "BANNED" | "FREE_TIER_LIMIT_REACHED" | "DAILY_PRO_CAP_REACHED";
  message: string;
}

function jErr(body: ExplainErr, status: number) {
  return NextResponse.json(body, { status });
}

async function callGroqExplain(apiKey: string, source: string, systemInstruction: string): Promise<string | null> {
  const res = await fetch(GROQ_URL, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages: [
        { role: "system", content: systemInstruction },
        { role: "user", content: source },
      ],
      temperature: 0.5,
      max_tokens: 8192,
    }),
  });
  if (res.status === 429) throw Object.assign(new Error("Groq rate-limited"), { code: "RATE_LIMIT" });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`Groq ${res.status}. ${t.slice(0, 280)}`);
  }
  const j = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const raw = j.choices?.[0]?.message?.content?.trim() ?? "";
  return raw || null;
}

export async function POST(req: Request) {
  const rl = rateLimit(`ai:explain:` + clientIp(req), 10, 60_000);
  if (!rl.ok) return NextResponse.json({ error: "Too many requests — try again shortly." }, { status: 429, headers: { "Retry-After": String(Math.ceil(rl.retryAfterMs/1000)) } });

  // Server-side quota gate runs before any LLM tokens are burned.
  const gate = await checkAiQuota(req);
  if (!gate.allowed) {
    return jErr({ ok: false, error: gate.error, message: gate.message }, gate.status);
  }

  const t0 = Date.now();
  const byokKey = cleanApiKey(req.headers.get("x-byok-key"));
  const byokProvider = (req.headers.get("x-byok-provider") || "gemini").toLowerCase();
  const byokModel = req.headers.get("x-byok-model")?.trim();

  const groqKey = byokProvider === "groq" && byokKey ? byokKey : (process.env.NODE_ENV === "test" ? cleanApiKey(process.env.GROQ_API_KEY) : undefined);
  const geminiKey = byokProvider === "gemini" && byokKey ? byokKey : (process.env.NODE_ENV === "test" ? cleanApiKey(process.env.GEMINI_API_KEY) : undefined);

  let body: { text?: string; title?: string; lang?: "ar" | "en" };
  try {
    body = await req.json();
  } catch {
    return jErr({ ok: false, error: "INVALID_OUTPUT", message: "Request body must be JSON." }, 400);
  }
  const lang = resolveAiLang(req, body.lang);
  const systemInstruction = getExplainSystemPrompt(lang);
  const title = (body.title ?? "").trim();
  const text = (body.text ?? "").trim();
  if (text.length < MIN_SOURCE_CHARS) {
    return jErr(
      { ok: false, error: "TEXT_TOO_SHORT", message: `Lesson is too short (${text.length} chars). Add at least ${MIN_SOURCE_CHARS} characters.` },
      400,
    );
  }
  if (text.length > MAX_SOURCE_CHARS) {
    return jErr(
      { ok: false, error: "TEXT_TOO_LONG", message: `Lesson is ${text.length} chars; cap is ${MAX_SOURCE_CHARS}. Split it or use NotebookLM import.` },
      413,
    );
  }

  const source = title
    ? `${lang === "ar" ? "العنوان" : "TITLE"}: ${title}\n\n${lang === "ar" ? "الدرس" : "LESSON"}:\n"""\n${text}\n"""`
    : `${lang === "ar" ? "الدرس" : "LESSON"}:\n"""\n${text}\n"""`;

  if (byokProvider === "ollama") {
    try {
      const result = await callOllama(source, systemInstruction, false, byokModel);
      const cleaned = result.raw.replace(/^```(?:markdown)?\s*/i, "").replace(/```\s*$/i, "").trim();
      if (cleaned.length < 30) {
        return jErr({ ok: false, error: "INVALID_OUTPUT", message: "Explanation too short — try again." }, 502);
      }
      await consumeAiCredit(gate.userId, gate.isPro);
      return NextResponse.json({ ok: true, explanation: cleaned, model: result.model, elapsedMs: Date.now() - t0 } satisfies ExplainOk);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return jErr({ ok: false, error: "UPSTREAM_ERROR", message: msg.slice(0, 400) }, 502);
    }
  }

  // 1) Try Gemini first (primary)
  if (geminiKey) {
    try {
      const payload = {
        contents: [{ role: "user", parts: [{ text: source }] }],
        systemInstruction: { parts: [{ text: systemInstruction }] },
        generationConfig: {
          temperature: 0.5,
          topP: 0.9,
          maxOutputTokens: 8192,
          thinkingConfig: { thinkingBudget: 0 },
        },
      };
      const upstream = await fetch(GEMINI_URL(geminiKey), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (upstream.status === 429 || upstream.status === 402 || upstream.status === 403) {
        // quota/billing — fall through to Groq
        throw Object.assign(new Error(`Gemini ${upstream.status}`), { code: "FALLBACK" });
      }
      if (!upstream.ok) {
        const detail = await upstream.text().catch(() => "");
        throw Object.assign(new Error(`Gemini ${upstream.status}. ${detail.slice(0, 280)}`), { code: "FALLBACK" });
      }
      const j = (await upstream.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      const raw = j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() ?? "";
      if (raw) {
        const cleaned = raw.replace(/^```(?:markdown)?\s*/i, "").replace(/```\s*$/i, "").trim();
        if (cleaned.length >= 30) {
          await consumeAiCredit(gate.userId, gate.isPro);
          return NextResponse.json({ ok: true, explanation: cleaned, model: GEMINI_MODEL, elapsedMs: Date.now() - t0 } satisfies ExplainOk);
        }
      }
      throw Object.assign(new Error("Gemini returned empty/short output"), { code: "FALLBACK" });
    } catch (e) {
      const code = (e as { code?: string })?.code;
      // network / empty also fall through; only hard RATE_LIMIT without groq should surface as 429
      if (code !== "FALLBACK" && code !== "RATE_LIMIT") {
        // if it's a network error without groq available, surface it; otherwise fall through
        if (!groqKey) {
          const msg = e instanceof Error ? e.message : String(e);
          if (code === "RATE_LIMIT") return jErr({ ok: false, error: "RATE_LIMIT", message: "Gemini rate-limited. Credits/quota likely exhausted. Try NotebookLM import." }, 429);
          return jErr({ ok: false, error: "UPSTREAM_ERROR", message: msg.slice(0, 400) }, 502);
        }
      }
      // fall through to Groq
    }
  }

  // 2) Fallback: Groq (also works standalone when Gemini key missing/failed)
  if (groqKey) {
    try {
      const raw = await callGroqExplain(groqKey, source, systemInstruction);
      if (!raw) return jErr({ ok: false, error: "INVALID_OUTPUT", message: "Groq returned an empty explanation. Try again." }, 502);
      const cleaned = raw.replace(/^```(?:markdown)?\s*/i, "").replace(/```\s*$/i, "").trim();
      if (cleaned.length < 30) return jErr({ ok: false, error: "INVALID_OUTPUT", message: "Explanation too short — try again." }, 502);
      await consumeAiCredit(gate.userId, gate.isPro);
      return NextResponse.json({ ok: true, explanation: cleaned, model: GROQ_MODEL, elapsedMs: Date.now() - t0 } satisfies ExplainOk);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const code = (e as { code?: string })?.code;
      if (code === "RATE_LIMIT") {
        return jErr({ ok: false, error: "RATE_LIMIT", message: "Both providers rate-limited. Credits/quota likely exhausted. Use NotebookLM import as fallback." }, 429);
      }
      // Groq 403 here is often WAF on local IP — on Vercel it succeeds; still surface helpfully
      return jErr({ ok: false, error: "UPSTREAM_ERROR", message: `${msg.slice(0, 380)} — If this persists, use NotebookLM import.` }, 502);
    }
  }

  // 3) No provider available
  if (!geminiKey && !groqKey) {
    return jErr({ ok: false, error: "NO_API_KEY", message: "No AI API key set on the server. Add GEMINI_API_KEY or GROQ_API_KEY and redeploy." }, 503);
  }
  return jErr({ ok: false, error: "UPSTREAM_ERROR", message: "AI providers failed. Try NotebookLM import as fallback." }, 502);
}
