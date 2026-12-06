// ─── Screen-Free Micro-Break Prompts ─────────────────────────────────────
// Offline pool of healthy Pomodoro break reminders. Zero network, zero
// deps: the copy ships with the bundle. Bilingual at the source so an Arabic
// UI never shows an English tip (there is no i18n key per tip because the
// pool is data, not chrome).
//
// House rule: no en/em dashes in any visible string (use plain words or a
// colon).

export interface MicroBreakTip {
  /** Stable id (also handy as a React key or analytics label). */
  id: string;
  en: string;
  ar: string;
}

export const MICRO_BREAK_TIPS: readonly MicroBreakTip[] = [
  {
    id: "rule202020",
    en: "20-20-20 Rule: look at something 20 feet away for 20 seconds to relax your eyes.",
    ar: "قاعدة 20-20-20: انظر إلى شيء يبعد 20 قدمًا لمدة 20 ثانية لراحة عينيك.",
  },
  {
    id: "hydrate",
    en: "Hydrate: drink a glass of water.",
    ar: "اشرب ماءً: خذ كوبًا من الماء.",
  },
  {
    id: "stretch",
    en: "Stretch: stand up and do a quick full-body stretch.",
    ar: "تمدد: قف وقم بتمدد سريع لكامل جسمك.",
  },
  {
    id: "breathe",
    en: "Breathe: take five slow breaths in through your nose and out through your mouth.",
    ar: "تنفس: خذ خمسة أنفاس بطيئة من أنفك وخرجها من فمك.",
  },
  {
    id: "posture",
    en: "Posture check: roll your shoulders back and sit up tall.",
    ar: "راجع وضعيتك: أرجع كتفيك للخلف واجلس معتدلًا.",
  },
  {
    id: "walk",
    en: "Move: walk around for two minutes to get your blood flowing.",
    ar: "تحرّك: تجوّل لمدة دقيقتين لتنشيط الدورة الدموية.",
  },
  {
    id: "blink",
    en: "Reset your eyes: look away from the screen and blink slowly ten times.",
    ar: "أعد ضبط عينيك: أبعد نظرك عن الشاشة ورمش ببطء عشر مرات.",
  },
  {
    id: "waterEyes",
    en: "Rest your eyes: close them for 30 seconds and let the screen wait.",
    ar: "ارتاح لعينيك: أغمضهما لمدة 30 ثانية ودع الشاشة تنتظر.",
  },
];

export type BreakTipLang = "en" | "ar";

/**
 * A random tip from the pool.
 * @param lang which language to return (defaults to English, matching the
 *   spec's `getRandomBreakTip(): string`).
 * @param rng injectable random source for deterministic tests.
 */
export function getRandomBreakTip(
  lang: BreakTipLang = "en",
  rng: () => number = Math.random
): string {
  if (MICRO_BREAK_TIPS.length === 0) return "";
  const roll = Math.floor(rng() * MICRO_BREAK_TIPS.length);
  // A rng returning exactly 1.0 (allowed by the () => number contract)
  // must not index past the end of the pool.
  const tip = MICRO_BREAK_TIPS[Math.min(Math.max(roll, 0), MICRO_BREAK_TIPS.length - 1)];
  return lang === "ar" ? tip.ar : tip.en;
}
