"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export function AnalyticsTracker() {
  const pathname = usePathname();
  const lastTrackedPath = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname) return;

    // Do not track internal admin dashboards or API routes
    if (pathname.startsWith("/admin") || pathname.startsWith("/api")) {
      return;
    }

    // Avoid duplicate tracks on quick re-renders of the same page
    if (lastTrackedPath.current === pathname) {
      return;
    }
    lastTrackedPath.current = pathname;

    // Fire lightweight tracking beacon asynchronously
    try {
      if (typeof window !== "undefined") {
        fetch("/api/analytics/track", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: pathname }),
          keepalive: true,
        }).catch(() => {});
      }
    } catch {
      // Fail silently without interrupting UI
    }
  }, [pathname]);

  return null;
}
