"use client";

import { useT } from "@/lib/i18n";

// GoalModal — create/edit a goal. Aurora Glass styling: glass-inset
// wells, rounded-full pill horizon picker, theme-token swatches only
// (no hardcoded colors — adapts to all 12 themes).

import { useState, useEffect, startTransition } from "react";
import { Modal, Input, Textarea, Button } from "@/components/ui";
import { createGoal, updateGoal, getTopics } from "@/app/actions";
import { ElementDot } from "@/components/element-dot";
import type { GoalRec, GoalHorizon, GoalRepeat, SubjectRec } from "@/lib/db";
import { cn } from "@/lib/utils";
import { Rocket, ListTodo, Repeat, Check, ChevronDown } from "lucide-react";
import type { TranslationKey } from "@/lib/i18n";

// Swatch palette drawn from theme tokens — resolved at runtime so every
// theme recolors them. `null` = no custom color.
const SWATCHES: { value: string | null; css: string; label: string; labelKey?: TranslationKey }[] = [
  { value: null, css: "transparent", label: "No color", labelKey: "ui.no_color" },
  { value: "var(--color-accent)", css: "var(--color-accent)", label: "Accent" },
  { value: "var(--color-flow)", css: "var(--color-flow)", label: "Flow" },
  { value: "var(--color-grow)", css: "var(--color-grow)", label: "Grow" },
  { value: "var(--color-badge-lavender)", css: "var(--color-badge-lavender)", label: "Lavender" },
  { value: "var(--color-badge-yellow)", css: "var(--color-badge-yellow)", label: "Yellow" },
  { value: "var(--color-badge-rose)", css: "var(--color-badge-rose)", label: "Rose" },
  { value: "var(--color-badge-mint)", css: "var(--color-badge-mint)", label: "Mint" },
  { value: "var(--color-badge-sky)", css: "var(--color-badge-sky)", label: "Sky" },
];

function toDateInputValue(d?: Date | null): string {
  if (!d) return "";
  const dt = new Date(d);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

export function GoalModal({
  open,
  onClose,
  goal,
  subjects,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  goal: GoalRec | null; // null = create
  subjects: SubjectRec[];
  onSaved: () => void;
}) {
  if (!open) return null;
  // Keyed remount: the form re-initializes from `goal` every time the
  // modal opens — no useEffect/setState reset dance (React 19 lint-safe).
  return (
    <GoalForm
      key={goal?.id ?? "new"}
      goal={goal}
      subjects={subjects}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

function GoalForm({
  goal,
  subjects,
  onClose,
  onSaved,
}: {
  goal: GoalRec | null;
  subjects: SubjectRec[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useT();
  const [title, setTitle] = useState(goal?.title ?? "");
  const [description, setDescription] = useState(goal?.description ?? "");
  const [horizon, setHorizon] = useState<GoalHorizon>(goal?.horizon ?? "regular");
  const [dueDate, setDueDate] = useState(toDateInputValue(goal?.dueDate));
  const [repeat, setRepeat] = useState<GoalRepeat | null>(goal?.repeat ?? null);
  const initialSubjectIds = goal?.subjectIds && goal.subjectIds.length > 0
    ? goal.subjectIds
    : (goal?.subjectId ? [goal.subjectId] : []);
  const [subjectIds, setSubjectIds] = useState<string[]>(initialSubjectIds);
  const [topicId, setTopicId] = useState<string>(goal?.topicId ?? "");
  const [availableTopics, setAvailableTopics] = useState<{ id: string; name: string; subjectId: string; subjectName?: string }[]>([]);
  const [loadingTopics, setLoadingTopics] = useState(false);
  const [color, setColor] = useState<string | null>(goal?.color ?? null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (subjectIds.length === 0) {
      startTransition(() => {
        setAvailableTopics([]);
        setTopicId("");
      });
      return;
    }
    let cancelled = false;
    startTransition(() => {
      setLoadingTopics(true);
    });
    Promise.all(subjectIds.map((sid) => getTopics(sid)))
      .then((results) => {
        if (cancelled) return;
        const combined = results.flatMap((list, idx) => {
          const sName = subjects.find((s) => s.id === subjectIds[idx])?.name;
          return list.map((tp) => ({
            id: tp.id,
            name: tp.name,
            subjectId: tp.subjectId,
            subjectName: sName,
          }));
        });
        setAvailableTopics(combined);
        setTopicId((cur) => (combined.some((ct) => ct.id === cur) ? cur : ""));
      })
      .catch(() => {
        if (!cancelled) setAvailableTopics([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingTopics(false);
      });
    return () => {
      cancelled = true;
    };
  }, [subjectIds, subjects]);

  const toggleSubject = (sid: string) => {
    setSubjectIds((prev) =>
      prev.includes(sid) ? prev.filter((id) => id !== sid) : [...prev, sid]
    );
  };

  const handleSubmit = async () => {
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      const due = dueDate
        ? (() => {
            const [y, m, d] = dueDate.split("-").map(Number);
            return new Date(y, m - 1, d);
          })()
        : null;
      const targetTopicId = subjectIds.length > 0 ? (topicId || null) : null;
      if (goal) {
        await updateGoal(goal.id, {
          title: title.trim(),
          description: description.trim() || null,
          horizon,
          dueDate: due,
          repeat,
          subjectId: subjectIds[0] ?? null,
          subjectIds,
          topicId: targetTopicId,
          color,
        });
      } else {
        await createGoal({
          title: title.trim(),
          description: description.trim() || undefined,
          horizon,
          dueDate: due,
          repeat,
          subjectId: subjectIds[0] ?? null,
          subjectIds,
          topicId: targetTopicId,
          color,
        });
      }
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={goal ? t("ui.edit_goal") : t("goal.newGoal")}>
      <div className="space-y-4">
        <Input
          placeholder={t("modal.exampleGoal")}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleSubmit();
          }}
          autoFocus
        />
        <Textarea
          placeholder={t("modal.whyMatters")}
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />

        {/* Horizon picker */}
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-widest text-muted-fg">{t("ui.horizon")}</p>
          <div className="inline-flex w-full rounded-full border border-[#1e293b] bg-[#0b0f17] p-1">
            {(
              [
                { id: "long", label: t("goals.longTerm"), icon: Rocket },
                { id: "regular", label: t("goals.todo"), icon: ListTodo },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setHorizon(id)}
                className={cn(
                  "relative flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold transition-colors",
                  horizon === id ? "text-on-primary-container" : "text-muted-fg hover:text-primary"
                )}
              >
                {horizon === id && (
                  <span className="absolute inset-0 rounded-full bg-primary-container" />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  <Icon size={13} />
                  {label}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Repeat picker */}
        <div>
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-muted-fg">
            <Repeat size={11} />{t("ui.repeats")}</p>
          <div className="inline-flex w-full rounded-full border border-[#1e293b] bg-[#0b0f17] p-1">
            {(
              [
                { id: null, label: t("goal.repeat.never") },
                { id: "daily", label: t("goal.repeat.daily") },
                { id: "weekly", label: t("goal.repeat.weekly") },
                { id: "monthly", label: t("goal.repeat.monthly") },
              ] as const
            ).map(({ id, label }) => (
              <button
                key={id ?? "none"}
                type="button"
                onClick={() => setRepeat(id)}
                className={cn(
                  "relative flex flex-1 items-center justify-center rounded-full px-2 py-2 text-xs font-bold transition-colors",
                  repeat === id ? "text-on-primary-container" : "text-muted-fg hover:text-primary"
                )}
              >
                {repeat === id && (
                  <span className="absolute inset-0 rounded-full bg-primary-container" />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            ))}
          </div>
          {repeat && (
            <p className="mt-1.5 text-[11px] text-muted-fg">
              {t("goal.repeat.hint")}
            </p>
          )}
        </div>

        {/* Due date */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-widest text-muted-fg">{t("ui.due_date")}</label>
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="flex h-12 w-full rounded-xl border border-[#1e293b] bg-[#0b0f17] px-4 py-2 text-base font-medium tracking-tight text-fg transition-colors duration-200 focus:outline-none focus:border-[#6366f1]"
          />
        </div>

        {/* Multi-subject selection */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold uppercase tracking-widest text-muted-fg">
              {t("dash.subject")} <span className="normal-case font-normal text-muted-fg/70">({t("common.optional")})</span>
            </label>
            {subjectIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSubjectIds([]);
                  setTopicId("");
                }}
                className="text-[11px] font-medium text-muted-fg hover:text-danger transition-colors"
              >
                {t("bulk.clear")}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {subjects.map((s) => {
              const active = subjectIds.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleSubject(s.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all",
                    active
                      ? "border-primary bg-primary/20 text-white shadow-sm ring-1 ring-primary"
                      : "border-[#1e293b] bg-[#0b0f17] text-muted-fg hover:border-[#334155] hover:text-fg"
                  )}
                >
                  <ElementDot color={s.color} className="h-2 w-2 rounded-full" />
                  {s.name}
                  {active && <Check size={12} className="ms-0.5 text-primary" />}
                </button>
              );
            })}
            {subjects.length === 0 && (
              <p className="text-xs text-muted-fg">{t("exam.no_subjects")}</p>
            )}
          </div>
        </div>

        {/* Topic dropdown (if subjects selected) */}
        {subjectIds.length > 0 && (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-widest text-muted-fg">
              {t("notes.topic")} <span className="normal-case font-normal text-muted-fg/70">({t("exam.topics_optional")})</span>
            </label>
            <div className="relative">
              <select
                aria-label={t("notes.topic")}
                value={topicId}
                onChange={(e) => setTopicId(e.target.value)}
                disabled={loadingTopics || availableTopics.length === 0}
                className="w-full cursor-pointer appearance-none rounded-xl border border-[#1e293b] bg-[#0b0f17] px-3.5 pe-9 py-2.5 text-xs font-medium text-white outline-none disabled:opacity-40 disabled:cursor-not-allowed hover:border-[#334155] focus:border-[#6366f1] focus:ring-1 focus:ring-[#6366f1] transition-colors"
              >
                <option value="" className="bg-[#111827] text-muted-fg">
                  {loadingTopics
                    ? t("common.loading")
                    : availableTopics.length === 0
                    ? t("subjSelect.noTopics")
                    : t("subjectMenu.noTopic")}
                </option>
                {availableTopics.map((tp) => (
                  <option key={tp.id} value={tp.id} className="bg-[#111827] text-white">
                    {subjectIds.length > 1 && tp.subjectName ? `${tp.subjectName} › ${tp.name}` : tp.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-fg" />
            </div>
          </div>
        )}

        {/* Color swatches */}
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-widest text-muted-fg">{t("fc.color")}</p>
          <div className="flex flex-wrap items-center gap-2">
            {SWATCHES.map((s) => {
              const swatchLabel = s.labelKey ? t(s.labelKey) : s.label;
              return (
                <button
                  key={s.label}
                  type="button"
                  aria-label={swatchLabel}
                  title={swatchLabel}
                  onClick={() => setColor(s.value)}
                  className={cn(
                    "h-7 w-7 rounded-full border border-glass-border transition-transform hover:scale-110",
                    color === s.value &&
                      "ring-2 ring-primary ring-offset-2 ring-offset-bg-raised"
                  )}
                  style={{
                    background:
                      s.value === null
                        ? "repeating-linear-gradient(45deg, transparent, transparent 3px, color-mix(in srgb, var(--color-muted-fg) 30%, transparent) 3px, color-mix(in srgb, var(--color-muted-fg) 30%, transparent) 6px)"
                        : s.css,
                  }}
                />
              );
            })}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button>
          <Button onClick={handleSubmit} disabled={!title.trim() || saving}>
            {saving ? t("fc.saving") : goal ? t("common.saveChanges") : t("ui.create_goal")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
