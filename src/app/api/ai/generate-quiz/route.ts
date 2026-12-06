import { NextResponse } from "next/server";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { generateQuiz, GatewayError, extractBYOKFromHeaders, resolveAiLang } from "@/lib/ai/gateway";
import { checkAiQuota, consumeAiCredit } from "@/lib/ai-quota";
import type { MCQItem } from "@/lib/ai/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_SOURCE_CHARS = 12_000;
const MIN_SOURCE_CHARS = 20;

export type { MCQItem };

interface ApiSuccess {
  ok: true;
  questions: MCQItem[];
  model: string;
  elapsedMs: number;
}
interface ApiError {
  ok: false;
  error: string;
  message: string;
}

function jsonError(body: ApiError, status: number) {
  return NextResponse.json(body, { status });
}

export async function POST(req: Request) {
  const rl = rateLimit(`ai:generate-quiz:` + clientIp(req), 10, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Too many requests — try again shortly." },
      { status: 429, headers: { "Retry-After": String(Math.ceil(rl.retryAfterMs / 1000)) } }
    );
  }

  // Server-side quota gate runs before any LLM tokens are burned.
  const gate = await checkAiQuota(req);
  if (!gate.allowed) {
    return jsonError({ ok: false, error: gate.error, message: gate.message }, gate.status);
  }

  let body: { text?: string; lang?: "ar" | "en" };
  try {
    body = await req.json();
  } catch {
    return jsonError({ ok: false, error: "INVALID_BODY", message: "Request body must be JSON." }, 400);
  }

  const lang = resolveAiLang(req, body.lang);
  const text = (body.text ?? "").trim();
  if (text.length < MIN_SOURCE_CHARS) {
    return jsonError({ ok: false, error: "TEXT_TOO_SHORT", message: `Need at least ${MIN_SOURCE_CHARS} characters.` }, 400);
  }
  if (text.length > MAX_SOURCE_CHARS) {
    return jsonError(
      { ok: false, error: "TEXT_TOO_LONG", message: `Max ${MAX_SOURCE_CHARS.toLocaleString()} chars — split into smaller chunks.` },
      413
    );
  }

  try {
    const byok = extractBYOKFromHeaders(req);
    const result = await generateQuiz(text, { byok, lang });
    if (!result.data || result.data.length === 0) {
      return jsonError({ ok: false, error: "NO_QUESTIONS", message: "The model returned no usable questions." }, 502);
    }

    await consumeAiCredit(gate.userId, gate.isPro);

    return NextResponse.json({
      ok: true,
      questions: result.data,
      model: result.model,
      elapsedMs: result.elapsedMs,
    } satisfies ApiSuccess);
  } catch (err: unknown) {
    if (err instanceof GatewayError) {
      if (err.code === "NO_API_KEY") {
        return jsonError({ ok: false, error: "NO_API_KEY", message: "No AI API keys configured on server." }, 503);
      }
      if (err.code === "RATE_LIMIT") {
        return jsonError({ ok: false, error: "RATE_LIMIT", message: "All AI providers are rate-limited. Wait a moment and retry." }, 429);
      }
      return jsonError({ ok: false, error: "UPSTREAM_ERROR", message: err.message.slice(0, 350) }, 502);
    }

    const msg = err instanceof Error ? err.message : String(err);
    return jsonError({ ok: false, error: "UPSTREAM_ERROR", message: msg.slice(0, 350) }, 502);
  }
}
