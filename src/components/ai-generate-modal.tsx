"use client";
import { AiGenerateInputStep } from "./ai-generate-input-step";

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
import { getBYOKConfig, isBYOKConfigured, type BYOKConfig } from "@/lib/byok";

function renderClozeFront(text: string) {
  if (!text.includes("{{")) return text;
  const parts: (string | { blank: string })[] = [];
  const regex = /\{\{(?:c\d+::)?(.*?)(?:::.*?)?\}\}/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.substring(lastIndex, match.index));
    }
    parts.push({ blank: match[1] });
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    parts.push(text.substring(lastIndex));
  }
  return parts.map((part, idx) => {
    if (typeof part === "string") return <span key={idx}>{part}</span>;
    return (
      <span
        key={idx}
        className="mx-0.5 inline-flex items-center rounded-md bg-purple-500/15 px-1.5 py-0.5 text-xs font-bold text-purple-600 dark:text-purple-300 border border-purple-500/30"
      >
        [{part.blank}]
      </span>
    );
  });
}

type BundleLike = Pick<BundleRec, "id" | "name">;

// MCQ item from /api/ai/generate-quiz
export interface MCQItem {
  question: string;
  options: string[];    // correct is index 0 before shuffle
  correctIndex: number; // 0 before shuffle; client shuffles and updates
  explanation: string;
}

type OutputMode = "flashcards" | "quiz";

type Phase =
  | "input"       // user is typing/picking source
  | "generating"  // server is calling Gemini
  | "preview"     // cards/questions back, user can prune + accept
  | "saving"      // bulk-create in flight
  | "done"        // saved
  | "error";

const MAX_CHARS = 8_000;
const MIN_CHARS = 20;
const GEN_STAGES = ["ui.reading_source", "ui.extracting_concepts", "ui.writing_cards"] as const;

interface ApiSuccess {
  ok: true;
  cards: AiCardInput[];
  model: string;
  elapsedMs: number;
  ocrPreview?: string;
}
interface ApiError {
  ok: false;
  error: string;
  message: string;
}

export function AiGenerateModal({
  bundles,
  defaultBundleId,
  defaultPrompt,
  onClose,
  onCreated,
}: {
  bundles: BundleLike[];
  defaultBundleId?: string;
  defaultPrompt?: string;
  onClose: () => void;
  onCreated?: () => void | Promise<void>;
}) {
  const t = useT();
  const lang = useAppStore((s) => s.lang);
  const router = useRouter();
  const { canUseAi, recordAiUsage } = useProTier();
  const [open, setOpen] = useState(true);
  const [mode, setMode] = useState<"text" | "image">("text");
  const [outputMode, setOutputMode] = useState<OutputMode>("flashcards");
  const [phase, setPhase] = useState<Phase>("input");
  const [source, setSource] = useState(defaultPrompt ?? "");
  const [cardKindPref, setCardKindPref] = useState<FlashcardKindPreference>("all");

  useEffect(() => {
    if (defaultPrompt && source === "") {
      startTransition(() => {
        setSource(defaultPrompt);
      });
    } else if (defaultPrompt && defaultPrompt !== source && phase === "input" && source.length === 0) {
      startTransition(() => {
        setSource(defaultPrompt);
      });
    }
  }, [defaultPrompt, source, phase]);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [bundleId, setBundleId] = useState<string>(defaultBundleId ?? bundles[0]?.id ?? "");
  const [cards, setCards] = useState<AiCardInput[]>([]);
  const [questions, setQuestions] = useState<MCQItem[]>([]);
  const [rejected, setRejected] = useState<Set<number>>(new Set());
  const [err, setErr] = useState("");
  const [errCode, setErrCode] = useState<string>("");
  const [meta, setMeta] = useState<{ model: string; elapsedMs: number; ocrPreview?: string } | null>(null);
  const [savedCount, setSavedCount] = useState(0);
  const [byokConfig, setByokConfig] = useState<BYOKConfig | null>(() => getBYOKConfig());

  useEffect(() => {
    const update = () => setByokConfig(getBYOKConfig());
    window.addEventListener("ruvren:byok_updated", update);
    return () => window.removeEventListener("ruvren:byok_updated", update);
  }, []);
  // Stage animation for generating step
  const [stageIdx, setStageIdx] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const close = () => {
    setOpen(false);
    setTimeout(onClose, 150);
  };

  // Animate generating stages
  useEffect(() => {
    if (phase !== "generating") return;
    let i = 0;
    const id = setInterval(() => {
      i = (i + 1) % GEN_STAGES.length;
      setStageIdx(i);
    }, 1200);
    return () => clearInterval(id);
  }, [phase]);


  const sourceLen = source.length;
  const sourceValid = sourceLen >= MIN_CHARS && sourceLen <= MAX_CHARS;
  const imageValid = !!imageFile;

  const onPickImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    if (!f) {
      setImageFile(null);
      setImagePreview(null);
      return;
    }
    if (f.size > 8 * 1024 * 1024) {
      setErr(t("ui.image_is_over_8_mb_use_a_smaller"));
      setErrCode("IMAGE_TOO_LARGE");
      setPhase("error");
      e.target.value = "";
      return;
    }
    if (!/^image\/(png|jpe?g|webp|gif)$/i.test(f.type)) {
      setErr(`Unsupported type "${f.type}". Use PNG, JPEG, WEBP, or GIF.`);
      setErrCode("UNSUPPORTED_TYPE");
      setPhase("error");
      e.target.value = "";
      return;
    }
    setImageFile(f);
    setImagePreview(URL.createObjectURL(f));
    if (phase === "error") setPhase("input");
  };

  const clearImage = () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // Server quota/auth failures that deserve a redirect or key prompt.
  // Returns true when handled (caller should return early).
  const handleAiAuthFailure = (error: string, message: string): boolean => {
    if (error === "UNAUTHENTICATED" || error === "NO_API_KEY") {
      setErr(
        message ||
          (lang === "ar"
            ? "يرجى إضافة مفتاح الـ API الخاص بك في الإعدادات أولاً (يوفر Google Gemini ألف طلب مجاناً كل يوم دون بطاقة بنكية)."
            : "Please add your personal AI API key in Settings (Google Gemini provides 1,000 free requests per day).")
      );
      setErrCode("NO_API_KEY");
      setPhase("error");
      return true;
    }
    return false;
  };

  const generate = async () => {
    if (!canUseAi) {
      setErr(
        lang === "ar"
          ? "يرجى إضافة مفتاح الـ API الخاص بك في الإعدادات أولاً (يوفر Google Gemini ألف طلب مجاناً كل يوم دون بطاقة بنكية)."
          : "Please configure your personal AI API key in Settings first (Google Gemini offers 1,000 free requests/day with zero cost)."
      );
      setErrCode("NO_API_KEY");
      setPhase("error");
      return;
    }

    if (!bundleId) {
      setErr(t("ui.pick_a_destination_bundle_first"));
      setErrCode("NO_BUNDLE");
      setPhase("error");
      return;
    }

    if (mode === "text") {
      if (!sourceValid) {
        setErr(
          sourceLen < MIN_CHARS
            ? `Need at least ${MIN_CHARS} characters.`
            : `Max ${MAX_CHARS.toLocaleString()} characters — split into smaller chunks.`
        );
        setErrCode("CLIENT_VALIDATION");
        setPhase("error");
        return;
      }
      setStageIdx(0);
      setPhase("generating");
      setErr("");
      setErrCode("");
      setMeta(null);
      try {
        if (outputMode === "quiz") {
          // Practice Quiz mode — call the MCQ generator endpoint
          const r = await fetch("/api/ai/generate-quiz", {
            method: "POST",
            headers: aiAuthHeaders({ "content-type": "application/json" }),
            body: JSON.stringify({ text: source, lang }),
          });
          const data = (await r.json()) as { ok: true; questions: MCQItem[]; model: string; elapsedMs: number } | { ok: false; error: string; message: string };
          if (!data.ok) {
            if (handleAiAuthFailure((data as { error: string }).error, (data as { message: string }).message)) return;
            setErr((data as { message: string }).message);
            setErrCode((data as { error: string }).error);
            setPhase("error");
            return;
          }
          const okData = data as { ok: true; questions: MCQItem[]; model: string; elapsedMs: number };
          // Shuffle options for each question and track the new correctIndex
          const shuffled = okData.questions.map((q) => {
            const opts = [...q.options];
            const correct = opts[0]; // correct is always first before shuffle
            for (let i = opts.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1));
              [opts[i], opts[j]] = [opts[j], opts[i]];
            }
            return { ...q, options: opts, correctIndex: opts.indexOf(correct) };
          });
          setQuestions(shuffled);
          setRejected(new Set());
          setMeta({ model: okData.model, elapsedMs: okData.elapsedMs });
          recordAiUsage();
          setPhase("preview");
        } else {
          // Flashcard mode — existing flow
          const r = await fetch("/api/ai/generate-cards", {
            method: "POST",
            headers: aiAuthHeaders({ "content-type": "application/json" }),
            body: JSON.stringify({ text: source, cardKind: cardKindPref, lang }),
          });
          const data = (await r.json()) as ApiSuccess | ApiError;
          if (!data.ok) {
            if (handleAiAuthFailure(data.error, data.message)) return;
            setErr(data.message);
            setErrCode(data.error);
            setPhase("error");
            return;
          }
          setCards(data.cards);
          setRejected(new Set());
          setMeta({ model: data.model, elapsedMs: data.elapsedMs });
          recordAiUsage();
          setPhase("preview");
        }
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
        setErrCode("NETWORK");
        setPhase("error");
      }
      return;
    }

    if (!imageValid) {
      setErr(t("ui.pick_an_image_first"));
      setErrCode("CLIENT_VALIDATION");
      setPhase("error");
      return;
    }
    setStageIdx(0);
    setPhase("generating");
    setErr("");
    setErrCode("");
    setMeta(null);
    try {
      const fd = new FormData();
      fd.append("image", imageFile!);
      fd.append("cardKind", cardKindPref);
      fd.append("lang", lang);
      const r = await fetch("/api/ai/analyze-image", {
        method: "POST",
        headers: aiAuthHeaders(),
        body: fd,
      });
      const data = (await r.json()) as ApiSuccess | ApiError & { ocrPreview?: string };
      if (!data.ok) {
        if (handleAiAuthFailure(data.error, data.message)) return;
        setErr(data.message);
        setErrCode(data.error);
        setPhase("error");
        return;
      }
      setCards(data.cards);
      setRejected(new Set());
      setMeta({
        model: data.model,
        elapsedMs: data.elapsedMs,
        ocrPreview: (data as { ocrPreview?: string }).ocrPreview,
      });
      recordAiUsage();
      setPhase("preview");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setErrCode("NETWORK");
      setPhase("error");
    }
  };

  const generateRef = useRef(generate);
  useEffect(() => {
    generateRef.current = generate;
  });

  // Cmd/Ctrl+Enter to generate from the textarea.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && phase === "input" && mode === "text") {
        e.preventDefault();
        void generateRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, mode]);

  const acceptAll = async () => {
    const keep = cards.filter((_, i) => !rejected.has(i));
    if (keep.length === 0) {
      setErr(t("ui.uncheck_at_least_one_card_to_acc"));
      setErrCode("NONE_SELECTED");
      setPhase("error");
      return;
    }
    setPhase("saving");
    setErr("");
    try {
      const r = await bulkCreateFlashcards(
        bundleId,
        JSON.stringify(keep.map((c) => ({
          front: c.front,
          back: c.back,
          kind: c.kind,
          choices: c.choices,
          tags: c.tags,
          frontDescription: c.frontDescription,
          backDescription: c.backDescription,
          meaning: c.meaning,
          example: c.example,
          type: c.type,
          ...(c.description ? { description: c.description } : {}),
        })))
      );
      if (!r.ok) {
        setErr(r.error || t("ui.import_failed"));
        setErrCode("BULK_FAILED");
        setPhase("error");
        return;
      }
      setSavedCount(r.created);
      setPhase("done");
      showUndo({ message: `ADDED ${r.created} CARD${r.created !== 1 ? "S" : ""} — UNDO?`, duration: 6000, undo: () => { /* NOP — cards are already persisted */ } });
      try {
        if (onCreated) await onCreated();
        else router.refresh();
      } catch {
        /* parent re-fetch failed */
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setErrCode("BULK_FAILED");
      setPhase("error");
    }
  };

  const toggleReject = (i: number) => {
    setRejected((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  };

  const keepCount = cards.length - rejected.size;
  const selectedBundle = bundles.find((b) => b.id === bundleId);

  // Count kinds for the meta line
  const kindCount = cards.reduce(
    (acc, c) => {
      acc[c.kind ?? "basic"] = (acc[c.kind ?? "basic"] ?? 0) + 1;
      return acc;
    },
    {} as Record<string, number>
  );

  // ─── Input step ──────────────────────────────────────────────────
const inputStep = <AiGenerateInputStep ctx={{
  bundleId,
  byokConfig,
  canUseAi,
  cardKindPref,
  clearImage,
  close,
  err,
  errCode,
  fileInputRef,
  generate,
  imageFile,
  imagePreview,
  imageValid,
  lang,
  mode,
  onPickImage,
  outputMode,
  phase,
  setBundleId,
  setCardKindPref,
  setMode,
  setOutputMode,
  setPhase,
  setSource,
  source,
  sourceLen,
  sourceValid,
  t,
  textareaRef,
}} />;

  // ─── Generating step ─────────────────────────────────────────────
  const generatingStep = (
    <div className="flex flex-col items-center justify-center gap-4 py-12">
      <Loader2 size={28} className="animate-spin text-primary" />
      <div className="space-y-1 text-center">
        <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-primary">
          {t(GEN_STAGES[stageIdx])}
        </p>
        <p className="text-xs text-muted-fg leading-relaxed">
          {mode === "image" ? (
            <>{t("ui.analyzing")}<span className="font-bold text-fg">{imageFile?.name ?? "image"}</span> → <span className="font-bold text-fg">{selectedBundle?.name ?? "—"}</span></>
          ) : (
            <>{sourceLen.toLocaleString()} chars → <span className="font-bold text-fg">{selectedBundle?.name ?? "—"}</span></>
          )}
        </p>
        <p className="text-[10px] text-muted-fg/60">{t("ai.usuallyTakes")}</p>
      </div>
      {/* Stage dots */}
      <div className="flex gap-1.5">
        {GEN_STAGES.map((_, i) => (
          <div
            key={i}
            className={`h-1.5 w-1.5 rounded-full transition-colors ${i === stageIdx ? "bg-primary-container" : i < stageIdx ? "bg-primary-container/60" : "bg-border"
              }`}
          />
        ))}
      </div>
    </div>
  );

  // ─── Preview step ───────────────────────────────────────────────
  const previewStep = (
    <div className="space-y-4">
      {/* Meta bar */}
      {meta && (
        <div className="space-y-2">
          <div className="flex items-center justify-between rounded-xl border border-border bg-bg/50 px-3 py-2 text-[11px] uppercase tracking-widest text-muted-fg">
            <div className="flex items-center gap-3">
              <span>
                <span className="font-bold text-fg">{cards.length}</span> CARD{cards.length !== 1 ? "S" : ""} GENERATED
              </span>
              <span className="text-border">·</span>
              <span>{(meta.elapsedMs / 1000).toFixed(1)}S</span>
              <span className="text-border">·</span>
              <span>{meta.model}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setPhase("input");
                setCards([]);
                setRejected(new Set());
                setErr("");
              }}
              className="flex items-center gap-1 text-primary hover:underline"
            >
              <RefreshCw size={11} />{t("err.tryAgain")}</button>
          </div>
          {/* Kind breakdown */}
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(kindCount).map(([kind, count]) => (
              <span
                key={kind}
                className="rounded-full border border-border px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-muted-fg"
              >
                {count} {kind.toUpperCase()}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* OCR preview — shown by default for image mode */}
      {meta?.ocrPreview && (
        <div className="rounded-xl border border-border/60 bg-bg/40 p-3 text-[11px] text-muted-fg">
          <p className="mb-1 font-mono text-[10px] font-bold uppercase tracking-widest text-muted-fg/60">{t("ui.what_the_model_read")}</p>
          <p className="leading-relaxed text-fg/80">{meta.ocrPreview.slice(0, 300)}{meta.ocrPreview.length > 300 ? "…" : ""}</p>
        </div>
      )}

      {/* Card list */}
      <ul className="max-h-[420px] space-y-2 overflow-y-auto pe-1">
        {cards.map((c, i) => {
          const off = rejected.has(i);
          const isChoice = c.kind === "choice" || (Array.isArray(c.choices) && c.choices.length > 0);
          const isCloze = c.kind === "cloze" || (typeof c.front === "string" && c.front.includes("{{"));

          return (
            <li
              key={i}
              className={`group rounded-xl border p-3 transition-colors ${off
                  ? "border-border bg-bg/30 opacity-50"
                  : "border-border bg-bg hover:border-primary/40"
                }`}
            >
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => toggleReject(i)}
                  aria-pressed={!off}
                  aria-label={off ? t("ui.include_this_card") : t("ui.exclude_this_card")}
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors ${off
                      ? "border-border bg-bg text-muted-fg"
                      : "border-primary bg-primary-container text-on-primary-container"
                    }`}
                >
                  {off ? <X size={14} /> : <Check size={14} />}
                </button>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={`text-sm font-bold leading-snug ${off ? "line-through text-muted-fg" : "text-fg"}`}
                    >
                      {isCloze ? renderClozeFront(c.front) : c.front}
                    </div>
                    <span
                      className={cn(
                        "shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider border",
                        isChoice
                          ? "bg-sky-500/10 text-sky-500 border-sky-500/30"
                          : isCloze
                          ? "bg-purple-500/10 text-purple-600 dark:text-purple-300 border-purple-500/30"
                          : "bg-muted text-muted-fg border-border"
                      )}
                    >
                      {isChoice ? "MCQ" : isCloze ? "CLOZE" : "BASIC"}
                    </span>
                  </div>

                  {isChoice && c.choices && c.choices.length > 0 ? (
                    <div className="space-y-1.5 pt-0.5">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        <Check size={12} className="shrink-0" />
                        <span className={off ? "line-through" : ""}>{c.back}</span>
                        <span className="text-[9px] uppercase tracking-wider bg-emerald-500/15 px-1 py-0.2 rounded font-mono">
                          Correct
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {c.choices.map((choice, ci) => (
                          <span
                            key={ci}
                            className="inline-flex items-center rounded-md border border-border bg-bg/60 px-2 py-0.5 text-[11px] text-muted-fg"
                          >
                            {choice}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p
                      className={`text-xs leading-relaxed ${off ? "line-through text-muted-fg" : "text-muted-fg"}`}
                    >
                      {c.back}
                    </p>
                  )}

                  {c.description && (
                    <p className="text-[10px] uppercase tracking-widest text-primary">
                      HINT · {c.description}
                    </p>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {err && (
        <div className="flex items-start gap-2 rounded-xl border border-danger/40 bg-danger/10 p-3 text-xs text-danger">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <p>{err}</p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-widest text-muted-fg">
          {keepCount} OF {cards.length} SELECTED
        </span>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => setPhase("input")}>{t("ui.back")}</Button>
          <Button
            size="sm"
            onClick={acceptAll}
            disabled={keepCount === 0}
          >
            <Check size={14} /> ADD {keepCount} CARD{keepCount !== 1 ? "S" : ""}
          </Button>
        </div>
      </div>
    </div>
  );

  // ─── Saving step ─────────────────────────────────────────────────
  const savingStep = (
    <div className="flex flex-col items-center justify-center gap-3 py-12">
      <Loader2 size={28} className="animate-spin text-primary" />
      <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-muted-fg">
        ADDING CARDS…
      </p>
    </div>
  );

  // ─── Done step ───────────────────────────────────────────────────
  const doneStep = (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-xl border border-success/40 bg-success/10 p-4">
        <Check size={18} className="shrink-0 mt-0.5 text-success" />
        <div>
          <p className="font-bold uppercase tracking-tight text-fg">
            ADDED {savedCount} CARD{savedCount !== 1 ? "S" : ""} TO {selectedBundle?.name ?? "—"}
          </p>
          <p className="mt-0.5 text-xs font-bold uppercase tracking-widest text-success/70">
            READY FOR REVIEW · DUE IMMEDIATELY
          </p>
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => router.push(`/bundles/${bundleId}/cards`)}
        >{t("ui.review_cards")}</Button>
        <Button size="sm" onClick={close}>{t("ui.done_1")}</Button>
      </div>
    </div>
  );

  // ─── Quiz preview step ───────────────────────────────────────────
  const quizPreviewStep = (
    <div className="space-y-4">
      {meta && (
        <div className="flex items-center justify-between rounded-xl border border-border bg-bg/50 px-3 py-2 text-[11px] uppercase tracking-widest text-muted-fg">
          <span><span className="font-bold text-fg">{questions.length}</span> QUESTION{questions.length !== 1 ? "S" : ""}</span>
          <span>{(meta.elapsedMs / 1000).toFixed(1)}S · {meta.model}</span>
        </div>
      )}
      <ul className="max-h-[420px] space-y-3 overflow-y-auto pe-1">
        {questions.map((q, i) => {
          const off = rejected.has(i);
          return (
            <li key={i} className={`rounded-xl border p-4 transition-colors ${off ? "border-border bg-bg/30 opacity-50" : "border-border bg-bg hover:border-primary/40"}`}>
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => toggleReject(i)}
                  aria-pressed={!off}
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors ${off ? "border-border bg-bg text-muted-fg" : "border-primary bg-primary-container text-on-primary-container"}`}
                >
                  {off ? <X size={14} /> : <Check size={14} />}
                </button>
                <div className="min-w-0 flex-1 space-y-2">
                  <p className={`text-sm font-bold leading-snug ${off ? "line-through text-muted-fg" : "text-fg"}`}>
                    {q.question}
                  </p>
                  <ul className="space-y-1">
                    {q.options.map((opt, oi) => (
                      <li key={oi} className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium ${oi === q.correctIndex ? "border border-success/30 bg-success/10 text-success" : "border border-border/40 bg-muted/20 text-muted-fg"}`}>
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${oi === q.correctIndex ? "bg-success" : "bg-border"}`} />
                        {opt}
                      </li>
                    ))}
                  </ul>
                  {q.explanation && (
                    <p className="text-[11px] leading-relaxed text-muted-fg/80 italic">
                      💡 {q.explanation}
                    </p>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-widest text-muted-fg">
          {questions.length - rejected.size} OF {questions.length} SELECTED
        </span>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => { setPhase("input"); setQuestions([]); setRejected(new Set()); }}>Back</Button>
          <Button size="sm" onClick={async () => {
            // Save quiz questions as flashcards (Q→A pairs) so they slot into the review system
            const keep = questions.filter((_, i) => !rejected.has(i));
            if (keep.length === 0) return;
            setPhase("saving");
            try {
              const cards = keep.map((q) => ({
                front: q.question,
                back: q.options[q.correctIndex],
                description: q.explanation || undefined,
              }));
              const r = await bulkCreateFlashcards(bundleId, JSON.stringify(cards));
              if (!r.ok) { setErr(r.error ?? "Save failed"); setErrCode("BULK_FAILED"); setPhase("error"); return; }
              setSavedCount(r.created);
              setPhase("done");
              try { if (onCreated) await onCreated(); else router.refresh(); } catch { /* ignore */ }
            } catch (e) {
              setErr(e instanceof Error ? e.message : String(e));
              setErrCode("BULK_FAILED");
              setPhase("error");
            }
          }} disabled={questions.length - rejected.size === 0}>
            <Check size={14} />SAVE {questions.length - rejected.size} Q{questions.length - rejected.size !== 1 ? "S" : ""}
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <Modal open={open} onClose={close} title={outputMode === "quiz" ? t("modal.aiQuiz") : t("modal.aiCards")}>
      <div className="space-y-4">
        {phase === "input" && inputStep}
        {phase === "generating" && generatingStep}
        {phase === "preview" && outputMode === "quiz" && quizPreviewStep}
        {phase === "preview" && outputMode !== "quiz" && previewStep}
        {phase === "saving" && savingStep}
        {phase === "done" && doneStep}
        {phase === "error" && (
          <>
            {inputStep}
            <div className="flex items-start gap-2 rounded-xl border border-danger/40 bg-danger/10 p-3 text-xs text-danger">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <div>
                <p className="font-bold uppercase tracking-wider">{errCode.replaceAll("_", " ")}</p>
                <p className="mt-0.5">{err}</p>
              </div>
            </div>

            {/* Direct BYOK call-to-action on error or quota limit */}
            {(!isBYOKConfigured(byokConfig) || errCode === "NO_API_KEY" || errCode === "LIMIT_REACHED" || errCode === "FREE_TIER_LIMIT_REACHED" || errCode === "DAILY_PRO_CAP_REACHED" || errCode === "RATE_LIMIT" || errCode === "BYOK_ERROR") && (
              <div className="flex flex-col gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-amber-500">
                  <Sparkles size={14} />
                  <span>
                    {lang === "ar"
                      ? "استخدم مفتاحك الخاص (BYOK) — Google يمنحك 1,000 طلب يومياً مجاناً!"
                      : "Use your own API key (BYOK) — Google gives 1,000 free requests per day!"}
                  </span>
                </div>
                <p className="text-[11px] text-muted-fg leading-relaxed">
                  {lang === "ar"
                    ? "أضف مفتاح API المجاني الخاص بك من Google AI Studio واستمتع بالتوليد المباشر بدون قيود أو انتظار."
                    : "Add your free API key from Google AI Studio to enjoy limitless card generation without queue limits."}
                </p>
                <div className="pt-1">
                  <Link
                    href="/settings#ai"
                    onClick={close}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-black hover:opacity-90 transition-opacity"
                  >
                    <span>{lang === "ar" ? "إعداد مفتاح BYOK في الإعدادات" : "Setup BYOK in Settings"}</span>
                  </Link>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
