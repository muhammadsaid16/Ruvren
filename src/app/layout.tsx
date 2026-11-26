import { ReticleDev } from './reticle-dev';
import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SkipToContent } from "@/components/skip-to-content";
import { Sidebar } from "@/components/sidebar";
import { BottomNav } from "@/components/bottom-nav";
import { UndoToastHost } from "@/components/undo-toast";
import { ToastHost } from "@/components/toast";
import { ThemeEffects } from "@/components/theme-effects";
import { SwRegister } from "@/components/sw-register";
import { PageTransition } from "@/components/page-transition";
import { CommandPalette } from "@/components/command-palette";
import { StorageGuard } from "@/components/storage-guard";
import { VitalsGuard } from "@/components/vitals-guard";
import { SpotifyAudioSource, SpotifyMiniPlayer } from "@/components/spotify-embed";
import { WallpaperHost } from "@/components/wallpaper-host";
import { CustomizeTabsModalHost } from "@/components/customize-tabs-modal";
import { AuthModalHost } from "@/components/auth-modal";
import { AnalyticsTracker } from "@/components/analytics-tracker";
import { PeerSyncProvider } from "@/components/sync/peer-sync-provider";
import { ReviewNotificationWatcher } from "@/components/review-notification-watcher";
import { DEFAULT_THEME, LEGACY_THEME_MAP, THEME_IDS } from "@/lib/themes";
import { UI_OPACITY_DEFAULT, UI_OPACITY_MAX, UI_OPACITY_MIN } from "@/lib/ui-opacity";

// No-flash init: runs before hydration and puts the persisted theme, language
// and interface opacity on <html>, so the first paint is already correct.
// Generated from the shared theme catalogue — the legacy v1 name map and the
// valid-id list used to be re-typed here by hand and had already drifted from
// globals.css.
const THEME_INIT_SCRIPT = `(function(){try{
var raw=localStorage.getItem('study-prefs');
var prefs=raw?JSON.parse(raw):{};
if(!prefs||typeof prefs!=='object')prefs={};
var root=document.documentElement;
var theme=prefs.theme||${JSON.stringify(DEFAULT_THEME)};
var legacy=${JSON.stringify(LEGACY_THEME_MAP)};
if(legacy[theme]){theme=legacy[theme];try{prefs.theme=theme;localStorage.setItem('study-prefs',JSON.stringify(prefs));}catch(e){}}
if(${JSON.stringify(THEME_IDS)}.indexOf(theme)===-1)theme=${JSON.stringify(DEFAULT_THEME)};
root.setAttribute('data-theme',theme);
var lang=prefs.lang==='ar'?'ar':'en';
root.setAttribute('lang',lang);
root.setAttribute('dir',lang==='ar'?'rtl':'ltr');
var alpha=parseFloat(prefs.uiOpacity);
if(!isFinite(alpha))alpha=${UI_OPACITY_DEFAULT};
if(alpha<${UI_OPACITY_MIN})alpha=${UI_OPACITY_MIN};
if(alpha>${UI_OPACITY_MAX})alpha=${UI_OPACITY_MAX};
root.style.setProperty('--ui-alpha',String(alpha));
}catch(e){document.documentElement.setAttribute('data-theme',${JSON.stringify(DEFAULT_THEME)});}})();`;

export const metadata: Metadata = {
  metadataBase: new URL("https://ruvren.vercel.app"),
  title: {
    default: "Ruvren — Your Knowledge OS | Spaced Repetition & Study Hub",
    template: "%s | Ruvren",
  },
  description:
    "The modern, local-first Knowledge OS for students and learners. Master any subject with FSRS spaced repetition, flashcards, notes, knowledge graph, and exam simulation without paywalls.",
  keywords: [
    "Ruvren",
    "Knowledge OS",
    "Spaced Repetition",
    "FSRS",
    "Flashcards",
    "Anki alternative",
    "Quizlet alternative",
    "Study App",
    "Study OS",
    "Pomodoro timer",
    "Exam Simulator",
    "Offline study app",
  ],
  authors: [{ name: "Ruvren" }],
  creator: "Ruvren",
  publisher: "Ruvren",
  applicationName: "Ruvren",
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "https://ruvren.vercel.app",
    siteName: "Ruvren",
    title: "Ruvren — Your Knowledge OS | Spaced Repetition & Study Hub",
    description:
      "The modern, local-first Knowledge OS for students and learners. Master any subject with FSRS spaced repetition, flashcards, notes, knowledge graph, and exam simulation without paywalls.",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "Ruvren — Your Knowledge OS | Spaced Repetition & Study Hub",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Ruvren — Your Knowledge OS | Spaced Repetition & Study Hub",
    description:
      "The modern, local-first Knowledge OS for students and learners. Master any subject with FSRS spaced repetition, flashcards, notes, knowledge graph, and exam simulation without paywalls.",
    images: ["/og-image.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script id="theme-init" dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="bg-bg text-fg antialiased">{process.env.NODE_ENV === 'development' ? <ReticleDev /> : null}
        <SkipToContent />
        <WallpaperHost />
        <PeerSyncProvider>
        <div className="ui-layer flex h-dvh flex-col">
          {/* Reserves the strip the OS window buttons float in when the app is
              installed with Window Controls Overlay; zero-height everywhere
              else (see .wco-titlebar in globals.css). */}
          <div className="wco-titlebar shrink-0" aria-hidden />
          <div className="relative z-10 flex flex-1 overflow-hidden">
            <Sidebar />
            <main id="main-content" tabIndex={-1} className="app-main min-w-0 flex-1 overflow-y-auto overflow-x-hidden pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0">
              <StorageGuard />
              <PageTransition>{children}</PageTransition>
            </main>
          </div>
          <BottomNav />
          <SpotifyMiniPlayer />
          <SpotifyAudioSource />
          <UndoToastHost />
          <ToastHost />
          <CustomizeTabsModalHost />
          <AuthModalHost />
          <CommandPalette />
        </div>
        </PeerSyncProvider>
        <ThemeEffects />
        <VitalsGuard />
        <SwRegister />
        <ReviewNotificationWatcher />
        <AnalyticsTracker />
      </body>
    </html>
  );
}
