import { isOllamaEnabled } from "@/lib/ai/ollama";

/**
 * Server-side AI access enforcement for /api/ai/* routes.
 *
 * All AI features (card generation, quiz generation, note explanation,
 * image analysis, and Socratic tutoring) rely exclusively on the user's
 * own personal API key (Bring Your Own Key - BYOK).
 *
 * No server quota or user account registration is required to use AI.
 * Free users can obtain a Google Gemini key from Google AI Studio
 * with 1,000 free requests per day and zero credit card required.
 */

export const FREE_AI_DAILY_LIMIT = 1000;
export const PRO_AI_DAILY_LIMIT = 1000;

/** Session cookie name (retained for backwards-compat). */
export const AI_SESSION_COOKIE = "ruvren_session";

export type AiQuotaErrorCode =
  | "NO_API_KEY"
  | "UNAUTHENTICATED"
  | "BANNED"
  | "FREE_TIER_LIMIT_REACHED"
  | "DAILY_PRO_CAP_REACHED";

export type AiGateResult =
  | { allowed: true; userId: string; isPro: true }
  | { allowed: false; status: 400 | 401 | 403 | 429 | 503; error: AiQuotaErrorCode; message: string };

/** Session token extraction (kept for backward compatibility). */
export function extractSessionToken(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (header?.startsWith("Bearer ")) {
    const token = header.slice(7).trim();
    if (token) return token;
  }
  const cookies = req.headers.get("cookie") ?? "";
  const match = cookies.match(new RegExp(`(?:^|;\\s*)${AI_SESSION_COOKIE}=([^;]+)`));
  return match ? decodeURIComponent(match[1].trim()) : null;
}

/**
 * Gate an AI request: verifies that the caller has supplied their personal
 * API key (BYOK) via the `x-byok-key` header, or selected enabled Ollama.
 */
export async function checkAiQuota(req: Request): Promise<AiGateResult> {
  const byokProvider = req.headers.get("x-byok-provider")?.trim().toLowerCase();
  if (byokProvider === "ollama") {
    if (!isOllamaEnabled()) {
      return {
        allowed: false,
        status: 403,
        error: "NO_API_KEY",
        message: "Ollama is disabled on this Ruvren server. The server owner must set OLLAMA_ENABLED=true.",
      };
    }
    return { allowed: true, userId: "byok-ollama", isPro: true };
  }

  const byokKey = req.headers.get("x-byok-key")?.trim();
  if (byokKey && byokKey.length >= 8) {
    // Bring Your Own Key: user operates with full access on their own provider.
    return { allowed: true, userId: "byok-user", isPro: true };
  }

  return {
    allowed: false,
    status: 400,
    error: "NO_API_KEY",
    message:
      "يرجى إضافة مفتاح الـ API الخاص بك في الإعدادات لاستخدام ميزات الذكاء الاصطناعي — الموقع مجاني تماماً ولا يلزم تسجيل الدخول (يوفر Google Gemini ألف طلب مجاناً كل يوم دون بطاقة بنكية).",
  };
}

/**
 * Account for consumed AI credit.
 * In BYOK mode, this is a clean no-op because users consume their own provider quota.
 */
export async function consumeAiCredit(userId?: string, isPro?: boolean): Promise<void> {
  void userId;
  void isPro;
  // No-op under BYOK
}
