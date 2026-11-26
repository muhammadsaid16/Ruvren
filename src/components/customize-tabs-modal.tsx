"use client";

import { useEffect, useId } from "react";
import { useT } from "@/lib/i18n";
import { useAppStore } from "@/lib/store";
import {
  NAV_TAB_GROUPS,
  ALL_NAV_TABS,
  getMinimalistHiddenTabs,
  isNavTabVisible,
} from "@/lib/navigation-tabs";
import { SlidersHorizontal, X, Lock, Check, RotateCcw, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

export function CustomizeTabsModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const hiddenTabs = useAppStore((s) => s.hiddenTabs);
  const toggleTabVisibility = useAppStore((s) => s.toggleTabVisibility);
  const resetTabsVisibility = useAppStore((s) => s.resetTabsVisibility);
  const setHiddenTabs = useAppStore((s) => s.setHiddenTabs);
  const modalId = useId();

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  // Lock body scroll when open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const totalTabs = ALL_NAV_TABS.length;
  const visibleCount = ALL_NAV_TABS.filter((tab) => isNavTabVisible(tab.id, hiddenTabs)).length;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-scrim/75 backdrop-blur-md animate-in fade-in duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Card */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${modalId}-title`}
        className="relative flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl border border-border-strong ring-1 ring-border-strong/40 bg-surface-raised/95 shadow-[0_25px_60px_rgba(0,0,0,0.85)] backdrop-blur-xl animate-in zoom-in-95 duration-200 overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-start justify-between border-b border-border bg-surface/40 p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary border border-primary/20 shadow-xs">
              <SlidersHorizontal size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 id={`${modalId}-title`} className="text-base font-bold tracking-tight text-fg sm:text-lg">
                  {t("nav.customizeTabs")}
                </h2>
                <span className="rounded-full bg-primary/15 border border-primary/30 px-2.5 py-0.5 text-[10px] font-bold text-primary">
                  {t("nav.tabsVisibleCount", { visible: visibleCount, total: totalTabs })}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted-fg line-clamp-1 sm:line-clamp-none">
                {t("nav.customizeTabsSubtitle")}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-fg transition-colors hover:bg-surface-hover hover:text-fg"
          >
            <X size={16} />
          </button>
        </div>

        {/* Quick Presets Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => resetTabsVisibility()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-semibold text-fg transition-colors hover:bg-surface-hover hover:border-primary/40 shadow-xs"
            >
              <Check size={12} className="text-primary" />
              <span>{t("nav.showAllTabs")}</span>
            </button>
            <button
              onClick={() => setHiddenTabs(getMinimalistHiddenTabs())}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-semibold text-fg transition-colors hover:bg-surface-hover hover:border-amber-500/40 shadow-xs"
            >
              <Sparkles size={12} className="text-amber-400" />
              <span>{t("nav.minimalPreset")}</span>
            </button>
          </div>
          <button
            onClick={() => resetTabsVisibility()}
            className="inline-flex items-center gap-1 text-xs font-semibold text-muted-fg transition-colors hover:text-fg"
          >
            <RotateCcw size={12} />
            <span>{t("nav.resetTabs")}</span>
          </button>
        </div>

        {/* Groups and Tab Toggles List */}
        <div className="flex-1 space-y-6 overflow-y-auto p-4 sm:p-5">
          {NAV_TAB_GROUPS.map((group) => (
            <div key={group.headingKey}>
              <h3 className="mb-2 px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-muted-fg/80">
                {t(group.headingKey)}
              </h3>
              <div className="space-y-2">
                {group.items.map((tab) => {
                  const Icon = tab.icon;
                  const isLocked = Boolean(tab.locked);
                  const isVisible = isNavTabVisible(tab.id, hiddenTabs);

                  return (
                    <div
                      key={tab.id}
                      className={cn(
                        "flex items-center justify-between gap-3 rounded-xl border p-3.5 transition-all shadow-xs",
                        isVisible
                          ? "border-border bg-surface hover:border-primary/40"
                          : "border-border/80 bg-muted/30 hover:border-border"
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={cn(
                            "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors shadow-xs",
                            isVisible
                              ? "border-primary/30 bg-primary/15 text-primary"
                              : "border-border bg-surface text-muted-fg"
                          )}
                        >
                          <Icon size={18} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className={cn(
                              "text-sm font-bold truncate transition-colors",
                              isVisible ? "text-fg" : "text-fg/80"
                            )}>
                              {t(tab.labelKey)}
                            </span>
                            {isLocked && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 border border-primary/20 px-2 py-0.5 text-[9px] font-bold text-primary">
                                <Lock size={10} />
                                {t("nav.tabLocked")}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-muted-fg line-clamp-1 mt-0.5">
                            {t(tab.descKey)}
                          </p>
                        </div>
                      </div>

                      {/* Switch Toggle or Locked indicator */}
                      <div>
                        {isLocked ? (
                          <div
                            aria-label={t("nav.tabLocked")}
                            className="flex h-6 w-11 items-center justify-center rounded-full border border-primary/20 bg-primary/10 text-primary"
                          >
                            <Lock size={12} />
                          </div>
                        ) : (
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isVisible}
                            aria-label={`${t(tab.labelKey)}: ${isVisible ? t("nav.hideTab") : t("nav.showTab")}`}
                            onClick={() => toggleTabVisibility(tab.id)}
                            className={cn(
                              "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
                              isVisible
                                ? "bg-primary"
                                : "bg-muted-fg/25 dark:bg-muted-fg/20 hover:bg-muted-fg/35 border border-border/50"
                            )}
                          >
                            <span
                              className={cn(
                                "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out",
                                isVisible ? "translate-x-5 rtl:-translate-x-5" : "translate-x-0 rtl:translate-x-0"
                              )}
                            />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-border p-4 bg-muted/30">
          <button
            onClick={onClose}
            className="rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-on-primary shadow-md transition-all hover:bg-primary/90 hover:scale-[1.01] active:scale-[0.99]"
          >
            {t("nav.doneCustomizing")}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Top-level modal host mounted in layout.tsx
 */
export function CustomizeTabsModalHost() {
  const { customizeTabsModalOpen, setCustomizeTabsModalOpen } = useAppStore();

  return (
    <CustomizeTabsModal
      isOpen={customizeTabsModalOpen}
      onClose={() => setCustomizeTabsModalOpen(false)}
    />
  );
}
