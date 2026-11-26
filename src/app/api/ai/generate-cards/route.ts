import { NextResponse } from "next/server";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { type XmlCard } from "@/lib/ai-import/schema";
import { generateFlashcards, GatewayError, extractBYOKFromHeaders, resolveAiLang } from "@/lib/ai/gateway";
import { checkAiQuota, consumeAiCredit } from "@/lib/ai-quota";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_SOURCE_CHARS = 8_000;
const MIN_SOURCE_CHARS = 20;

interface AiGenerateResponse {
  ok: true;
  cards: XmlCard[];
  model: string;
  elapsedMs: number;
}
interface AiGenerateError {
  ok: false;
  error: "NO_API_KEY" | "TEXT_TOO_SHORT" | "TEXT_TOO_LONG" | "RATE_LIMIT" | "UPSTREAM_ERROR" | "INVALID_OUTPUT" | "NO_CARDS" | "UNAUTHENTICATED" | "BANNED" | "FREE_TIER_LIMIT_REACHED" | "DAILY_PRO_CAP_REACHED";
  message: string;
}

function jsonError(body: AiGenerateError, status: number) {
  return NextResponse.json(body, { status });
}

export async function POST(req: Request) {
  const rl = rateLimit(`ai:generate-cards:` + clientIp(req), 10, 60_000);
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

  let body: { text?: string; topicId?: string; subjectId?: string; cardKind?: "all" | "basic" | "cloze" | "choice"; lang?: "ar" | "en" };
  try {
    body = await req.json();
  } catch {
    return jsonError({ ok: false, error: "INVALID_OUTPUT", message: "Request body must be JSON." }, 400);
  }

  const lang = resolveAiLang(req, body.lang);
  const text = (body.text ?? "").trim();
  if (text.length < MIN_SOURCE_CHARS) {
    return jsonError(
      {
        ok: false,
        error: "TEXT_TOO_SHORT",
        message: `Source text is too short (${text.length} chars). Paste at least ${MIN_SOURCE_CHARS} characters of study material.`,
      },
      400
    );
  }
  if (text.length > MAX_SOURCE_CHARS) {
    return jsonError(
      {
        ok: false,
        error: "TEXT_TOO_LONG",
        message: `Source text is ${text.length} chars; the cap is ${MAX_SOURCE_CHARS}. Split it into smaller chunks.`,
      },
      413
    );
  }

  try {
    const cardKind =
      body.cardKind === "basic" || body.cardKind === "cloze" || body.cardKind === "choice"
        ? body.cardKind
        : "all";
    const byok = extractBYOKFromHeaders(req);
    const result = await generateFlashcards(text, { cardKind, byok, lang });
    const cards = (result.data ?? []) as XmlCard[];
    if (cards.length === 0) {
      return jsonError(
        {
          ok: false,
          error: "NO_CARDS",
          message: "The model returned no usable cards.",
        },
        502
      );
    }

    await consumeAiCredit(gate.userId, gate.isPro);

    return NextResponse.json({
      ok: true,
      cards,
      model: result.model,
      elapsedMs: result.elapsedMs,
    } satisfies AiGenerateResponse);
  } catch (err: unknown) {
    if (err instanceof GatewayError) {
      if (err.code === "NO_API_KEY") {
        return jsonError(
          {
            ok: false,
            error: "NO_API_KEY",
            message: "No AI API key set. Add GEMINI_API_KEY or GROQ_API_KEY and redeploy.",
          },
          503
        );
      }
      if (err.code === "RATE_LIMIT") {
        return jsonError(
          {
            ok: false,
            error: "RATE_LIMIT",
            message: "All AI providers are rate-limited. Wait and retry.",
          },
          429
        );
      }
    }

    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("NO_CARDS_XML") || msg.includes("NO_CARDS")) {
      return jsonError(
        {
          ok: false,
          error: "NO_CARDS",
          message: "The model returned no usable cards.",
        },
        502
      );
    }

    return jsonError(
      {
        ok: false,
        error: "UPSTREAM_ERROR",
        message: msg.slice(0, 400),
      },
      502
    );
  }
}
