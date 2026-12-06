"use client";

import { useT } from "@/lib/i18n";

import { useEffect } from "react";

/* Registers the Ruvren service worker after hydration.
   Production only — dev SW caching breaks HMR. */
export function SwRegister() {
  const t = useT();
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    const onLoad = () => {
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => {
          // Immediately check for updates so new SW activates and purges poisoned v1 cache
          reg.update().catch(() => {});
        })
        .catch((err) => {
          console.warn(t("ui.sw_registration_failed"), err);
        });
    };
    if (document.readyState === "complete") onLoad();
    else {
      window.addEventListener("load", onLoad);
      return () => window.removeEventListener("load", onLoad);
    }
  }, [t]);
  return null;
}
