"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  X,
  LogIn,
  LogOut,
  User as UserIcon,
  Smartphone,
  Download,
} from "lucide-react";
import { useAppStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useUserAuth } from "@/hooks/useUserAuth";
import { NAV_TAB_GROUPS, filterVisibleNavGroups } from "@/lib/navigation-tabs";
import { RuvrenLogo } from "@/components/ruvren-logo";

// Parent-hub highlighting: demoted pages light up their hub's nav item
// (Exam → Review; Planner/Goals/Sounds → Focus; Graph → Library).
function isNavActive(pathname: string | null | undefined, href: string) {
  if (!pathname) return false;
  const starts = (base: string) => pathname === base || pathname.startsWith(base + "/");
  if (href === "/") return pathname === "/" || starts("/study");
  if (href === "/subjects")
    return (
      starts("/subjects") ||
      starts("/flashcards") ||
      starts("/bundles") ||
      starts("/notes") ||
      starts("/graph")
    );
  if (href === "/review") return starts("/review") || starts("/exam");
  if (href === "/sessions")
    return (
      starts("/sessions") || starts("/plan") || starts("/goals") || starts("/sounds") || pathname === "/spotify"
    );
  return starts(href);
}

export function Sidebar() {
  const pathname = usePathname();
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const hiddenTabs = useAppStore((s) => s.hiddenTabs);
  const { sidebarOpen, toggleSidebar, mobileMenuOpen, setMobileMenuOpen } = useAppStore();
  const { user, isLoggedIn, logout, openAuthModal } = useUserAuth();
  const t = useT();
  const lang = useAppStore((s) => s.lang);
  const isLight = theme === "light";
  const isDark = theme === "obsidian";

  const activeNavGroups = filterVisibleNavGroups(NAV_TAB_GROUPS, hiddenTabs);

  // Auto-close mobile drawer on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname, setMobileMenuOpen]);

  // Close mobile drawer on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen, setMobileMenuOpen]);

  // Lock body scrolling when mobile drawer is open
  useEffect(() => {
    if (mobileMenuOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileMenuOpen]);

  if (pathname === "/focus") {
    return null;
  }

  return (
    <>
      {/* ═══════════════ Mobile Drawer Backdrop & Panel ═══════════════ */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[60] md:hidden">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-scrim/60 backdrop-blur-xs animate-in fade-in duration-200"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />

          {/* Drawer */}
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Navigation Menu"
            className="fixed inset-y-0 start-0 z-[60] flex w-72 max-w-[85vw] flex-col border-e border-border bg-bg shadow-2xl animate-in slide-in-from-start duration-200"
          >
            {/* Header */}
            <div className="flex h-16 items-center justify-between border-b border-border px-4">
              <Link
                href="/"
                onClick={() => setMobileMenuOpen(false)}
                aria-label={t("ui.openstudy_home")}
                className="flex items-center gap-2.5"
              >
                <RuvrenLogo className="h-8 w-8 object-contain shrink-0 drop-shadow-[0_2px_8px_rgba(0,102,255,0.35)]" id="mobile-sidebar-logo" />
                <span className="leading-none">
                  <span className="block text-[15px] font-bold tracking-[0.18em] text-fg">
                    RUV<span className="text-primary">REN</span>
                  </span>
                  <span className="mt-0.5 block text-[8px] font-semibold uppercase tracking-[0.22em] text-muted-fg">
                    {t("brand.tagline")}
                  </span>
                </span>
              </Link>
              <button
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-border text-muted-fg transition-colors hover:bg-surface-hover hover:text-fg"
              >
                <X size={18} />
              </button>
            </div>

            {/* Mobile APK Download Button */}
            <div className="px-4 pt-3 pb-1">
              <a
                href="/ruvren.apk"
                download="ruvren.apk"
                className="flex items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-xs font-semibold text-primary hover:bg-primary/20 active:scale-95 transition-all shadow-xs"
              >
                <span className="flex items-center gap-2">
                  <Smartphone size={16} />
                  <span>{lang === "ar" ? "تحميل تطبيق أندرويد (APK)" : "Download Android APK"}</span>
                </span>
                <Download size={14} className="opacity-80" />
              </a>
            </div>

            {/* Mobile Nav Links grouped */}
            <nav className="flex-1 space-y-5 overflow-y-auto p-4" aria-label="Mobile Navigation">
              {activeNavGroups.map((group) => (
                <div key={t(group.headingKey)}>
                  <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-fg">
                    {t(group.headingKey)}
                  </p>
                  <div className="space-y-1">
                    {group.items.map(({ href, labelKey, icon: Icon }) => {
                      const isActive = isNavActive(pathname, href);
                      return (
                        <Link
                          key={href}
                          href={href}
                          onClick={() => setMobileMenuOpen(false)}
                          aria-current={isActive ? "page" : undefined}
                          className={cn(
                            "group relative flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium tracking-tight transition-colors duration-150",
                            isActive
                              ? "bg-primary/10 text-primary border border-primary/20"
                              : "text-muted-fg hover:bg-surface-hover hover:text-fg border border-transparent"
                          )}
                        >
                          {isActive && (
                            <motion.span
                              layoutId="mobile-sidebar-pill"
                              transition={{ type: "spring", stiffness: 500, damping: 40 }}
                              className="absolute inset-y-1.5 start-0 w-1 rounded-full bg-primary"
                            />
                          )}
                          <Icon size={18} aria-hidden className="shrink-0" />
                          <span className="truncate">{t(labelKey)}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>

            {/* Footer: Theme switcher + version */}
            <div className="shrink-0 border-t border-border p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              {/* User Account / Pro Status Unified Block */}
              <div className="mb-3 space-y-2">
                {isLoggedIn && user ? (
                  <div className="flex items-center justify-between rounded-xl border border-border bg-surface p-2.5">
                    <Link
                      href="/settings"
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 hover:opacity-80 transition-opacity"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-bold text-xs border border-primary/20 bg-primary/10 text-primary overflow-hidden">
                        {user.avatarUrl ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={user.avatarUrl}
                            alt={user.fullName || user.email}
                            className="h-full w-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : user.fullName ? (
                          user.fullName[0].toUpperCase()
                        ) : (
                          <UserIcon size={14} />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="block text-xs font-bold text-fg truncate">
                          {user.fullName || user.email}
                        </span>
                        <span className="block text-[10px] text-muted-fg truncate">
                          {user.email}
                        </span>
                      </div>
                    </Link>
                    <button
                      onClick={() => {
                        logout();
                        setMobileMenuOpen(false);
                      }}
                      title={lang === "ar" ? "تسجيل الخروج" : "Log Out"}
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-border/80 text-muted-fg hover:bg-danger/10 hover:text-danger hover:border-danger/30 transition-colors shrink-0"
                    >
                      <LogOut size={13} />
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      openAuthModal("login");
                    }}
                    className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-primary/30 bg-primary/10 p-2.5 text-xs font-bold text-primary hover:bg-primary/20 transition-colors shadow-xs"
                  >
                    <LogIn size={15} />
                    <span>{lang === "ar" ? "تسجيل الدخول / ربط Google" : "Sign In / Connect Google"}</span>
                  </button>
                )}
              </div>

              <div className="mb-3 flex items-center justify-between px-1">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-fg">
                  {t("nav.appearance")}
                </p>
                <Link
                  href="/settings"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label={t("ui.all_themes_in_settings")}
                  className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-fg transition-colors hover:text-primary"
                >
                  {t("nav.all")}
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setTheme("light")}
                  aria-pressed={isLight}
                  className={cn(
                    "flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors",
                    isLight
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border text-muted-fg hover:bg-surface-hover hover:text-fg"
                  )}
                >
                  <Sun size={13} aria-hidden /> {t("nav.light")}
                </button>
                <button
                  onClick={() => setTheme("obsidian")}
                  aria-pressed={isDark}
                  className={cn(
                    "flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors",
                    isDark
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border text-muted-fg hover:bg-surface-hover hover:text-fg"
                  )}
                >
                  <Moon size={13} aria-hidden /> {t("nav.dark")}
                </button>
              </div>
              <nav
                className="mt-3 flex items-center gap-3 px-1"
                aria-label={t("settings.legalTitle")}
              >
                <Link
                  href="/about"
                  onClick={() => setMobileMenuOpen(false)}
                  className="text-[10px] font-semibold text-muted-fg transition-colors hover:text-primary"
                >
                  {t("legal.about")}
                </Link>
                <Link
                  href="/privacy"
                  onClick={() => setMobileMenuOpen(false)}
                  className="text-[10px] font-semibold text-muted-fg transition-colors hover:text-primary"
                >
                  {t("legal.privacy")}
                </Link>
                <Link
                  href="/terms"
                  onClick={() => setMobileMenuOpen(false)}
                  className="text-[10px] font-semibold text-muted-fg transition-colors hover:text-primary"
                >
                  {t("legal.terms")}
                </Link>
              </nav>
              <p className="mt-3 px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-fg/50">
                v2.0 · Ruvren
              </p>
            </div>
          </aside>
        </div>
      )}

      {/* ═══════════════ Desktop Collapsible Sidebar ═══════════════ */}
    <aside
      className={cn(
        "relative hidden h-full shrink-0 flex-col border-e border-border bg-surface transition-[width] duration-200 ease-out md:flex",
        sidebarOpen ? "w-60" : "w-[68px]"
      )}
    >
      {/* Wordmark + collapse */}
      <div className="flex h-16 items-center justify-between border-b border-border px-4">
        {sidebarOpen && (
          <Link href="/" aria-label={t("ui.openstudy_home")} className="flex items-center gap-2.5">
            <RuvrenLogo className="h-8 w-8 object-contain shrink-0 drop-shadow-[0_2px_8px_rgba(0,102,255,0.35)]" id="desktop-sidebar-logo" />
            <span className="leading-none">
              <span className="block text-[15px] font-bold tracking-[0.18em] text-fg">
                RUV<span className="text-primary">REN</span>
              </span>
              <span className="mt-0.5 block text-[8px] font-semibold uppercase tracking-[0.22em] text-muted-fg">
                {t("brand.tagline")}
              </span>
            </span>
          </Link>
        )}
        <button
          onClick={toggleSidebar}
          aria-expanded={sidebarOpen}
          aria-label={sidebarOpen ? t("ui.collapse_sidebar") : lang === "ar" ? "توسيع القائمة" : "Expand sidebar"}
          className="rounded-lg p-2 text-muted-fg transition-colors hover:bg-surface-hover hover:text-fg"
        >
          {sidebarOpen ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-6 overflow-y-auto p-3" aria-label="Main">
        {activeNavGroups.map((group) => (
          <div key={t(group.headingKey)}>
            {sidebarOpen && (
              <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-fg">
                {t(group.headingKey)}
              </p>
            )}
            <div className="space-y-1">
              {group.items.map(({ href, labelKey, icon: Icon }) => {
                const isActive = isNavActive(pathname, href);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-label={t(labelKey)}
                    title={!sidebarOpen ? t(labelKey) : undefined}
                    data-testid={href === "/" ? "nav-home" : `nav-${href.slice(1)}`}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "group relative flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium tracking-tight transition-colors duration-150",
                      isActive
                        ? "bg-primary/10 text-primary border border-primary/20"
                        : "text-muted-fg hover:bg-surface-hover hover:text-fg",
                      !sidebarOpen && "justify-center px-0"
                    )}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="sidebar-pill"
                        transition={{ type: "spring", stiffness: 500, damping: 40 }}
                        className="absolute inset-y-1.5 start-0 w-1 rounded-full bg-primary"
                      />
                    )}
                    <Icon size={18} aria-hidden className="shrink-0" />
                    {sidebarOpen && <span className="truncate">{t(labelKey)}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom: User Account + Pro Upgrade + theme switcher + version */}
      <div className="shrink-0 border-t border-border p-3">
        {/* User Account & Pro Status Unified Block */}
        {sidebarOpen ? (
          <div className="mb-3 space-y-2">
            {isLoggedIn && user ? (
              <div className="flex items-center justify-between rounded-xl border border-border bg-surface p-2.5">
                <Link
                  href="/settings"
                  className="flex items-center gap-2.5 min-w-0 flex-1 hover:opacity-80 transition-opacity"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-bold text-xs border border-primary/20 bg-primary/10 text-primary overflow-hidden">
                    {user.avatarUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={user.avatarUrl}
                        alt={user.fullName || user.email}
                        className="h-full w-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : user.fullName ? (
                      user.fullName[0].toUpperCase()
                    ) : (
                      <UserIcon size={14} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="block text-xs font-bold text-fg truncate">
                      {user.fullName || user.email}
                    </span>
                    <span className="block text-[10px] text-muted-fg truncate">
                      {user.email}
                    </span>
                  </div>
                </Link>
                <button
                  onClick={() => logout()}
                  title={lang === "ar" ? "تسجيل الخروج" : "Log Out"}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-border/80 text-muted-fg hover:bg-danger/10 hover:text-danger hover:border-danger/30 transition-colors shrink-0"
                >
                  <LogOut size={13} />
                </button>
              </div>
            ) : (
              <button
                onClick={() => openAuthModal("login")}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/10 p-2.5 text-xs font-bold text-primary hover:bg-primary/20 transition-colors shadow-xs"
              >
                <LogIn size={15} />
                <span>{lang === "ar" ? "تسجيل الدخول / ربط Google" : "Sign In / Connect Google"}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="mb-2 flex flex-col items-center gap-1.5">
            {isLoggedIn && user ? (
              <button
                onClick={() => logout()}
                title={`${lang === "ar" ? "تسجيل الخروج:" : "Log Out:"} ${user.email}`}
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-border text-muted-fg hover:bg-danger/10 hover:text-danger hover:border-danger/30 transition-colors"
              >
                <LogOut size={15} />
              </button>
            ) : (
              <button
                onClick={() => openAuthModal("login")}
                title={lang === "ar" ? "تسجيل الدخول" : "Log In"}
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-border text-muted-fg hover:text-primary hover:border-primary transition-colors"
              >
                <LogIn size={15} />
              </button>
            )}
          </div>
        )}

        {sidebarOpen ? (
          <>
            <div className="mb-3 flex items-center justify-between px-1">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-fg">
                {t("nav.appearance")}
              </p>
              <Link
                href="/settings"
                aria-label={t("ui.all_themes_in_settings")}
                className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-fg transition-colors hover:text-primary"
              >
                {t("nav.all")}
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setTheme("light")}
                aria-pressed={isLight}
                className={cn(
                  "flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors",
                  isLight
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border text-muted-fg hover:bg-surface-hover hover:text-fg"
                )}
              >
                <Sun size={13} aria-hidden /> {t("nav.light")}
              </button>
              <button
                onClick={() => setTheme("obsidian")}
                aria-pressed={isDark}
                className={cn(
                  "flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors",
                  isDark
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border text-muted-fg hover:bg-surface-hover hover:text-fg"
                )}
              >
                <Moon size={13} aria-hidden /> {t("nav.dark")}
              </button>
            </div>
            <nav
              className="mt-3 flex items-center gap-3 px-1"
              aria-label={t("settings.legalTitle")}
            >
              <Link
                href="/about"
                className="text-[10px] font-semibold text-muted-fg transition-colors hover:text-primary"
              >
                {t("legal.about")}
              </Link>
              <Link
                href="/privacy"
                className="text-[10px] font-semibold text-muted-fg transition-colors hover:text-primary"
              >
                {t("legal.privacy")}
              </Link>
              <Link
                href="/terms"
                className="text-[10px] font-semibold text-muted-fg transition-colors hover:text-primary"
              >
                {t("legal.terms")}
              </Link>
            </nav>
            <p className="mt-3 px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-fg/50">
              v2.0 · Ruvren
            </p>
          </>
        ) : (
          <button
            onClick={() => setTheme(isLight ? "obsidian" : "light")}
            aria-label={isLight ? t("ui.switch_to_dark_mode") : t("ui.switch_to_light_mode")}
            className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-border text-muted-fg transition-colors hover:bg-surface-hover hover:text-fg"
          >
            {isLight ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
          </button>
        )}
      </div>
    </aside>

    </>
  );
}
