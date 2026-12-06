"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAppStore } from "@/lib/store";
import { db } from "@/lib/db";

export const LIVE_WALLPAPERS = [
  { id: "knowledge-flow", name: "Knowledge Flow", desc: "Ruvren connection lines — structure and flow" },
  { id: "aurora", name: "Aurora Waves", desc: "Flowing ambient gradient waves" },
  { id: "starfield", name: "Cosmic Starfield", desc: "Drifting particle stars in deep space" },
  { id: "matrix", name: "Matrix Code", desc: "Cyber digital rain stream" },
  { id: "bokeh", name: "Glowing Bokeh", desc: "Floating ambient light orbs" },
];

/**
 * Bundled backgrounds, served from /public/bgs by Next.js. Entirely local: no
 * network call, no API key, works offline, and nothing to rate-limit.
 *
 * The store persists the `id` (not the path), so a file can be renamed or
 * replaced without invalidating anyone's saved choice.
 */
export const STATIC_WALLPAPERS = [
  { id: "bg-01", name: "Background 01", src: "/bgs/bg-01.jpg" },
  { id: "bg-02", name: "Background 02", src: "/bgs/bg-02.jpg" },
  { id: "bg-03", name: "Background 03", src: "/bgs/bg-03.jpg" },
  { id: "bg-04", name: "Background 04", src: "/bgs/bg-04.jpg" },
  { id: "bg-05", name: "Background 05", src: "/bgs/bg-05.jpg" },
  { id: "bg-06", name: "Background 06", src: "/bgs/bg-06.jpg" },
  { id: "bg-07", name: "Background 07", src: "/bgs/bg-07.jpg" },
  { id: "bg-08", name: "Background 08", src: "/bgs/bg-08.jpg" },
  { id: "bg-09", name: "Background 09", src: "/bgs/bg-09.jpg" },
  { id: "bg-10", name: "Background 10", src: "/bgs/bg-10.jpg" },
  { id: "bg-11", name: "Background 11", src: "/bgs/bg-11.jpg" },
  { id: "bg-12", name: "Background 12", src: "/bgs/bg-12.jpg" },
  { id: "bg-13", name: "Background 13", src: "/bgs/bg-13.jpg" },
  { id: "bg-14", name: "Background 14", src: "/bgs/bg-14.jpg" },
  { id: "bg-15", name: "Background 15", src: "/bgs/bg-15.jpg" },
  { id: "bg-16", name: "Background 16", src: "/bgs/bg-16.jpg" },
  { id: "bg-17", name: "Background 17", src: "/bgs/bg-17.jpg" },
  { id: "bg-18", name: "Background 18", src: "/bgs/bg-18.jpg" },
  { id: "bg-19", name: "Background 19", src: "/bgs/bg-19.jpg" },
  { id: "bg-20", name: "Background 20", src: "/bgs/bg-20.jpg" },
  { id: "bg-21", name: "Background 21", src: "/bgs/bg-21.jpg" },
  { id: "bg-22", name: "Background 22", src: "/bgs/bg-22.jpg" },
  { id: "bg-23", name: "Background 23", src: "/bgs/bg-23.jpg" },
  { id: "bg-24", name: "Background 24", src: "/bgs/bg-24.jpg" },
  { id: "bg-25", name: "Background 25", src: "/bgs/bg-25.jpg" },
  { id: "bg-26", name: "Background 26", src: "/bgs/bg-26.jpg" },
  { id: "hello-kitty", name: "Hello Kitty", src: "/bgs/hello-kitty.jpg" },
  { id: "linviena", name: "Linviena", src: "/bgs/linviena.jpg" },
  { id: "saule", name: "Saule", src: "/bgs/saule.jpg" },
  { id: "fondo-de-pantalla", name: "Fondo de Pantalla", src: "/bgs/fondo-de-pantalla.jpg" },
  { id: "hd-4k", name: "HD 4K", src: "/bgs/hd-4k.jpg" },
  { id: "study", name: "Study", src: "/bgs/study.jpg" },
  { id: "study-lofi-sakura", name: "Lofi Sakura Bus Stop", src: "/bgs/study-lofi-sakura.jpg" },
  { id: "remind", name: "Remind", src: "/bgs/remind.jpg" },
  { id: "snoopy-journey", name: "Snoopy's Journey", src: "/bgs/snoopy-journey.jpg" },
  { id: "gumball-and-darwin", name: "Gumball & Darwin", src: "/bgs/gumball-and-darwin.jpg" },
  { id: "iris-cabin", name: "Iris Cabin", src: "/bgs/iris-cabin.jpg" },
  { id: "desktop-wallpaper", name: "Desktop", src: "/bgs/desktop-wallpaper.jpg" },
  { id: "laptop-wallpaper", name: "Laptop", src: "/bgs/laptop-wallpaper.jpg" },
  { id: "d-wallpaper", name: "D Wallpaper", src: "/bgs/d-wallpaper.jpg" },
  { id: "download-4", name: "Download 4", src: "/bgs/download-4.jpg" },
  { id: "made-to-fit-macbook", name: "Macbook Fit", src: "/bgs/made-to-fit-macbook.jpg" },
];

/**
 * Fills the viewport with `children` turned clockwise by `deg`.
 *
 * A quarter-turned rectangle would normally leave its corners uncovered, so the
 * layer's dimensions are swapped before rotating (100vw x 100vh becomes
 * 100vh x 100vw). The rotated footprint is then exactly the viewport again, and
 * `background-size: cover` inside the pre-rotation box keeps the image
 * undistorted — it crops, as cover always does.
 */
function RotatedLayer({ deg, animate, children }: { deg: number; animate: boolean; children: ReactNode }) {
  const quarter = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
  if (quarter === 0) return <div className="h-full w-full">{children}</div>;
  const swapped = quarter === 90 || quarter === 270;
  return (
    <div
      className="absolute left-1/2 top-1/2"
      style={{
        width: swapped ? "100vh" : "100vw",
        height: swapped ? "100vw" : "100vh",
        transform: `translate(-50%, -50%) rotate(${quarter}deg)`,
        transition: animate ? "transform 700ms ease" : undefined,
      }}
    >
      {children}
    </div>
  );
}

export function WallpaperHost() {
  const wallpaperType = useAppStore((s) => s.wallpaperType);
  const wallpaperId = useAppStore((s) => s.wallpaperId);
  const wallpaperOpacity = useAppStore((s) => s.wallpaperOpacity);
  const wallpaperBlur = useAppStore((s) => s.wallpaperBlur);
  const wallpaperRotation = useAppStore((s) => s.wallpaperRotation);
  const reducedMotion = useAppStore((s) => s.reducedMotion);
  const theme = useAppStore((s) => s.theme);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (wallpaperType !== "none") {
      document.documentElement.setAttribute("data-wallpaper-active", "true");
    } else {
      document.documentElement.removeAttribute("data-wallpaper-active");
    }
  }, [wallpaperType]);

  if (wallpaperType === "none") return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden transition-opacity duration-700"
      style={{
        opacity: wallpaperOpacity,
        filter: wallpaperBlur > 0 ? `blur(${wallpaperBlur}px)` : undefined,
      }}
    >
      {wallpaperType === "live" && (
        <>
          <LiveCanvas preset={wallpaperId} reducedMotion={reducedMotion} theme={theme} />
          <ThemeScrim />
        </>
      )}
      {wallpaperType === "static" && (
        <StaticWallpaper preset={wallpaperId} rotation={wallpaperRotation} animate={!reducedMotion} />
      )}
      {wallpaperType === "gradient" && (
        <GradientWallpaper rotation={wallpaperRotation} animate={!reducedMotion} />
      )}
      {wallpaperType === "custom" && (
        <CustomWallpaper url={wallpaperId} rotation={wallpaperRotation} animate={!reducedMotion} />
      )}
      {wallpaperType === "upload" && (
        <UploadedWallpaper id={wallpaperId} rotation={wallpaperRotation} animate={!reducedMotion} />
      )}
    </div>
  );
}

function GradientWallpaper({ rotation, animate }: { rotation: number; animate: boolean }) {
  const mode = useAppStore((s) => s.wallpaperGradientMode);
  const color1 = useAppStore((s) => s.wallpaperGradientColor1);
  const color2 = useAppStore((s) => s.wallpaperGradientColor2);
  const color3 = useAppStore((s) => s.wallpaperGradientColor3);
  const angle = useAppStore((s) => s.wallpaperGradientAngle);

  const stops = [color1, color3?.trim() ? color3 : null, color2].filter(Boolean).join(", ");
  let backgroundStyle = "";
  if (mode === "radial") {
    backgroundStyle = `radial-gradient(circle at center, ${stops})`;
  } else if (mode === "conic") {
    backgroundStyle = `conic-gradient(from ${angle}deg at 50% 50%, ${stops})`;
  } else {
    backgroundStyle = `linear-gradient(${angle}deg, ${stops})`;
  }

  return (
    <RotatedLayer deg={rotation} animate={animate}>
      <div
        className="h-full w-full transition-all duration-700"
        style={{ background: backgroundStyle }}
      />
      <ThemeScrim />
    </RotatedLayer>
  );
}


/**
 * Theme-tinted scrim between a photo background and the UI. Mixing the active
 * theme's surface token over the image is what makes any photo — whatever its
 * palette — read as part of the app: the glass panels are built from the same
 * `--color-surface` token (see .glass in globals.css), so background and
 * panels share one tint. The mix strength also scales with the interface
 * opacity slider: the more transparent the UI, the more the background shows
 * through — and the more it is tinted toward the theme to stay readable.
 */
function ThemeScrim() {
  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 transition-all duration-700"
      style={{
        background:
          "color-mix(in srgb, var(--color-surface) calc((1 - var(--ui-alpha, 1)) * 35% + 25%), transparent)",
      }}
    />
  );
}

function StaticWallpaper({ preset, rotation, animate }: { preset: string; rotation: number; animate: boolean }) {
  // A path/URL is still honoured so a choice saved from the removed API search
  // keeps working; anything else is looked up as a bundled background id.
  const isPath = preset.startsWith("http://") || preset.startsWith("https://") || preset.startsWith("/");
  const src = isPath
    ? preset
    : (STATIC_WALLPAPERS.find((w) => w.id === preset) ?? STATIC_WALLPAPERS[0]).src;
  return (
    <RotatedLayer deg={rotation} animate={animate}>
      <div
        className="h-full w-full bg-cover bg-center transition-all duration-700"
        style={{ backgroundImage: `url(${src})` }}
      />
      <ThemeScrim />
    </RotatedLayer>
  );
}

function CustomWallpaper({ url, rotation, animate }: { url: string; rotation: number; animate: boolean }) {
  if (!url) return <div className="h-full w-full bg-bg" />;

  const isVideo = url.endsWith(".mp4") || url.endsWith(".webm");
  if (isVideo) {
    return (
      <RotatedLayer deg={rotation} animate={animate}>
        <video
          src={url}
          autoPlay
          loop
          muted
          playsInline
          className="h-full w-full object-cover"
        />
      </RotatedLayer>
    );
  }

  return (
    <RotatedLayer deg={rotation} animate={animate}>
      <div
        className="h-full w-full bg-cover bg-center transition-all duration-700"
        style={{ backgroundImage: `url(${url})` }}
      />
      <ThemeScrim />
    </RotatedLayer>
  );
}

/**
 * A wallpaper the user uploaded from their device. The blob lives in the
 * `wallpapers` IndexedDB table; an object URL is created for rendering and
 * revoked when the id changes or the component unmounts, so gallery-sized
 * images don't leak memory. Falls back to nothing while loading or if the
 * record was deleted out from under a saved preference.
 */
function UploadedWallpaper({ id, rotation, animate }: { id: string; rotation: number; animate: boolean }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let objectUrl: string | null = null;
    let alive = true;
    db.wallpapers
      .get(id)
      .then((rec) => {
        if (!alive || !rec?.blob) return;
        objectUrl = URL.createObjectURL(rec.blob);
        setUrl(objectUrl);
      })
      .catch(() => {
        /* record gone or storage unavailable — render nothing rather than break */
      });
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);

  if (!url) return <div className="h-full w-full bg-bg" />;
  return (
    <RotatedLayer deg={rotation} animate={animate}>
      <div
        className="h-full w-full bg-cover bg-center transition-all duration-700"
        style={{ backgroundImage: `url(${url})` }}
      />
      <ThemeScrim />
    </RotatedLayer>
  );
}

function LiveCanvas({ preset, reducedMotion, theme }: { preset: string; reducedMotion: boolean; theme?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationFrameId: number;
    const dpr = Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 2);
    let width = window.innerWidth;
    let height = window.innerHeight;

    const setupCanvas = () => {
      if (!canvas) return;
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.scale(dpr, dpr);
    };
    setupCanvas();

    const handleResize = () => {
      setupCanvas();
    };
    window.addEventListener("resize", handleResize);
    const handleFlowResize = () => buildFlow();
    window.addEventListener("resize", handleFlowResize);

function hexToRgb(colorStr: string): { r: number; g: number; b: number } {
  if (!colorStr) return { r: 10, g: 132, b: 255 };
  let clean = colorStr.trim().replace(/^#/, "");
  if (clean.startsWith("rgba") || clean.startsWith("rgb")) {
    const match = clean.match(/\d+/g);
    if (match && match.length >= 3) {
      return { r: Number(match[0]), g: Number(match[1]), b: Number(match[2]) };
    }
  }
  if (clean.length === 3) {
    clean = clean.split("").map((c) => c + c).join("");
  }
  const num = parseInt(clean, 16);
  if (isNaN(num) || clean.length !== 6) {
    return { r: 10, g: 132, b: 255 };
  }
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

    const getCanvasTheme = () => {
      if (typeof window === "undefined") {
        return {
          bg: "#0B1220",
          primary: "#0A84FF",
          secondary: "#4edea3",
          primaryRgb: { r: 10, g: 132, b: 255 },
          secondaryRgb: { r: 78, g: 222, b: 163 },
          fg: "#F8FAFC",
          isLight: false,
        };
      }
      const activeTheme = document.documentElement.getAttribute("data-theme") || "obsidian";
      const isLight = activeTheme === "light";

      const cs = getComputedStyle(document.documentElement);
      const bg = cs.getPropertyValue("--color-bg").trim() || (isLight ? "#F8FAFC" : "#0B1220");
      const primary = cs.getPropertyValue("--color-primary").trim() || (isLight ? "#0b6ed6" : "#0A84FF");
      const secondary = cs.getPropertyValue("--color-secondary").trim() || (isLight ? "#00a572" : "#4edea3");
      const fg = cs.getPropertyValue("--color-fg").trim() || (isLight ? "#0F172A" : "#F8FAFC");

      const primaryRgb = hexToRgb(primary);
      const secondaryRgb = hexToRgb(secondary);

      return { bg, primary, secondary, primaryRgb, secondaryRgb, fg, isLight };
    };

    // Preset 0: Knowledge Flow — RUVREN Brand Identity Connection Pattern
    interface FlowNode {
      x: number;
      y: number;
      r: number;
      phase: number;
      isHub: boolean;
    }
    interface FlowEdge {
      a: FlowNode;
      b: FlowNode;
      bendX: number;
      speed: number;
      offset: number;
      radius: number;
    }

    const nodeCount = reducedMotion ? 8 : 16;
    let flowNodes: FlowNode[] = [];
    let flowEdges: FlowEdge[] = [];

    const buildFlow = () => {
      flowNodes = Array.from({ length: nodeCount }, (_, i) => {
        const isHub = i % 4 === 0;
        return {
          x: (0.07 + 0.86 * ((i * 0.618 + 0.11) % 1)) * width,
          y: (0.08 + 0.84 * (((i * 0.382) + Math.floor(i / 3) * 0.27) % 1)) * height,
          r: isHub ? 5 + (i % 2) : 3 + (i % 2),
          phase: Math.random() * Math.PI * 2,
          isHub,
        };
      });

      flowEdges = [];
      for (let i = 0; i < flowNodes.length; i++) {
        const others = flowNodes
          .filter((_, j) => j !== i)
          .map((n) => ({ n, d: Math.hypot(n.x - flowNodes[i].x, n.y - flowNodes[i].y) }))
          .sort((p, q) => p.d - q.d)
          .slice(0, 2);

        for (const { n } of others) {
          if (!flowEdges.some((e) => (e.a === n && e.b === flowNodes[i]) || (e.a === flowNodes[i] && e.b === n))) {
            const midPct = 0.3 + 0.4 * Math.random();
            const bendX = flowNodes[i].x + (n.x - flowNodes[i].x) * midPct;
            flowEdges.push({
              a: flowNodes[i],
              b: n,
              bendX,
              speed: 0.0012 + Math.random() * 0.0018,
              offset: Math.random(),
              radius: 35 + Math.random() * 15,
            });
          }
        }
      }
    };
    buildFlow();

    // Preset 2: Starfield Particles
    const numStars = reducedMotion ? 40 : 120;
    const stars = Array.from({ length: numStars }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: Math.random() * 2 + 0.5,
      speed: Math.random() * 0.4 + 0.1,
      opacity: Math.random() * 0.8 + 0.2,
    }));

    // Preset 3: Matrix Code Rain
    const fontSize = 14;
    const columns = Math.floor(width / fontSize);
    const drops = Array.from({ length: columns }, () => Math.floor(Math.random() * -50));
    const chars = "01010101XYZRUVRENAMK789";

    // Preset 4: Glowing Bokeh Orbs
    const numOrbs = reducedMotion ? 8 : 18;
    const orbs = Array.from({ length: numOrbs }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      radius: Math.random() * 120 + 40,
      vx: (Math.random() - 0.5) * 0.6,
      vy: (Math.random() - 0.5) * 0.6,
      hue: Math.floor(Math.random() * 360),
    }));

    let step = 0;

    const render = () => {
      step++;
      ctx.clearRect(0, 0, width, height);
      const themeColors = getCanvasTheme();

      if (preset === "knowledge-flow") {
        ctx.fillStyle = themeColors.bg;
        ctx.fillRect(0, 0, width, height);

        const { r, g, b } = themeColors.primaryRgb;

        // 1. Ambient Background Glows behind hubs
        for (const n of flowNodes) {
          if (n.isHub) {
            const glowRadius = Math.min(width, height) * 0.32;
            const grad = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, glowRadius);
            const alpha = themeColors.isLight ? 0.08 : 0.11;
            grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha})`);
            grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(n.x, n.y, glowRadius, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        const getFilletGeometry = (p0: { x: number; y: number }, p1: { x: number; y: number }, p2: { x: number; y: number }, reqR: number) => {
          const d1 = Math.hypot(p1.x - p0.x, p1.y - p0.y);
          const d2 = Math.hypot(p2.x - p1.x, p2.y - p1.y);
          if (d1 < 1 || d2 < 1) {
            return { p0, p1, p2, t1: p1, t2: p1, u1: { x: 0, y: 0 }, u2: { x: 0, y: 0 }, l1: d1, lArc: 0, l2: d2, totalL: d1 + d2, r: 0 };
          }
          const r = Math.min(reqR, d1 * 0.45, d2 * 0.45);
          const u1 = { x: (p1.x - p0.x) / d1, y: (p1.y - p0.y) / d1 };
          const u2 = { x: (p2.x - p1.x) / d2, y: (p2.y - p1.y) / d2 };
          const t1 = { x: p1.x - u1.x * r, y: p1.y - u1.y * r };
          const t2 = { x: p1.x + u2.x * r, y: p1.y + u2.y * r };
          const l1 = d1 - r;
          const l2 = d2 - r;
          const lArc = (Math.PI / 2) * r;
          return { p0, p1, p2, t1, t2, u1, u2, l1, lArc, l2, totalL: l1 + lArc + l2, r };
        };

        // 2. Draw Filleted Traces & Energy Pulses
        for (const e of flowEdges) {
          const p0 = { x: e.a.x, y: e.a.y };
          const p1 = { x: e.bendX, y: e.a.y };
          const p2 = { x: e.bendX, y: e.b.y };
          const p3 = { x: e.b.x, y: e.b.y };

          const geom1 = getFilletGeometry(p0, p1, p2, e.radius);
          const geom2 = getFilletGeometry(p1, p2, p3, e.radius);

          const tracePath = () => {
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(geom1.t1.x, geom1.t1.y);
            ctx.quadraticCurveTo(p1.x, p1.y, geom1.t2.x, geom1.t2.y);
            ctx.lineTo(geom2.t1.x, geom2.t1.y);
            ctx.quadraticCurveTo(p2.x, p2.y, geom2.t2.x, geom2.t2.y);
            ctx.lineTo(p3.x, p3.y);
          };

          // Outer glowing trace
          const outerAlpha = themeColors.isLight ? 0.04 : 0.05;
          ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${outerAlpha})`;
          ctx.lineWidth = 4;
          tracePath();
          ctx.stroke();

          // Inner sharp core trace
          const innerAlpha = themeColors.isLight ? 0.10 : 0.12;
          ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${innerAlpha})`;
          ctx.lineWidth = 1.2;
          tracePath();
          ctx.stroke();

          // Smooth pulse gliding along curves
          if (!reducedMotion) {
            const leg1 = geom1.l1 + geom1.lArc;
            const leg2 = geom2.l1 + geom2.lArc;
            const leg3 = geom2.l2;
            const totalDist = leg1 + leg2 + leg3 || 1;

            const progress = (step * e.speed + e.offset) % 1;
            const dist = progress * totalDist;

            let pulse = { x: p0.x, y: p0.y };

            if (dist <= geom1.l1) {
              pulse = { x: p0.x + geom1.u1.x * dist, y: p0.y + geom1.u1.y * dist };
            } else if (dist <= geom1.l1 + geom1.lArc) {
              const u = (dist - geom1.l1) / (geom1.lArc || 1);
              const invU = 1 - u;
              pulse = {
                x: invU * invU * geom1.t1.x + 2 * invU * u * p1.x + u * u * geom1.t2.x,
                y: invU * invU * geom1.t1.y + 2 * invU * u * p1.y + u * u * geom1.t2.y,
              };
            } else if (dist <= leg1 + geom2.l1) {
              const subD = dist - (geom1.l1 + geom1.lArc);
              pulse = { x: geom1.t2.x + geom1.u2.x * subD, y: geom1.t2.y + geom1.u2.y * subD };
            } else if (dist <= leg1 + geom2.l1 + geom2.lArc) {
              const u = (dist - (leg1 + geom2.l1)) / (geom2.lArc || 1);
              const invU = 1 - u;
              pulse = {
                x: invU * invU * geom2.t1.x + 2 * invU * u * p2.x + u * u * geom2.t2.x,
                y: invU * invU * geom2.t1.y + 2 * invU * u * p2.y + u * u * geom2.t2.y,
              };
            } else {
              const subD = dist - (leg1 + geom2.l1 + geom2.lArc);
              pulse = { x: geom2.t2.x + geom2.u2.x * subD, y: geom2.t2.y + geom2.u2.y * subD };
            }

            // Glow pulse dot & outer light halo
            const pulseHaloAlpha = themeColors.isLight ? 0.08 : 0.10;
            ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${pulseHaloAlpha})`;
            ctx.beginPath();
            ctx.arc(pulse.x, pulse.y, 5, 0, Math.PI * 2);
            ctx.fill();

            const pulseCoreAlpha = themeColors.isLight ? 0.45 : 0.65;
            ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${pulseCoreAlpha})`;
            ctx.beginPath();
            ctx.arc(pulse.x, pulse.y, 2, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // 3. Multi-ring Brand Node Dots
        for (const n of flowNodes) {
          const breathe = reducedMotion ? 1 : 1 + 0.22 * Math.sin(step * 0.012 + n.phase);

          // Outer halo aura
          const auraAlpha = themeColors.isLight ? 0.05 : 0.06;
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${auraAlpha})`;
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r * breathe * 3.8, 0, Math.PI * 2);
          ctx.fill();

          // Middle pulse ring stroke
          const ringAlpha = themeColors.isLight ? 0.15 : 0.18;
          ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${ringAlpha})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r * breathe * 2.1, 0, Math.PI * 2);
          ctx.stroke();

          // Core node fill
          const coreAlpha = themeColors.isLight ? 0.30 : 0.45;
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${coreAlpha})`;
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r * breathe * 1.0, 0, Math.PI * 2);
          ctx.fill();

          // Specular center dot
          ctx.fillStyle = themeColors.isLight
            ? "rgba(255, 255, 255, 0.50)"
            : "rgba(248, 250, 252, 0.65)";
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r * breathe * 0.42, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (preset === "starfield") {
        ctx.fillStyle = themeColors.bg;
        ctx.fillRect(0, 0, width, height);

        for (const star of stars) {
          if (!reducedMotion) {
            star.y -= star.speed;
            if (star.y < 0) {
              star.y = height;
              star.x = Math.random() * width;
            }
          }
          ctx.beginPath();
          ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
          ctx.fillStyle = themeColors.isLight ? `rgba(15, 23, 42, ${star.opacity * 0.4})` : `rgba(255, 255, 255, ${star.opacity})`;
          ctx.fill();
        }
      } else if (preset === "matrix") {
        ctx.fillStyle = themeColors.isLight ? "rgba(248, 250, 252, 0.18)" : "rgba(11, 18, 32, 0.18)";
        ctx.fillRect(0, 0, width, height);

        ctx.fillStyle = themeColors.isLight ? "#059669" : "#4edea3";
        ctx.font = `${fontSize}px monospace`;

        for (let i = 0; i < drops.length; i++) {
          const text = chars[Math.floor(Math.random() * chars.length)];
          const x = i * fontSize;
          const y = drops[i] * fontSize;

          ctx.fillText(text, x, y);

          if (y > height && Math.random() > 0.975) {
            drops[i] = 0;
          }
          if (!reducedMotion) drops[i]++;
        }
      } else if (preset === "bokeh") {
        ctx.fillStyle = themeColors.bg;
        ctx.fillRect(0, 0, width, height);

        for (const orb of orbs) {
          if (!reducedMotion) {
            orb.x += orb.vx;
            orb.y += orb.vy;
            if (orb.x < -orb.radius) orb.x = width + orb.radius;
            if (orb.x > width + orb.radius) orb.x = -orb.radius;
            if (orb.y < -orb.radius) orb.y = height + orb.radius;
            if (orb.y > height + orb.radius) orb.y = -orb.radius;
          }

          const grad = ctx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, orb.radius);
          const alpha = themeColors.isLight ? 0.15 : 0.3;
          grad.addColorStop(0, `hsla(${orb.hue}, 80%, 65%, ${alpha})`);
          grad.addColorStop(1, `hsla(${orb.hue}, 80%, 65%, 0)`);

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(orb.x, orb.y, orb.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Default: Aurora Waves
        ctx.fillStyle = themeColors.bg;
        ctx.fillRect(0, 0, width, height);

        const pr = themeColors.primaryRgb;
        const sr = themeColors.secondaryRgb;
        const themeWaves = [
          { y: 0.3, length: 0.005, amplitude: 90, speed: 0.008, color: `rgba(${pr.r}, ${pr.g}, ${pr.b}, ${themeColors.isLight ? 0.15 : 0.35})` },
          { y: 0.5, length: 0.008, amplitude: 120, speed: 0.005, color: `rgba(${sr.r}, ${sr.g}, ${sr.b}, ${themeColors.isLight ? 0.12 : 0.30})` },
          { y: 0.7, length: 0.004, amplitude: 70, speed: 0.01, color: `rgba(${pr.r}, ${pr.g}, ${pr.b}, ${themeColors.isLight ? 0.10 : 0.25})` },
        ];

        for (const wave of themeWaves) {
          ctx.beginPath();
          ctx.moveTo(0, height * wave.y);

          for (let x = 0; x < width; x += 10) {
            const angle = x * wave.length + step * (reducedMotion ? 0.001 : wave.speed);
            const y = Math.sin(angle) * wave.amplitude + height * wave.y;
            ctx.lineTo(x, y);
          }

          ctx.lineTo(width, height);
          ctx.lineTo(0, height);
          ctx.closePath();

          ctx.fillStyle = wave.color;
          ctx.fill();
        }
      }

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("resize", handleFlowResize);
    };
  }, [preset, reducedMotion, theme]);

  return <canvas ref={canvasRef} className="h-full w-full" />;
}
