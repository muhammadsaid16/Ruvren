// @ts-nocheck
"use client";



import { useT } from "@/lib/i18n";


// Direct AI card generation — paste source text or upload an image, the server
// calls Gemini, and the result is previewed for one-click bulk-accept.
// Also supports Practice Quiz mode: generates multiple-choice questions.

import { useEffect, useRef, useState, startTransition } from "react";

import {
  Sparkles,
  Loader2,
  Check,
  X,
  AlertTriangle,
  RefreshCw,
  Wand2,
  Image as ImageIcon,
  FileText,
  Upload,
  HelpCircle,
  Key,
} from "lucide-react";

import { Button, Modal } from "./ui";

import { bulkCreateFlashcards } from "@/app/actions";

import { showUndo } from "@/components/undo-toast";

import type { AiCardInput } from "@/lib/ai-import/schema";

import Link from "next/link";

import { useRouter } from "next/navigation";

import type { BundleRec } from "@/lib/db";

import { cn } from "@/lib/utils";

import type { FlashcardKindPreference } from "@/lib/ai/types";

import { useProTier } from "@/hooks/useProTier";

import { aiAuthHeaders } from "@/lib/ai-auth-client";

import { useAppStore } from "@/lib/store";

const MAX_CHARS = 8_000;
const MIN_CHARS = 20;

import { getBYOKConfig, isBYOKConfigured, type BYOKConfig } from "@/lib/byok";

type InputStepProps = { ctx: Record<string, any> };

export function AiGenerateInputStep({ ctx }: InputStepProps) {
  const { bundleId, byokConfig, canUseAi, cardKindPref, clearImage, close, err, errCode, fileInputRef, generate, imageFile, imagePreview, imageValid, lang, mode, onPickImage, outputMode, phase, setBundleId, setCardKindPref, setMode, setOutputMode, setPhase, setSource, source, sourceLen, sourceValid, t, textareaRef } = ctx;
  return  (
    <div className="space-y-4">
      {/* Tier & Usage Status Indicator */}
      <div className="flex items-center justify-between px-1">
        <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted-fg">
          AI Studio (BYOK)
        </span>
        {isBYOKConfigured(byokConfig) ? (
          <Link
            href="/settings"
            onClick={close}
            className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-2.5 py-0.5 text-[10px] font-medium text-success hover:bg-success/20 transition-colors"
          >
            <Sparkles size={11} />
            <span>
              {lang === "ar"
                ? `BYOK مفعل (${byokConfig.provider} - غير محدود)`
                : `BYOK Active (${byokConfig.provider})`}
            </span>
          </Link>
        ) : (
          <Link
            href="/settings"
            onClick={close}
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-medium text-amber-500 hover:bg-amber-500/20 transition-colors"
          >
            <Sparkles size={11} />
            <span>
              {lang === "ar"
                ? "احصل على 1000 طلب مجاناً من Google (BYOK)"
                : "BYOK: 1,000 Free Req/Day with Google"}
            </span>
          </Link>
        )}
      </div>

      {/* Output mode: Flashcards vs Practice Quiz */}
      <div className="flex gap-1 rounded-xl border border-border bg-bg p-1">
        <button
          type="button"
          onClick={() => { if (phase !== "generating" && phase !== "saving") setOutputMode("flashcards"); }}
          disabled={phase === "generating" || phase === "saving"}
          className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold uppercase tracking-widest transition-colors ${outputMode === "flashcards" ? "bg-primary-container text-on-primary-container" : "text-muted-fg hover:text-primary disabled:opacity-50"}`}
          aria-pressed={outputMode === "flashcards"}
        >
          <Sparkles size={14} />{t("dash.tabs.cards")}</button>
        <button
          type="button"
          onClick={() => { if (phase !== "generating" && phase !== "saving") { setOutputMode("quiz"); setMode("text"); } }}
          disabled={phase === "generating" || phase === "saving"}
          className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold uppercase tracking-widest transition-colors ${outputMode === "quiz" ? "bg-primary-container text-on-primary-container" : "text-muted-fg hover:text-primary disabled:opacity-50"}`}
          aria-pressed={outputMode === "quiz"}
        >
          <HelpCircle size={14} />{t("modal.practiceQuiz")}</button>
      </div>

      {/* Source mode switcher (text vs image) — hidden in quiz mode, quiz is text-only */}
      {outputMode === "flashcards" && (
        <div className="flex gap-1 rounded-xl border border-border bg-bg p-1">
          <button
            type="button"
            onClick={() => { if (phase !== "generating" && phase !== "saving") setMode("text"); }}
            disabled={phase === "generating" || phase === "saving"}
            className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold uppercase tracking-widest transition-colors ${mode === "text"
                ? "bg-primary-container text-on-primary-container"
                : "text-muted-fg hover:text-primary disabled:opacity-50"
              }`}
            aria-pressed={mode === "text"}
          >
            <FileText size={14} />{t("ui.text")}</button>
          <button
            type="button"
            onClick={() => { if (phase !== "generating" && phase !== "saving") setMode("image"); }}
            disabled={phase === "generating" || phase === "saving"}
            className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold uppercase tracking-widest transition-colors ${mode === "image"
                ? "bg-primary-container text-on-primary-container"
                : "text-muted-fg hover:text-primary disabled:opacity-50"
              }`}
            aria-pressed={mode === "image"}
          >
            <ImageIcon size={14} />{t("ui.image")}</button>
        </div>
      )}

      {/* Card Format Selector (Auto/Mix, Standard, Cloze, MCQ) */}
      {outputMode === "flashcards" && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-muted-fg">
              Card Format
            </span>
            <span className="text-[10px] text-muted-fg/80">
              {cardKindPref === "all"
                ? "Mixed types based on content"
                : cardKindPref === "basic"
                ? "Standard Front & Back Q&A"
                : cardKindPref === "cloze"
                ? "Fill-in-the-blank {{...}}"
                : "Multiple-choice with options"}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-border bg-bg p-1">
            {[
              { id: "all", label: "Auto / Mix", desc: "Balanced" },
              { id: "basic", label: "Standard", desc: "Q&A" },
              { id: "cloze", label: "Cloze", desc: "Fill-in" },
              { id: "choice", label: "MCQ", desc: "Choices" },
            ].map((tab) => {
              const active = cardKindPref === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (phase !== "generating" && phase !== "saving") {
                      setCardKindPref(tab.id as FlashcardKindPreference);
                    }
                  }}
                  disabled={phase === "generating" || phase === "saving"}
                  className={cn(
                    "flex flex-col items-center justify-center rounded-lg px-2 py-1.5 text-center transition-all",
                    active
                      ? "bg-primary-container text-on-primary-container shadow-xs font-bold"
                      : "text-muted-fg hover:text-fg hover:bg-muted/30"
                  )}
                  aria-pressed={active}
                >
                  <span className="text-xs">{tab.label}</span>
                  <span
                    className={cn(
                      "text-[9px] uppercase tracking-wider",
                      active ? "text-on-primary-container/80" : "text-muted-fg/70"
                    )}
                  >
                    {tab.desc}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Source description */}
      <p className="rounded-lg border border-border/60 bg-bg/60 px-3 py-2 text-[11px] leading-relaxed text-muted-fg">
        {outputMode === "quiz"
          ? "Paste lesson notes or any source text. Gemini generates multiple-choice practice questions you can review before saving."
          : mode === "text"
            ? "Paste lesson notes, a chapter, or any teachable text. Gemini turns it into flashcards."
            : "Take a photo of notes, a textbook page, a slide, or a whiteboard."}
      </p>

      {/* Bundle picker */}
      <div className="space-y-1">
        <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-muted-fg">{t("ui.destination_bundle_1")}</p>
        {bundles.length > 0 ? (
          <select
            value={bundleId}
            onChange={(e) => setBundleId(e.target.value)}
            className="w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm font-bold text-fg focus:outline-none"
            aria-label={t("ui.destination_bundle")}
          >
            {bundles.map((b) => (
              <option key={b.id} value={b.id} className="bg-bg text-fg">
                {b.name}
              </option>
            ))}
          </select>
        ) : (
          <p className="text-sm text-tertiary">
            No decks yet — create one in Library first.
          </p>
        )}
      </div>

      <div className="h-px w-full bg-border" aria-hidden />

      {mode === "text" ? (
        <div className="space-y-2">
          <div className="flex items-end justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-muted-fg">{t("ui.your_source_text")}</p>
            <span
              className={`font-mono text-[10px] uppercase tracking-widest ${sourceLen > MAX_CHARS
                  ? "text-danger"
                  : sourceLen >= MIN_CHARS
                    ? "text-success"
                    : "text-muted-fg"
                }`}
            >
              {sourceLen.toLocaleString()} / {MAX_CHARS.toLocaleString()}
            </span>
          </div>
          <textarea
            ref={textareaRef}
            value={source}
            onChange={(e) => {
              setSource(e.target.value);
              if (phase === "error") setPhase("input");
            }}
            placeholder={
              "Paste lesson notes, a chapter, a transcript — anything teachable.\n\nTip: ⌘/Ctrl + Enter to generate."
            }
            className="w-full min-h-[260px] resize-y rounded-xl border border-border bg-bg p-3 text-sm text-fg leading-relaxed placeholder:text-muted-fg/50 focus:outline-none"
            spellCheck={false}
            autoComplete="off"
            aria-label={t("ui.source_text_for_ai_card_generati")}
          />
          <p className="text-[11px] text-muted-fg leading-relaxed">
            {sourceLen < MIN_CHARS
              ? `Need ${MIN_CHARS - sourceLen} more characters`
              : sourceLen > MAX_CHARS
                ? "Over limit — split into smaller chunks"
                : "Ready · press Generate or use ⌘/Ctrl + Enter"}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-muted-fg">{t("ui.your_image")}</p>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={onPickImage}
            className="hidden"
            aria-label={t("ui.image_to_analyze")}
          />
          {imagePreview ? (
            <div className="space-y-2">
              <div className="relative overflow-hidden rounded-xl border border-border bg-bg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imagePreview}
                  alt={t("ui.selected_study_material")}
                  className="mx-auto max-w-full h-auto max-h-[320px] object-contain"
                />
                <button
                  type="button"
                  onClick={clearImage}
                  className="absolute end-2 top-2 rounded-full border border-border bg-bg/90 p-1 text-muted-fg hover:text-primary hover:bg-primary-container/15"
                  aria-label={t("ui.remove_image")}
                >
                  <X size={14} />
                </button>
              </div>
              <p className="text-[11px] text-muted-fg">
                {imageFile?.name} · {(imageFile!.size / 1024).toFixed(0)} KB · READY
              </p>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-bg px-4 py-12 text-muted-fg transition-colors hover:border-primary hover:text-primary hover:bg-primary-container/15"
            >
              <Upload size={28} />
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest">{t("ui.click_to_pick_an_image")}</span>
              <span className="text-[11px]">
                PNG / JPEG / WEBP / GIF · MAX 8 MB
              </span>
            </button>
          )}
          <p className="text-[11px] text-muted-fg leading-relaxed">
            {imageValid
              ? "Ready · press Analyze to extract cards"
              : "photo of notes, a textbook page, a slide, or a whiteboard"}
          </p>
        </div>
      )}

      {err && (
        <div className="flex items-start gap-2 rounded-xl border border-danger/40 bg-danger/10 p-3 text-xs text-danger">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <div>
            <p className="font-bold uppercase tracking-wider">
              {errCode.replaceAll("_", " ")}
            </p>
            <p className="mt-0.5">{err}</p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={close}>
          CANCEL
        </Button>
        {!canUseAi ? (
          <Link
            href="/settings#ai"
            onClick={close}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-black shadow-sm transition-all hover:opacity-90"
          >
            <Key size={14} />
            <span>{lang === "ar" ? "أدخل مفتاح الـ API للبدء (مجاناً)" : "Configure API Key (Free)"}</span>
          </Link>
        ) : (
          <Button
            size="sm"
            onClick={generate}
            disabled={
              !bundleId ||
              bundles.length === 0 ||
              (mode === "text" ? !sourceValid : !imageValid)
            }
          >
            {mode === "image" ? <ImageIcon size={14} /> : <Wand2 size={14} />}
            {mode === "image" ? t("ui.analyze_image") : "Generate cards"}
          </Button>
        )}
      </div>
    </div>
  );
}
