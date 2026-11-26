"use client";
import { STORAGE_KEYS } from "@/lib/storage-keys";

/**
 * Client helpers for the authenticated /api/ai/* endpoints.
 *
 * The server enforces per-account daily quotas, so every AI fetch must carry
 * the session token. Guests (no token) get a 401 and are routed to login.
 */

const USER_TOKEN_KEY = STORAGE_KEYS.userToken;

/** Authorization header for the logged-in account, if any. */
export function aiAuthHeaders(extra?: HeadersInit): HeadersInit {
  const headers: Record<string, string> = {};
  if (extra) {
    new Headers(extra).forEach((value, key) => {
      headers[key] = value;
    });
  }
  try {
    if (typeof window !== "undefined") {
      const token = localStorage.getItem(USER_TOKEN_KEY);
      if (token) headers["Authorization"] = `Bearer ${token}`;

      // BYOK headers
      const byokKey = localStorage.getItem(STORAGE_KEYS.byokApiKey)?.trim() || "";
      const provider = localStorage.getItem(STORAGE_KEYS.byokProvider)?.trim() || "gemini";
      if (byokKey || provider === "ollama") {
        headers["x-byok-provider"] = provider;
        headers["x-byok-key"] = provider === "ollama" ? "" : byokKey;
        const model = localStorage.getItem(STORAGE_KEYS.byokModel)?.trim();
        if (model) headers["x-byok-model"] = model;
      }
      const docLang = typeof document !== "undefined" ? document.documentElement.lang : "";
      if (docLang === "ar" || docLang === "en") {
        headers["x-ruvren-lang"] = docLang;
      }
    }
  } catch {
    /* storage unavailable — request goes out unauthenticated */
  }
  return headers;
}

/** Open the AI settings tab to configure BYOK key (no login required). */
export function promptAiLogin(): void {
  if (typeof window === "undefined") return;
  window.location.href = "/settings?tab=ai";
}
