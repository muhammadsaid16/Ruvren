"use client";

// ─── Focus Mode backgrounds ───────────────────────────────────────────
// The visual engines behind the Focus page: the looping live-video wallpaper
// and the two animated canvas scenes. Split out of app/focus/page.tsx, which
// was carrying the page component and its ~180 lines of self-contained
// rendering code in one file. Nothing here reads page state, so all three are
// pure presentational components that mount, draw, and tear down on their own.

import { useEffect, useRef } from "react";
import { LIVE_WALLPAPERS } from "@/lib/live-wallpaper-cache";

export type FocusScene =
  | "aurora"
  | "rain"
  | "hill-sea"
  | "falling-blossom"
  | "twilight-beach"
  | "underwater-gallery"
  | "wallpaper";

// ════════════════════════════════════════════════════════════════════
// ── LIVE VIDEO & CANVAS ENGINES ──
// ════════════════════════════════════════════════════════════════════

// ── Live 4K Video Wallpaper Engine (Cached or Streaming) ──
export function LiveVideoBackground({
  scene,
  cachedBlobUrls,
}: {
  scene: FocusScene;
  cachedBlobUrls: Record<string, string>;
}) {
  const meta = LIVE_WALLPAPERS.find((w) => w.id === scene);
  if (!meta) return null;

  const src = cachedBlobUrls[meta.videoUrl] || meta.videoUrl;

  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <video
        key={src}
        src={src}
        poster={meta.poster}
        autoPlay
        loop
        muted
        playsInline
        className="h-full w-full object-cover"
      />
    </div>
  );
}

// ── Interactive Aurora Borealis Canvas ──
export function AuroraCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId: number;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", onResize);

    let step = 0;
    const render = () => {
      step += 0.008;
      ctx.fillStyle = "#040D14";
      ctx.fillRect(0, 0, width, height);

      const g1 = ctx.createLinearGradient(0, height * 0.2, width, height * 0.8);
      g1.addColorStop(0, "rgba(16, 185, 129, 0.22)");
      g1.addColorStop(0.5, "rgba(6, 182, 212, 0.28)");
      g1.addColorStop(1, "rgba(99, 102, 241, 0.15)");
      ctx.fillStyle = g1;

      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let x = 0; x <= width; x += 20) {
        const y = Math.sin(x * 0.003 + step) * 90 + Math.cos(x * 0.002 - step * 0.5) * 60 + height * 0.45;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();

      const g2 = ctx.createLinearGradient(width, height * 0.1, 0, height * 0.9);
      g2.addColorStop(0, "rgba(147, 51, 234, 0.20)");
      g2.addColorStop(0.5, "rgba(16, 185, 129, 0.25)");
      g2.addColorStop(1, "rgba(5, 150, 105, 0)");
      ctx.fillStyle = g2;

      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let x = 0; x <= width; x += 25) {
        const y = Math.cos(x * 0.004 + step * 1.2) * 80 + Math.sin(x * 0.002 + step) * 50 + height * 0.52;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();

      animId = requestAnimationFrame(render);
    };

    render();

    return () => {
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(animId);
    };
  }, []);

  return <canvas ref={canvasRef} className="h-full w-full object-cover" />;
}

// ── 6. Interactive Rain Window Canvas ──
export function RainWindowCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId: number;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", onResize);

    const drops = Array.from({ length: 120 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      length: Math.random() * 25 + 15,
      speed: Math.random() * 12 + 8,
      opacity: Math.random() * 0.4 + 0.15,
    }));

    const render = () => {
      ctx.fillStyle = "#0A0D14";
      ctx.fillRect(0, 0, width, height);

      const ambientLight = ctx.createRadialGradient(width * 0.7, height * 0.6, 10, width * 0.7, height * 0.6, 250);
      ambientLight.addColorStop(0, "rgba(251, 146, 60, 0.18)");
      ambientLight.addColorStop(1, "rgba(10, 13, 20, 0)");
      ctx.fillStyle = ambientLight;
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = "rgba(180, 210, 240, 0.4)";
      ctx.lineWidth = 1.2;

      drops.forEach((d) => {
        d.y += d.speed;
        if (d.y > height) {
          d.y = -d.length;
          d.x = Math.random() * width;
        }

        ctx.strokeStyle = `rgba(180, 215, 255, ${d.opacity})`;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - 2, d.y + d.length);
        ctx.stroke();
      });

      animId = requestAnimationFrame(render);
    };

    render();

    return () => {
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(animId);
    };
  }, []);

  return <canvas ref={canvasRef} className="h-full w-full object-cover" />;
}
