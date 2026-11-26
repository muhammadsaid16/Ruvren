'use client';
import { useEffect } from 'react';
import { useAppStore } from '@/lib/store';
import { getDexieSetting, setDexieSetting } from '@/lib/dexie-storage';

// The SDK's own seen-flag lives in localStorage and is written when the user
// skips or finishes the tour — but localStorage is exactly what mobile Safari
// and embedded webviews wipe, which is why the tour kept reappearing on every
// fresh session. Mirror it into Dexie's settings table (durable) and restore
// it BEFORE reticle.connect() so mountTour() sees the flag and stays quiet.
const TOUR_SEEN_LS_KEY = 'reticle.tour.seen.ruvren-f0e64937';
const TOUR_SEEN_DB_KEY = 'reticle:tour_seen';

async function mirrorTourSeen(): Promise<void> {
  try {
    if (typeof window === 'undefined') return;
    if (window.localStorage.getItem(TOUR_SEEN_LS_KEY)) {
      // Seen in this browser → make it durable for the day localStorage dies.
      await setDexieSetting(TOUR_SEEN_DB_KEY, true);
      return;
    }
    const seen = await getDexieSetting<boolean>(TOUR_SEEN_DB_KEY);
    if (seen) {
      // Durable flag exists but localStorage was wiped → restore it so the
      // returning user is not re-toured.
      window.localStorage.setItem(TOUR_SEEN_LS_KEY, '1');
    }
  } catch {
    // Best-effort mirror; the SDK's own behavior is unchanged on failure.
  }
}

/** Dev-only: connect Reticle + install the React adapter, after hydration. */
export function ReticleDev() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;
    void import('@reticlehq/react').then(
      ({ reticle, install, registerCapabilities, registerStore }) => {
        install();
        void mirrorTourSeen();
        // Both provided by withReticle() in next.config. The bridge rejects a connect with no token;
        // the root makes source paths repo-relative instead of absolute.
        const token = process.env.NEXT_PUBLIC_RETICLE_TOKEN;
        const root = process.env.NEXT_PUBLIC_RETICLE_ROOT;
        // withReticle() finds the daemon serving this project on every dev-server start. It wins over
        // any port written into this file at install time, so moving the daemon needs no edit here.
        const url = process.env.NEXT_PUBLIC_RETICLE_URL;
        reticle.connect({
          projectId: 'ruvren-f0e64937', ...(url ? { url } : {}),
          ...(token ? { token } : {}),
          ...(root ? { root } : {}),
        });

        registerStore('app', useAppStore);
        registerCapabilities({
          testids: [], // none found; add data-testid to your key elements
          signals: [], // names you pass to reticle.signal()
          stores: ['app'], // the keys you registered above
        });
      },
    );
  }, []);
  return (
    <style>{`
      @media (max-width: 767px) {
        [data-reticle-overlay] [data-reticle-dock]:not([data-dragged="1"]) {
          bottom: calc(5rem + env(safe-area-inset-bottom)) !important;
        }
      }
    `}</style>
  );
}
