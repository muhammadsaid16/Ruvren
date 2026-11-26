"use client";

import { useAppStore } from "@/lib/store";

export function SkipToContent() {
  const isAr = useAppStore((s) => s.lang === "ar");
  return <a href="#main-content" className="skip-to-content">{isAr ? "انتقل إلى المحتوى" : "Skip to content"}</a>;
}
