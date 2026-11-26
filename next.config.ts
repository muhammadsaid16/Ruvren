import { withReticle } from '@reticlehq/next';
import type { NextConfig } from "next";
import path from "node:path";

const cspHeader = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.merchant.geidea.net https://merchant.geidea.net https://open.spotify.com https://sdk.scdn.co https://telegram.org https://accounts.google.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https:",
  "media-src 'self' data: blob: https:",
  "connect-src 'self' https: wss: ws: ws://localhost:* http://localhost:* https://api.merchant.geidea.net https://accounts.google.com https://api.spotify.com",
  "frame-src 'self' https://www.merchant.geidea.net https://merchant.geidea.net https://open.spotify.com https://www.youtube.com https://www.youtube-nocookie.com https://t.me https://telegram.org https://accounts.google.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const nextConfig: NextConfig = {
  async redirects() {
    return [
      // Library merge: Subjects + Flashcards + Bundles → /subjects
      // Keep deep deck page /bundles/[id]/cards reachable — do NOT catch it.
      { source: "/bundles", destination: "/subjects", permanent: false },
      // single segment only (e.g. /bundles/abc) → Library; /bundles/abc/cards stays mounted
      { source: "/bundles/:id", destination: "/subjects", permanent: false },
      { source: "/exams", destination: "/exam", permanent: false },
      { source: "/exams/:path*", destination: "/exam", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Permitted-Cross-Domain-Policies",
            value: "none",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            // camera=(self): the air-gap QR receive flow needs the camera.
            // camera=() would hard-block getUserMedia site-wide, overriding
            // the user's own Allow choice in site settings.
            value: "camera=(self), microphone=(self), geolocation=(), payment=(self \"https://merchant.geidea.net\" \"https://www.merchant.geidea.net\")",
          },
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin-allow-popups",
          },
          {
            key: "Cross-Origin-Resource-Policy",
            value: "cross-origin",
          },
          {
            key: "Cross-Origin-Embedder-Policy",
            value: "unsafe-none",
          },
          {
            key: "Content-Security-Policy",
            value: cspHeader,
          },
          {
            key: "X-XSS-Protection",
            value: "1; mode=block",
          },
        ],
      },
    ];
  },
  // Turbopack: pin the project root so dev server doesn't walk up to a parent
  // workspace/lockfile and mis-resolve modules.
  turbopack: {
    root: path.resolve(process.cwd()),
  },
  // Production build optimizations.
  experimental: {
    optimizePackageImports: ["framer-motion", "gsap", "animejs"],
  },
};

export default withReticle(nextConfig);
