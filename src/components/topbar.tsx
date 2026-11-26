"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Search, Menu, LogIn, User as UserIcon } from "lucide-react";
import { RuvrenLogo } from "@/components/ruvren-logo";
import { useT, type Translate } from "@/lib/i18n";
import { useAppStore } from "@/lib/store";
import { useUserAuth } from "@/hooks/useUserAuth";

function greetingFor(h: number, t: Translate) {
  if (h < 5) return t("topbar.greeting.late");
  if (h < 12) return t("topbar.greeting.morning");
  if (h < 17) return t("topbar.greeting.afternoon");
  return t("topbar.greeting.evening");
}

export function TopBar({ dueCards }: { dueCards: number }) {
  const t = useT();
  const toggleMobileMenu = useAppStore((s) => s.toggleMobileMenu);
  const lang = useAppStore((s) => s.lang);
  const { user, isLoggedIn, openAuthModal } = useUserAuth();
  const [now, setNow] = useState<Date | null>(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    const raf = requestAnimationFrame(() => setNow(new Date()));
    const iv = setInterval(() => setNow(new Date()), 30_000);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(iv);
    };
  }, []);

  const search = () => {
    const query = q.trim();
    if (!query) return;
    window.dispatchEvent(new CustomEvent("open-command-palette", { detail: { query } }));
    setQ("");
  };

  const greeting = now ? greetingFor(now.getHours(), t) : t("topbar.welcomeBack");
  const firstName = user?.fullName?.trim().split(/\s+/)[0];
  const dateStr = now
    ? now.toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US", {
        weekday: "long",
        month: "short",
        day: "numeric",
      })
    : "";

  return (
    <header className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-4 shadow-sm md:px-5 md:py-3.5">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <button
          onClick={toggleMobileMenu}
          aria-label={t("ui.open_sidebar")}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border text-muted-fg transition-colors hover:bg-surface-hover hover:text-fg md:hidden"
        >
          <Menu size={16} />
        </button>
        <div className="flex h-10 w-10 shrink-0 items-center justify-center">
          <RuvrenLogo className="h-9 w-9 object-contain" id="topbar-logo" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span className="text-base font-bold tracking-tight text-fg">Ruvren</span>
            {dueCards > 0 && (
              <Link
                href="/review"
                className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 hover:bg-primary/20 px-2.5 py-0.5 text-xs font-semibold text-primary transition-colors"
                title={t("topbar.due")}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                <span>
                  {dueCards} {t("topbar.due")}
                </span>
              </Link>
            )}
          </div>
          <p className="mt-0.5 truncate text-xs font-medium text-muted-fg">
            {firstName
              ? lang === "ar"
                ? `${greeting} يا ${firstName}، ${dateStr}`
                : `${greeting}, ${firstName} · ${dateStr}`
              : now
                ? `${greeting}، ${dateStr}`
                : greeting}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <button type="button" aria-label={t("topbar.search")} onClick={() => window.dispatchEvent(new CustomEvent("open-command-palette"))} className="flex size-11 items-center justify-center rounded-xl border border-border text-muted-fg transition-colors hover:bg-surface-hover hover:text-fg sm:hidden"><Search size={18} aria-hidden /></button>
        <label className="relative hidden h-11 w-full max-w-md items-center rounded-xl border border-border-strong bg-bg hover:bg-muted focus-within:border-primary focus-within:bg-surface focus-within:ring-2 focus-within:ring-primary/20 sm:flex lg:w-72 transition-colors">
          <Search size={15} aria-hidden className="absolute start-3.5 text-muted-fg" />
          <input
            id="global-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") search();
            }}
            placeholder={t("topbar.search")}
            aria-label={t("topbar.search")}
            className="w-full bg-transparent ps-10 pe-4 text-sm text-fg placeholder:text-muted-fg outline-none"
          />
        </label>
        {isLoggedIn && user ? (
          <Link
            href="/settings"
            title={user.email}
            className="relative flex items-center gap-2 rounded-full border border-border bg-surface-raised p-1 pe-3 transition-colors hover:border-primary/50"
          >
            <span className="relative flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-primary/15 text-xs font-bold text-primary">
              {user.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.avatarUrl}
                  alt={user.fullName || user.email}
                  className="h-full w-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : user.fullName ? (
                user.fullName[0].toUpperCase()
              ) : (
                <UserIcon size={13} />
              )}
              <span className="absolute bottom-0 right-0 h-2 w-2 rounded-full bg-secondary ring-2 ring-surface" />
            </span>
            <span className="hidden max-w-[100px] truncate text-xs font-bold text-fg sm:inline">
              {user.fullName || user.email.split("@")[0]}
            </span>
          </Link>
        ) : (
          <button
            onClick={() => openAuthModal("login")}
            className="flex min-h-11 items-center gap-2 rounded-xl bg-primary-container px-4 py-2 text-sm font-semibold text-on-primary-container shadow-sm transition-colors hover:brightness-110"
          >
            <LogIn size={14} />
            <span>{t("auth.login")}</span>
          </button>
        )}
      </div>
    </header>
  );
}
