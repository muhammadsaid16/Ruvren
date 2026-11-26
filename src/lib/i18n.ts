"use client";

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { DICT_PART_1 } from "@/lib/i18n-dict-1";
import { DICT_PART_2 } from "@/lib/i18n-dict-2";
import { DICT_PART_3 } from "@/lib/i18n-dict-3";
import { DICT_PART_4 } from "@/lib/i18n-dict-4";

type Entry = { en: string; ar: string };
type Dict = Record<string, Entry>;

export const DICT = {
  ...DICT_PART_1,
  ...DICT_PART_2,
  ...DICT_PART_3,
  ...DICT_PART_4,
} satisfies Dict;

export type TranslationKey = keyof typeof DICT;

export function isTranslationKey(val: string): val is TranslationKey {
  return typeof val === "string" && val in DICT;
}

export function humanizeKey(key: string): string {
  if (!key || typeof key !== "string") return "";
  const part = key.includes(".") ? key.split(".").pop()! : key;
  return part
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

export function formatString(
  template: string,
  vars?: Record<string, string | number>
): string {
  if (!vars) return template;
  let res = template;
  for (const [k, v] of Object.entries(vars)) {
    res = res.replaceAll(`{${k}}`, String(v));
  }
  return res;
}

export function lookup(
  lang: "en" | "ar",
  key: string,
  vars?: Record<string, string | number>
): string {
  const entry = DICT[key as TranslationKey];
  if (entry) {
    const raw = entry[lang] || entry["en"] || humanizeKey(key);
    return formatString(raw, vars);
  }
  if (key && key.includes(".")) {
    if (process.env.NODE_ENV !== "production") {
      console.warn(`[i18n] Missing translation key: "${key}" (lang: "${lang}")`);
    }
    return formatString(humanizeKey(key), vars);
  }
  return formatString(key, vars);
}

export type Translate = {
  (key: TranslationKey, vars?: Record<string, string | number>): string;
  dynamic(key: string, vars?: Record<string, string | number>): string;
};

export function useT(): Translate {
  const lang = useAppStore((s) => s.lang);
  return useMemo(() => {
    const strict = (key: TranslationKey, vars?: Record<string, string | number>) =>
      lookup(lang, key, vars);
    return Object.assign(strict, {
      dynamic: (key: string, vars?: Record<string, string | number>) => lookup(lang, key, vars),
    });
  }, [lang]);
}

export function tFor(
  lang: "en" | "ar",
  key: TranslationKey,
  vars?: Record<string, string | number>
): string {
  return lookup(lang, key, vars);
}
