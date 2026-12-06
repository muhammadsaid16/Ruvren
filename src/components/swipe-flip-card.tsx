"use client";

/**
 * SwipeFlipCard — the physical shell around the review card.
 *
 * Provides a responsive 3D flip card with spring physics and keyboard navigation.
 * Flipping is triggered on click/tap, keyboard (Space/Enter), or a horizontal turn gesture.
 * Rating/grading is performed exclusively via the rating buttons and numeric keyboard keys (1-4).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  animate,
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type AnimationPlaybackControls,
} from "framer-motion";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/lib/store";

// ─── Tuning ─────────────────────────────────────────────────────────
/** Movement before we commit to a drag phase. Below this it is a tap. */
const HYSTERESIS_PX = 10;
const FLIP_DEGREES = 180;

type Direction = "up" | "down" | "left" | "right";

/**
 * @deprecated Rating gestures have been removed. Kept for backwards compatibility with tests.
 */
export function ratingIndexFor(dir: Direction, rtl: boolean): number {
  if (dir === "up") return 3; // Easy
  if (dir === "down") return 1; // Hard
  if (dir === "left") return rtl ? 2 : 0; // Good (RTL) / Again (LTR)
  return rtl ? 0 : 2; // Again (RTL) / Good (LTR)
}

/** Apple's momentum projection, from the WWDC 2018 sample. Velocity in px/s. */
function project(velocity: number, decelerationRate = 0.998) {
  return (velocity / 1000) * (decelerationRate / (1 - decelerationRate));
}

/**
 * Progressive resistance past a boundary. A hard stop reads as "frozen";
 * continuous resistance reads as "responsive, but there is nothing more here".
 */
function rubberband(overshoot: number, dimension: number, c = 0.55) {
  return (overshoot * dimension * c) / (dimension + c * Math.abs(overshoot));
}

function clamp(n: number, min: number, max: number) {
  return n < min ? min : n > max ? max : n;
}

interface Gesture {
  active: boolean;
  pointerId: number;
  startX: number;
  startY: number;
  startRotate: number;
  width: number;
  vx: number;
  vy: number;
  lastX: number;
  lastY: number;
  lastT: number;
  moved: boolean;
}

export interface SwipeFlipCardProps {
  flipped: boolean;
  onFlip: () => void;
  /** @deprecated Rating gestures have been removed; grading is handled by rating buttons */
  onRate?: (value: number) => void;
  /** @deprecated Rating gestures have been removed */
  canRate?: boolean;
  /** Sprint mode suppresses flipping entirely — the countdown decides. */
  disabled?: boolean;
  className?: string;
  role?: string;
  "aria-label"?: string;
  front: React.ReactNode;
  back: React.ReactNode;
  rtl?: boolean;
}

export function SwipeFlipCard({
  flipped,
  onFlip,
  disabled = false,
  className,
  role,
  "aria-label": ariaLabel,
  front,
  back,
}: SwipeFlipCardProps) {
  const appReducedMotion = useAppStore((s) => s.reducedMotion);
  const osReducedMotion = useReducedMotion() ?? false;
  const reduceMotion = appReducedMotion || osReducedMotion;

  const rotate = useMotionValue(flipped ? FLIP_DEGREES : 0);
  /** 0 → 1 while the card is held. Drives the "lifted" scale and shadow. */
  const lift = useMotionValue(0);

  const sceneRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  /** True when the card is taller than the viewport, which only happens for a
   *  very long answer. See `touchAction` below. */
  const [tallerThanViewport, setTallerThanViewport] = useState(false);
  /** A click that follows a real drag must not also count as a tap. */
  const suppressClick = useRef(false);
  const running = useRef<AnimationPlaybackControls[]>([]);

  const g = useRef<Gesture>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    startRotate: 0,
    width: 1,
    vx: 0,
    vy: 0,
    lastX: 0,
    lastY: 0,
    lastT: 0,
    moved: false,
  });

  // ─── Derived presentation values ─────────────────────────────────
  const scale = useTransform(lift, [0, 1], [1, 1.02]);
  const shadowY = useTransform(lift, [0, 1], [0, 20]);
  const shadowBlur = useTransform(lift, [0, 1], [0, 40]);
  const shadow = useMotionTemplate`0 ${shadowY}px ${shadowBlur}px rgba(0, 0, 0, 0.35)`;

  /** Stop anything mid-flight. This is what makes the card interruptible. */
  const stopRunning = useCallback(() => {
    running.current.forEach((c) => c.stop());
    running.current = [];
  }, []);

  const track = useCallback(
    (...controls: AnimationPlaybackControls[]) => {
      stopRunning();
      running.current = controls;
    },
    [stopRunning]
  );

  // ─── External state → rotation ──────────────────────────────────
  useEffect(() => {
    if (g.current.active) return;
    const target = flipped ? FLIP_DEGREES : 0;
    if (reduceMotion) {
      stopRunning();
      rotate.set(target);
      return;
    }
    track(animate(rotate, target, { type: "spring", bounce: 0, duration: 0.4 }));
  }, [flipped, reduceMotion, rotate, stopRunning, track]);

  useEffect(() => stopRunning, [stopRunning]);

  // ─── Does the card need the page to scroll? ─────────────────────
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const measure = () =>
      setTallerThanViewport(el.getBoundingClientRect().height > window.innerHeight * 0.92);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  // ─── Pointer handling ───────────────────────────────────────────
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, a, input, textarea, select")) return;

    const el = sceneRef.current;
    if (!el) return;

    stopRunning();

    const gesture = g.current;
    gesture.active = true;
    gesture.pointerId = e.pointerId;
    gesture.startX = e.clientX;
    gesture.startY = e.clientY;
    gesture.lastX = e.clientX;
    gesture.lastY = e.clientY;
    gesture.lastT = e.timeStamp;
    gesture.startRotate = rotate.get();
    gesture.width = Math.max(el.getBoundingClientRect().width, 1);
    gesture.vx = 0;
    gesture.vy = 0;
    gesture.moved = false;

    el.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const gesture = g.current;
    if (!gesture.active || e.pointerId !== gesture.pointerId) return;

    const dt = e.timeStamp - gesture.lastT;
    if (dt > 0) {
      gesture.vx = gesture.vx * 0.7 + ((e.clientX - gesture.lastX) / dt) * 1000 * 0.3;
      gesture.vy = gesture.vy * 0.7 + ((e.clientY - gesture.lastY) / dt) * 1000 * 0.3;
    }
    gesture.lastX = e.clientX;
    gesture.lastY = e.clientY;
    gesture.lastT = e.timeStamp;

    const dx = e.clientX - gesture.startX;
    const dy = e.clientY - gesture.startY;

    if (!gesture.moved) {
      if (Math.hypot(dx, dy) < HYSTERESIS_PX) return;
      gesture.moved = true;
      lift.set(1);
    }

    // Horizontal turn gesture: rotate the card around Y axis with rubber-banding at bounds
    const raw = gesture.startRotate - (dx / gesture.width) * FLIP_DEGREES;
    rotate.set(
      raw < 0
        ? -rubberband(-raw, FLIP_DEGREES)
        : raw > FLIP_DEGREES
          ? FLIP_DEGREES + rubberband(raw - FLIP_DEGREES, FLIP_DEGREES)
          : raw
    );
  };

  const endGesture = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const gesture = g.current;
    if (!gesture.active || e.pointerId !== gesture.pointerId) return;
    gesture.active = false;

    const el = sceneRef.current;
    if (el?.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);

    lift.set(0);
    suppressClick.current = gesture.moved;

    if (!gesture.moved) return;

    const cur = rotate.get();
    const vDeg = -(gesture.vx / gesture.width) * FLIP_DEGREES;
    const projected = cur + clamp(project(vDeg, 0.995), -FLIP_DEGREES, FLIP_DEGREES);
    const targetFlipped = projected > FLIP_DEGREES / 2;
    const target = targetFlipped ? FLIP_DEGREES : 0;

    if (reduceMotion) {
      rotate.set(target);
    } else {
      const flicked = Math.abs(gesture.vx) > 600;
      track(
        animate(rotate, target, {
          type: "spring",
          bounce: flicked ? 0.14 : 0,
          duration: 0.4,
          velocity: vDeg,
        })
      );
    }

    const wasFlipped = gesture.startRotate > FLIP_DEGREES / 2;
    if (targetFlipped !== wasFlipped && !cancelled) onFlip();
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => endGesture(e, false);
  const onPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => endGesture(e, true);

  const onClick = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (!disabled) onFlip();
  };

  return (
    <div
      ref={sceneRef}
      className={cn(
        "flip-scene relative w-full select-none rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
        disabled ? "cursor-default" : "cursor-pointer",
        className
      )}
      style={{ touchAction: tallerThanViewport ? "pan-y" : "none" }}
      tabIndex={disabled ? -1 : 0}
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          onFlip();
        }
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onClick={onClick}
      role={role}
      aria-label={ariaLabel}
    >
      <motion.div
        ref={cardRef}
        className="flip-card grid min-h-[440px] sm:min-h-[500px]"
        data-flipped={flipped}
        style={{
          rotateY: rotate,
          scale,
          boxShadow: shadow,
          transformStyle: "preserve-3d",
        }}
      >
        <div className="flip-face relative col-start-1 row-start-1 flex flex-col overflow-hidden rounded-2xl border border-border bg-bg-raised">
          {front}
        </div>
        <div className="flip-face flip-back relative col-start-1 row-start-1 flex flex-col overflow-hidden rounded-2xl border border-primary bg-primary-container">
          {back}
        </div>
      </motion.div>
    </div>
  );
}
