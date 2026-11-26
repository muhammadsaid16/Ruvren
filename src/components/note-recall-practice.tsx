"use client";

import { useEffect, useState } from "react";
import { Brain, Check, Eye, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui";
import { Markdown } from "@/components/markdown";
import { useAppStore } from "@/lib/store";
import { getDexieSetting, setDexieSetting } from "@/lib/dexie-storage";

export type NoteRecallRecord = {
  lastReviewedAt: number;
  nextReviewAt: number;
  reviews: number;
};

type RecallMode = "prompt" | "writing" | "revealed";

export const NOTE_RECALL_RECORDS_KEY = "ruvren:note-recall:v1";
const INTERVAL_DAYS = { again: 1, hard: 3, remembered: 7 } as const;

export function NoteRecallPractice({ noteId, content, onRecallVisibilityChange }: {
  noteId: string;
  content: string;
  onRecallVisibilityChange?: (hidden: boolean) => void;
}) {
  const lang = useAppStore((state) => state.lang);
  const isAr = lang === "ar";
  const [mode, setMode] = useState<RecallMode>("prompt");
  const [recall, setRecall] = useState("");
  const [record, setRecord] = useState<NoteRecallRecord | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    getDexieSetting<Record<string, NoteRecallRecord>>(NOTE_RECALL_RECORDS_KEY, {}).then((records) => {
      if (active) setRecord(records?.[noteId] ?? null);
    });
    return () => { active = false; };
  }, [noteId]);

  const saveRating = async (rating: keyof typeof INTERVAL_DAYS) => {
    if (saving) return;
    setSaving(true);
    const now = Date.now();
    const intervalMs = INTERVAL_DAYS[rating] * 24 * 60 * 60 * 1000;
    const next: NoteRecallRecord = {
      lastReviewedAt: now,
      nextReviewAt: now + intervalMs,
      reviews: (record?.reviews ?? 0) + 1,
    };
    try {
      const records = await getDexieSetting<Record<string, NoteRecallRecord>>(NOTE_RECALL_RECORDS_KEY, {});
      await setDexieSetting(NOTE_RECALL_RECORDS_KEY, { ...records, [noteId]: next });
      setRecord(next);
      setMode("prompt");
      onRecallVisibilityChange?.(false);
      setRecall("");
    } finally {
      setSaving(false);
    }
  };

  const nextReviewLabel = record
    ? new Intl.DateTimeFormat(isAr ? "ar-EG" : "en-US", { dateStyle: "medium" }).format(record.nextReviewAt)
    : null;

  return (
    <section className="mt-6 rounded-2xl border border-primary/25 bg-primary/5 p-5 sm:p-6" aria-labelledby="note-recall-title">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
            <Brain size={19} aria-hidden />
          </span>
          <div>
            <h2 id="note-recall-title" className="text-sm font-bold text-fg">
              {isAr ? "اختبر تذكّرك" : "Practice recall"}
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-fg">
              {isAr
                ? "حاول استرجاع أهم الأفكار من ذاكرتك قبل كشف الملاحظة، ثم قيّم مدى سهولة تذكّرها."
                : "Bring the key ideas to mind before revealing the note, then rate how easily you remembered them."}
            </p>
          </div>
        </div>
        {record && nextReviewLabel && (
          <span className="rounded-full border border-border bg-bg/60 px-3 py-1 text-[11px] text-muted-fg">
            {isAr ? `المراجعة التالية ${nextReviewLabel}` : `Next review ${nextReviewLabel}`}
          </span>
        )}
      </div>

      {mode === "prompt" ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button size="sm" onClick={() => { setMode("writing"); onRecallVisibilityChange?.(true); }} disabled={!content.trim()}>
            <Brain size={14} aria-hidden />
            {isAr ? "ابدأ الاسترجاع" : "Start recall"}
          </Button>
          {!content.trim() && <span className="text-xs text-muted-fg">{isAr ? "أضف محتوى للملاحظة أولاً." : "Add note content to start a recall session."}</span>}
        </div>
      ) : mode === "writing" ? (
        <div className="mt-4 space-y-3">
          <label htmlFor="note-recall-answer" className="block text-xs font-semibold text-fg">
            {isAr ? "اكتب ما تتذكره، حتى لو كان مختصرًا" : "Write what you remember, even if it is brief."}
          </label>
          <textarea
            id="note-recall-answer"
            value={recall}
            onChange={(event) => setRecall(event.target.value)}
            rows={4}
            className="w-full resize-y rounded-xl border border-border bg-bg px-3 py-2.5 text-sm leading-relaxed text-fg placeholder:text-muted-fg/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            placeholder={isAr ? "الأفكار أو الخطوات أو المصطلحات التي تتذكرها…" : "Ideas, steps, or terms you can recall…"}
          />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => { setMode("revealed"); onRecallVisibilityChange?.(true); }}>
              <Eye size={14} aria-hidden />{isAr ? "اكشف الملاحظة" : "Reveal note"}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => { setMode("prompt"); onRecallVisibilityChange?.(false); setRecall(""); }}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="max-h-72 overflow-y-auto rounded-xl border border-border bg-bg/70 p-4 text-sm leading-relaxed text-fg">
            {recall.trim() ? (
              <div className="mb-4 rounded-lg border border-primary/20 bg-primary/5 p-3">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-primary">{isAr ? "استرجاعك" : "Your recall"}</p>
                <p className="whitespace-pre-wrap">{recall}</p>
              </div>
            ) : (
              <p className="mb-3 text-xs text-muted-fg">{isAr ? "لم تكتب إجابة. راجع المحتوى وقيّم تذكّرك بصدق." : "No recall was written. Review the content and rate your memory honestly."}</p>
            )}
            <div className="prose prose-invert max-w-none">
              <Markdown content={content} />
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold text-fg">{isAr ? "كيف كان الاسترجاع؟" : "How did recall feel?"}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" loading={saving} disabled={saving} onClick={() => void saveRating("again")}>
                <RotateCcw size={14} aria-hidden />{isAr ? "صعب — غدًا" : "Difficult · tomorrow"}
              </Button>
              <Button size="sm" variant="secondary" loading={saving} disabled={saving} onClick={() => void saveRating("hard")}>
                {isAr ? "بمجهود — بعد ٣ أيام" : "With effort · 3 days"}
              </Button>
              <Button size="sm" variant="primary" loading={saving} disabled={saving} onClick={() => void saveRating("remembered")}>
                <Check size={14} aria-hidden />{isAr ? "بسهولة — بعد أسبوع" : "Easily · 7 days"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
