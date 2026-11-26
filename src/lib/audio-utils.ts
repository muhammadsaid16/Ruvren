"use client";

/**
 * Shared Web Audio Utilities
 * Cross-browser AudioContext initialization, unlocking, and gain ramping.
 */

export function getAudioContextClass(): typeof AudioContext | undefined {
  if (typeof window === "undefined") return undefined;
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  );
}

export function createAudioContext(): AudioContext | null {
  const AudioCtx = getAudioContextClass();
  if (!AudioCtx) return null;
  try {
    return new AudioCtx();
  } catch {
    return null;
  }
}

export async function unlockAudioContext(ctx: AudioContext | null): Promise<boolean> {
  if (!ctx) return false;
  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
      return true;
    } catch {
      return false;
    }
  }
  return ctx.state === "running";
}

export function createGainNode(ctx: AudioContext, initialValue: number = 1): GainNode {
  const node = ctx.createGain();
  node.gain.value = initialValue;
  return node;
}

export function smoothRampGain(
  gainNode: GainNode,
  target: number,
  timeConstant: number = 0.05,
  startTime?: number
): void {
  const at = startTime ?? gainNode.context.currentTime;
  gainNode.gain.setTargetAtTime(target, at, timeConstant);
}

export function rampBurstGain(
  gainNode: GainNode,
  peak: number,
  duration: number,
  startTime?: number
): void {
  const at = startTime ?? gainNode.context.currentTime;
  const safePeak = Math.max(0.0001, peak);
  gainNode.gain.setValueAtTime(0.0001, at);
  gainNode.gain.exponentialRampToValueAtTime(safePeak, at + 0.004);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, at + duration);
}

export type NoiseKind = "white" | "brown" | "pink";

export function createNoiseBuffer(
  ctx: AudioContext,
  kind: NoiseKind,
  seconds: number = 4
): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);

  if (kind === "white") {
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  } else if (kind === "brown") {
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    }
  } else {
    // Paul Kellet's pink noise filter
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.965 * b1 + white * 0.0750759;
      b2 = 0.865 * b2 + white * 0.153852;
      b3 = 0.55 * b3 + white * 0.3104856;
      b4 = 0.4 * b4 + white * 0.5329522;
      b5 = -0.26 * b5 + white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
  }
  return buf;
}

export function createLoopingSource(
  ctx: AudioContext,
  buf: AudioBuffer
): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.start();
  return src;
}
