"use client";

// ─── Route error boundary (app-wide) ─────────────────────────────
// Any unhandled client error inside a route segment lands here
// instead of a blank screen / raw Next.js error page. Provides
// recovery affordances (retry + safe exit) per Nielsen #9.
// Wrapped by Next.js automatically when placed at app/error.tsx.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { AlertTriangle, Home, RotateCcw, RefreshCw } from "lucide-react";
import { RuvrenLogo } from "@/components/ruvren-logo";

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useT();
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    // Surface to console for debugging; digest identifies this error
    // instance in reports without leaking user content.
    console.error("[Ruvren] Route error:", error?.digest ?? error?.message);
  }, [error]);

  const handleRetry = async () => {
    setRetrying(true);
    // If a service worker is registered, trigger an update to clear any stale/poisoned worker caches
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) await reg.update();
      } catch {}
    }
    try {
      reset();
    } catch {
      window.location.reload();
    } finally {
      setRetrying(false);
    }
  };

  const handleHardReload = () => {
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-6 p-10 text-center">
      <RuvrenLogo className="h-12 w-12" />
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-danger/10 text-danger">
        <AlertTriangle size={32} aria-hidden />
      </div>
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">{t("err.title")}</h2>
        <p className="mt-2 max-w-sm text-sm text-muted-fg">
          {t("err.body")}
        </p>
        {error?.digest && (
          <p className="mt-3 font-mono text-[10px] uppercase tracking-widest text-muted-fg">
            code: {error.digest.slice(0, 8)}
          </p>
        )}
        {error?.message && (
          <div className="mt-4 max-w-lg overflow-auto rounded-xl border border-danger/30 bg-danger/10 p-3 text-left font-mono text-xs text-danger">
            <p className="font-bold">{error.name || "Error"}: {error.message}</p>
            {error.stack && (
              <pre className="mt-2 max-h-40 overflow-auto text-[10px] text-danger/80 whitespace-pre-wrap">
                {error.stack}
              </pre>
            )}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          onClick={handleRetry}
          disabled={retrying}
          className="inline-flex items-center gap-2 rounded-full bg-primary-container px-5 py-2.5 text-sm font-bold text-on-primary-container transition-transform hover:scale-105 active:scale-95 disabled:opacity-50"
        >
          <RotateCcw size={14} aria-hidden className={retrying ? "animate-spin" : undefined} />
          {t("err.tryAgain")}
        </button>
        <button
          onClick={handleHardReload}
          className="inline-flex items-center gap-2 rounded-full border border-[#1e293b] bg-[#0b0f17] px-5 py-2.5 text-sm font-bold text-fg transition-colors hover:border-[#6366f1]"
        >
          <RefreshCw size={14} aria-hidden />
          {t("ui.reload")}
        </button>
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-full border border-[#1e293b] bg-[#111827] px-5 py-2.5 text-sm font-bold text-fg transition-colors hover:border-[#6366f1]"
        >
          <Home size={14} aria-hidden />
          {t("err.dashboard")}
        </Link>
      </div>
    </div>
  );
}
