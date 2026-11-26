"use client";

import dynamic from "next/dynamic";

/**
 * SSR-safe, client-side dynamic wrappers for @lucasmarkes/hairline isometric figures.
 * Thirty-three isometric line figures that answer the pointer organically.
 */

const SkeletonFallback = () => (
  <div className="w-full h-full min-h-[60px] skeleton rounded-2xl" />
);

export const HairlineRiffle = dynamic(
  () => import("@lucasmarkes/hairline/react").then((mod) => mod.Riffle),
  { ssr: false, loading: SkeletonFallback }
);

export const HairlineVault = dynamic(
  () => import("@lucasmarkes/hairline/react").then((mod) => mod.Vault),
  { ssr: false, loading: SkeletonFallback }
);

export const HairlineHub = dynamic(
  () => import("@lucasmarkes/hairline/react").then((mod) => mod.Hub),
  { ssr: false, loading: SkeletonFallback }
);

export const HairlineBranches = dynamic(
  () => import("@lucasmarkes/hairline/react").then((mod) => mod.Branches),
  { ssr: false, loading: SkeletonFallback }
);

export const HairlinePhosphor = dynamic(
  () => import("@lucasmarkes/hairline/react").then((mod) => mod.Phosphor),
  { ssr: false, loading: SkeletonFallback }
);

export const HairlineTerrain = dynamic(
  () => import("@lucasmarkes/hairline/react").then((mod) => mod.Terrain),
  { ssr: false, loading: SkeletonFallback }
);

export const HairlinePadlock = dynamic(
  () => import("@lucasmarkes/hairline/react").then((mod) => mod.Padlock),
  { ssr: false, loading: SkeletonFallback }
);

export const HairlinePlot = dynamic(
  () => import("@lucasmarkes/hairline/react").then((mod) => mod.Plot),
  { ssr: false, loading: SkeletonFallback }
);

export const HairlineStack = dynamic(
  () => import("@lucasmarkes/hairline/react").then((mod) => mod.Stack),
  { ssr: false, loading: SkeletonFallback }
);

export const HairlineLoupe = dynamic(
  () => import("@lucasmarkes/hairline/react").then((mod) => mod.Loupe),
  { ssr: false, loading: SkeletonFallback }
);

export const HairlineKeyboard = dynamic(
  () => import("@lucasmarkes/hairline/react").then((mod) => mod.Keyboard),
  { ssr: false, loading: SkeletonFallback }
);
