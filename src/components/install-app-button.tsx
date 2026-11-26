"use client";

import { useT } from "@/lib/i18n";
import { useEffect, useState, startTransition } from "react";
import { Download, Smartphone } from "lucide-react";
import { Button } from "@/components/ui";
import { useAppStore } from "@/lib/store";

type BIPEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export function InstallAppButton() {
  const t = useT();
  const lang = useAppStore((s) => s.lang);
  const isAr = lang === "ar";
  const [deferred, setDeferred] = useState<BIPEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BIPEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    const ua = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const standalone = window.matchMedia("(display-mode: standalone)").matches;
    startTransition(() => {
      setIsIOS(ua && !standalone);
    });
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice;
    if (choice.outcome === "accepted") setInstalled(true);
    setDeferred(null);
  };

  return (
    <div className="flex flex-wrap items-center gap-2.5 pt-1">
      {/* Android APK Direct Download */}
      <a
        href="/ruvren.apk"
        download="ruvren.apk"
        className="inline-flex items-center gap-2 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-on-primary-container shadow-xs hover:opacity-90 active:scale-95 transition-all"
      >
        <Smartphone size={14} />
        <span>{isAr ? "تحميل تطبيق أندرويد (APK)" : "Download Android APK (3.8MB)"}</span>
        <Download size={13} className="opacity-80" />
      </a>

      {/* PWA Browser Install Prompt */}
      {!installed && deferred && (
        <Button size="sm" variant="secondary" onClick={install} className="gap-1.5">
          <Download size={14} />
          {t("ui.install_app") || (isAr ? "تثبيت كـ PWA" : "Install Web App")}
        </Button>
      )}

      {/* iOS Safari Hint */}
      {isIOS && (
        <p className="text-[11px] text-muted-fg">
          {isAr
            ? "للتثبيت على آيفون: اضغط زر المشاركة ⎋ ثم اختر 'إضافة إلى الصفحة الرئيسية'"
            : "Install on iOS: Safari Share ⎋ → 'Add to Home Screen'."}
        </p>
      )}
    </div>
  );
}
