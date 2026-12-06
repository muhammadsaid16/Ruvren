"use client";

// /goals — advanced kanban todo for future goals.
// Two horizons (LONG-TERM / REGULAR), three status columns
// (BACKLOG → IN PROGRESS → DONE), HTML5 drag-and-drop on desktop +
// explicit move buttons for touch, milestone checklists with progress.
// Aurora Glass: semantic tokens only (accent/flow/grow/danger) so all
// 12 themes apply automatically.

import { useCallback, useEffect, useMemo, useState, useRef, startTransition } from "react";
import { useT } from "@/lib/i18n";
import { HubTabs } from "@/components/hub-tabs";
import { useNowMs } from "@/lib/clock";
import { escapeCsvField } from "@/lib/import-export/csv";
import { motion, Reorder, useDragControls } from "framer-motion";
import {
  getGoals,
  getAllMilestones,
  getSubjects,
  getAllTopics,
  moveGoal,
  deleteGoal,
  createGoal,
  createMilestone,
  toggleMilestone,
  deleteMilestone,
  reorderMilestones,
} from "@/app/actions";
import type {
  GoalRec,
  MilestoneRec,
  GoalStatus,
  GoalHorizon,
  GoalRepeat,
  SubjectRec,
  TopicRec,
} from "@/lib/db";
import { Button, Badge, Card, Modal, EmptyState, Skeleton } from "@/components/ui";
import { ElementDot } from "@/components/element-dot";
import { GoalModal } from "@/components/goal-modal";

import { showToast } from "@/components/toast";
import { cn } from "@/lib/utils";
import { HairlineBranches } from "@/components/hairline-figure";
import { useLiveData } from "@/lib/use-live-data";
import type { TranslationKey } from "@/lib/i18n";
import {
  Target,
  Plus,
  Calendar,
  Trash2,
  Pencil,
  ListTodo,
  Rocket,
  Repeat,
  CheckSquare,
  Square,
  ChevronRight,
  ChevronLeft,
  GripVertical,
  Download,
  Upload,
} from "lucide-react";

// ─── Module-constant motion config (re-render replay pitfall) ─────
const CARD_TRANSITION = { type: "spring", stiffness: 320, damping: 28 } as const;
const CARD_VARIANTS = {
  hidden: { opacity: 0, y: 14 },
  show: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { ...CARD_TRANSITION, delay: Math.min(i * 0.04, 0.4) },
  }),
};

const COLUMNS: { id: GoalStatus; labelKey: TranslationKey; hintKey: TranslationKey; dot: string }[] = [
  { id: "backlog", labelKey: "goals.col.backlog", hintKey: "ui.someday_not_started", dot: "bg-muted-fg" },
  { id: "in_progress", labelKey: "goals.col.inProgress", hintKey: "ui.actively_working_on", dot: "bg-flow" },
  { id: "done", labelKey: "goals.col.done", hintKey: "ui.achieved", dot: "bg-secondary" },
];

const PREV_STATUS: Partial<Record<GoalStatus, GoalStatus>> = {
  in_progress: "backlog",
  done: "in_progress",
};
const NEXT_STATUS: Partial<Record<GoalStatus, GoalStatus>> = {
  backlog: "in_progress",
  in_progress: "done",
};

type HorizonFilter = "all" | GoalHorizon;

function isOverdue(g: GoalRec, nowMs: number): boolean {
  if (!g.dueDate || g.status === "done") return false;
  const due = new Date(g.dueDate);
  due.setHours(23, 59, 59, 999);
  return due.getTime() < nowMs;
}

function formatDue(d: Date): string {
  const dt = new Date(d);
  return dt.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
}

export default function GoalsPage() {
  const t = useT();
  const [goals, setGoals] = useState<GoalRec[]>([]);
  const [milestones, setMilestones] = useState<MilestoneRec[]>([]);
  const [subjects, setSubjects] = useState<SubjectRec[]>([]);
  const [topics, setTopics] = useState<TopicRec[]>([]);
  const [filter, setFilter] = useState<HorizonFilter>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<GoalRec | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GoalRec | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [newStep, setNewStep] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropHint, setDropHint] = useState<{ col: GoalStatus; index: number } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const nowMs = useNowMs();
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    const [g, m, s, tp] = await Promise.all([getGoals(), getAllMilestones(), getSubjects(), getAllTopics()]);
    setGoals(g);
    setMilestones(m);
    setSubjects(s);
    setTopics(tp);
    setLoaded(true);
  }, []);

  // Realtime: goals/milestones/subjects/topics re-fetch on ANY change.
  const live = useLiveData(() => Promise.all([getGoals(), getAllMilestones(), getSubjects(), getAllTopics()]), []);
  const applyLive = useCallback((data: typeof live) => {
    if (!data) return;
    const [g, m, s, tp] = data;
    setGoals(g);
    setMilestones(m);
    setSubjects(s);
    setTopics(tp);
    setLoaded(true);
  }, []);
  useEffect(() => {
    startTransition(() => {
      applyLive(live);
    });
  }, [live, applyLive]);

  // Derived — declared before any effect that reads them.
  const visible = useMemo(
    () => goals.filter((g) => filter === "all" || g.horizon === filter),
    [goals, filter]
  );
  const byColumn = useMemo(() => {
    const map: Record<GoalStatus, GoalRec[]> = { backlog: [], in_progress: [], done: [] };
    for (const g of visible) map[g.status].push(g);
    for (const k of Object.keys(map) as GoalStatus[]) map[k].sort((a, b) => a.order - b.order);
    return map;
  }, [visible]);
  const stats = useMemo(
    () => ({
      total: goals.length,
      active: goals.filter((g) => g.status === "in_progress").length,
      done: goals.filter((g) => g.status === "done").length,
      overdue: goals.filter((g) => isOverdue(g, nowMs)).length,
    }),
    [goals, nowMs]
  );

  // ─── Drag & drop (desktop) ───────────────────────────────────────
  const onDragStart = (e: React.DragEvent, id: string) => {
    setDragId(id);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", id);
  };
  const onDragOverSlot = (e: React.DragEvent, col: GoalStatus, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDropHint((prev) => (prev?.col === col && prev.index === index ? prev : { col, index }));
  };
  const onDropSlot = async (e: React.DragEvent, col: GoalStatus, index: number) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain") || dragId;
    setDragId(null);
    setDropHint(null);
    if (!id) return;
    await moveGoal(id, col, index);
    await refresh();
  };
  const onDragEnd = () => {
    setDragId(null);
    setDropHint(null);
  };

  // ─── Touch / keyboard fallback ───────────────────────────────────
  const moveByButton = async (g: GoalRec, dir: "prev" | "next") => {
    const target = dir === "prev" ? PREV_STATUS[g.status] : NEXT_STATUS[g.status];
    if (!target) return;
    await moveGoal(g.id, target, 0);
    await refresh();
  };

  // ─── Milestones ────────────────────────────────────────────────────
  const addStep = async (goalId: string) => {
    if (!newStep.trim()) return;
    await createMilestone(goalId, newStep.trim());
    setNewStep("");
    await refresh();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteGoal(deleteTarget.id);
    setDeleteTarget(null);
    await refresh();
  };

  const subjectOf = (id?: string | null) => subjects.find((s) => s.id === id);
  const topicOf = (id?: string | null) => topics.find((t) => t.id === id);

  // ─── Export / Import ────────────────────────────────────────
  function splitCsvLine(line: string, delimiter: string): string[] {
    const cells: string[] = [];
    let cur = ""; let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"') { if (line[i+1] === '"') { cur+='"'; i++; } else inQuotes=false; } else cur+=ch;
      } else {
        if (ch === '"') inQuotes=true;
        else if (ch === delimiter) { cells.push(cur); cur=""; }
        else cur+=ch;
      }
    }
    cells.push(cur);
    return cells.map((c)=>c.trim());
  }

  const exportGoalsAsJson = async () => {
    setExportMenuOpen(false);
    try {
      const [allGoals, allMs] = await Promise.all([getGoals(), getAllMilestones()]);
      const payload = { goals: allGoals, milestones: allMs };
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "goals.json"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000);
      showToast(`تم تصدير ${allGoals.length} هدفاً`, "success");
    } catch(e){ console.error(e); showToast(t("common.exportFailed"),"danger"); }
  };

  const exportGoalsAsCsv = async () => {
    setExportMenuOpen(false);
    try {
      const [allGoals, allMilestones] = await Promise.all([getGoals(), getAllMilestones()]);
      const header = ["title","description","horizon","status","dueDate","milestoneTitles"];
      const rows = allGoals.map((g)=>{
        const milestoneTitles = allMilestones.filter((m)=>m.goalId===g.id).map((m)=>m.title).join(";");
        return [escapeCsvField(g.title), escapeCsvField(g.description ?? ""), escapeCsvField(g.horizon ?? "regular"), escapeCsvField(String(g.status ?? "backlog").toUpperCase()), escapeCsvField(g.dueDate ? new Date(g.dueDate).toISOString().slice(0,10) : ""), escapeCsvField(milestoneTitles)].join(",");
      });
      const csv = [header.join(","), ...rows].join("\n");
      const blob = new Blob([csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "goals.csv"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000);
      showToast(`تم تصدير ${rows.length} هدفاً`, "success");
    } catch(e){ console.error(e); showToast(t("common.exportFailed"),"danger"); }
  };

  const handleGoalsImport = async (file: File) => {
    setImporting(true);
    try {
      const text = await file.text();
      const trimmed = text.trim();
      if (!trimmed) { showToast("الملف فارغ","warning"); return; }
      let goalItems: Record<string, unknown>[] = [];
      let msItems: Record<string, unknown>[] = [];
      const isJson = file.name.endsWith(".json") || trimmed.startsWith("[") || trimmed.startsWith("{");
      if (isJson) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) goalItems = parsed;
          else if (Array.isArray(parsed.goals)) { goalItems = parsed.goals; msItems = parsed.milestones ?? []; }
          else if (parsed.title) goalItems = [parsed];
          else { showToast("صيغة JSON غير صالحة","danger"); return; }
        } catch {
          if (file.name.endsWith(".json")) { showToast("ملف JSON غير صالح","danger"); return; }
        }
      }
      if (!goalItems.length) {
        const lines = trimmed.split("\n").map((l)=>l.replace(/\r$/,"")).filter((l)=>l.trim());
        if (!lines.length) { showToast("لا توجد صفوف صالحة","warning"); return; }
        const firstCells = splitCsvLine(lines[0], lines[0].includes("\t") ? "\t" : ",");
        const lower = firstCells.map((c)=>c.toLowerCase().trim());
        const hasHeader = lower.includes("title") || lower.includes("description") || lower.includes("horizon");
        const headerMap: Record<string,number> = {};
        let start=0;
        if (hasHeader) { lower.forEach((h,i)=>{ headerMap[h]=i; }); start=1; }
        else { headerMap["title"]=0; headerMap["description"]=1; headerMap["horizon"]=2; headerMap["status"]=3; headerMap["duedate"]=4; }
        for (let i=start;i<lines.length;i++) {
          const delim = lines[i].includes("\t") ? "\t" : ",";
          const cells = splitCsvLine(lines[i], delim);
          const get=(k:string)=>{ const idx=headerMap[k]; return idx!==undefined&&idx<cells.length?cells[idx]:""; };
          const title=(get("title")||cells[0]||"").trim();
          if(!title) continue;
          goalItems.push({ title, description: get("description")||"", horizon: get("horizon")||"regular", status: get("status")||"backlog", dueDate: get("duedate")||get("due_date")||"" });
        }
      }
      if (!goalItems.length && !msItems.length) { showToast("لم يتم العثور على أهداف صالحة","warning"); return; }
      // Map titles to created goal ids for milestone linking
      const titleToId = new Map<string,string>();
      let ok=0, skipped=0;
      for (const raw of goalItems) {
        const title = String(raw.title ?? raw.name ?? "").trim();
        if (!title) { skipped++; continue; }
        const horizon: GoalHorizon = raw.horizon === "long" ? "long" : "regular";
        const dueDate = raw.dueDate ? new Date(String(raw.dueDate)) : null;
        const validDue = dueDate && !isNaN(dueDate.getTime()) ? dueDate : null;
        const rawSubjectIds = Array.isArray(raw.subjectIds)
          ? (raw.subjectIds as string[]).filter((x) => typeof x === "string")
          : (typeof raw.subjectId === "string" ? [raw.subjectId] : []);
        const status: GoalStatus = raw.status === "in_progress" || raw.status === "done" || raw.status === "backlog" ? raw.status : "backlog";
        try {
          const g = await createGoal({
            title,
            description: String(raw.description ?? "").trim() || undefined,
            horizon,
            dueDate: validDue,
            repeat: (raw.repeat as GoalRepeat) ?? null,
            subjectId: rawSubjectIds[0] ?? null,
            subjectIds: rawSubjectIds,
            topicId: typeof raw.topicId === "string" ? raw.topicId : null,
            color: typeof raw.color === "string" ? raw.color : null,
          });
          titleToId.set(title, g.id);
          // move to status if not backlog
          if (status !== "backlog") { try { await moveGoal(g.id, status, 999); } catch {} }
          ok++;
        } catch { skipped++; }
      }
      // Import milestones (after goals so goalIds exist)
      let msOk = 0;
      const allMsToCreate: Record<string, unknown>[] = msItems.length
        ? msItems
        : goalItems.flatMap((g) => {
            const milestones = Array.isArray(g.milestones) ? (g.milestones as Record<string, unknown>[]) : [];
            return milestones.map((m) => ({ ...m, goalTitle: g.title, goalId: g.id }));
          });
      for (const m of allMsToCreate) {
        const mTitle = String(m.title ?? m.name ?? "").trim();
        if (!mTitle) continue;
        let goalId = typeof m.goalId === "string" ? m.goalId : (m.goalTitle ? titleToId.get(String(m.goalTitle)) : undefined);
        // fallback: if no mapping, attach to first created goal or skip
        if (!goalId && titleToId.size) goalId = [...titleToId.values()][0];
        if (!goalId) continue;
        try { await createMilestone(goalId, mTitle); msOk++; } catch {}
      }
      await refresh();
      if(ok) showToast(`${t("toast.importedGoals").replace("{n}", String(ok))}${msOk?` + ${msOk} خطوات`:""}${skipped?`، ${skipped} تم تخطيها`:""}`, "success");
      else showToast("لم يتم استيراد أي أهداف","warning");
    } catch(e){ console.error(e); showToast(t("common.importFailed"),"danger"); }
    finally { setImporting(false); if(importInputRef.current) importInputRef.current.value=""; }
  };

  return (
    <div className="page-gutter cq space-y-8 pb-28">
      <HubTabs hub="focus" />
      {/* Header */}
      <div className="rounded-2xl border border-[#1e293b] bg-[#111827] p-5 md:p-6 shadow-lg">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6366f1]/30 bg-[#6366f1]/10 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#818cf8]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#6366f1]" />
              {t("nav.focus")} {"//"} {t("goals.title")}
            </span>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-white md:text-3xl lg:text-[34px] lg:leading-tight">{t("page.goals")}</h1>
            <p className="mt-1.5 text-sm text-muted-fg">{t("page.goals.subtitle")}</p>
          </div>
          <div className="flex items-center gap-4">
            <div className="hidden sm:flex w-24 h-20 shrink-0 items-center justify-center">
              <HairlineBranches intensity={0.65} play />
            </div>
            <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <button
                onClick={() => setExportMenuOpen((o) => !o)}
                className="flex h-10 items-center gap-2 rounded-xl border border-[#1e293b] bg-[#131b2e] px-3.5 text-xs font-bold uppercase tracking-wider text-muted-fg transition-colors hover:border-[#6366f1] hover:text-white"
              >
                <Download size={14} />
                {t("common.export")}
              </button>
              {exportMenuOpen && (
                <>
                  <button className="fixed inset-0 z-10" onClick={() => setExportMenuOpen(false)} aria-label={t("common.closeExport")} />
                  <div className="absolute end-0 mt-2 w-44 overflow-hidden rounded-2xl border border-[#1e293b] bg-[#131b2e] p-1 shadow-2xl z-20">
                    <button onClick={exportGoalsAsJson} className="flex w-full items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold tracking-wide text-fg hover:bg-[#1e293b] hover:text-white text-start">
                      <Download size={14} />{t("ui.json")}</button>
                    <button onClick={exportGoalsAsCsv} className="flex w-full items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold tracking-wide text-fg hover:bg-[#1e293b] hover:text-white text-start">
                      <Download size={14} /> CSV
                    </button>
                  </div>
                </>
              )}
            </div>
            <button
              onClick={() => importInputRef.current?.click()}
              disabled={importing}
              className="flex h-10 items-center gap-2 rounded-xl border border-[#1e293b] bg-[#131b2e] px-3.5 text-xs font-bold uppercase tracking-wider text-muted-fg transition-colors hover:border-[#6366f1] hover:text-white disabled:opacity-50"
            >
              <Upload size={14} />
              {importing ? t("common.importing") : t("common.import")}
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,.csv,.tsv,.txt,application/json,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleGoalsImport(f);
              }}
            />
            <Button
              onClick={() => {
                setEditingGoal(null);
                setModalOpen(true);
              }}
            >
              <Plus size={16} />{t("goals.newGoal")}</Button>
          </div>
        </div>
      </div>
      </div>

      {/* Stats row */}
      <div className="mb-8 auto-grid--dense">
        {(
          [
            { label: t("goals.col.total"), value: stats.total, tone: "text-white" },
            { label: t("goals.col.active"), value: stats.active, tone: "text-[#818cf8]" },
            { label: t("goals.col.done"), value: stats.done, tone: "text-[#10b981]" },
            { label: t("goals.overdue"), value: stats.overdue, tone: stats.overdue > 0 ? "text-red-400" : "text-white" },
          ] as const
        ).map((s) => (
          <div key={s.label} className="rounded-2xl border border-[#1e293b] bg-[#111827] p-5 shadow-lg">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {s.label}
            </p>
            <p className={cn("font-mono mt-2 text-3xl font-extrabold tabular-nums", s.tone)}>
              {s.value}
            </p>
          </div>
        ))}
      </div>

      {/* Horizon filter */}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-[#1e293b] bg-[#0b0f17] p-1 shadow-md">
          {(
            [
              { id: "all", label: t("goals.col.all"), icon: ListTodo },
              { id: "long", label: t("goals.longTerm"), icon: Rocket },
              { id: "regular", label: t("goals.todo"), icon: ListTodo },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setFilter(id)}
              className={cn(
                "relative flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition-colors",
                filter === id ? "text-white font-black" : "text-slate-400 hover:text-white"
              )}
            >
              {filter === id && (
                <motion.span
                  layoutId="goal-filter-pill"
                  className="absolute inset-0 rounded-full bg-[#6366f1] shadow-sm shadow-[#6366f1]/30"
                  transition={CARD_TRANSITION}
                />
              )}
              <span className="relative z-10 flex items-center gap-1.5">
                {Icon && <Icon size={12} />}
                {label}
              </span>
            </button>
          ))}
        </div>
        <span className="rounded-full border border-[#1e293b] bg-[#0b0f17] px-3.5 py-1.5 font-mono text-xs font-semibold tabular-nums text-slate-400 shadow-sm">
          {visible.length} / {goals.length} {t("goals.title")}
        </span>
      </div>

      {/* Board */}
      {!loaded ? (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
                <Skeleton className="h-2.5 w-12" />
                <Skeleton className="mt-2 h-8 w-10" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {Array.from({ length: 3 }).map((_, ci) => (
              <div key={ci} className="rounded-2xl border border-border bg-surface min-h-[200px] p-3.5 shadow-sm">
                <div className="mb-3 flex items-center gap-2 px-1">
                  <Skeleton className="h-2 w-2 rounded-full" />
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-4 w-6 rounded-full" />
                </div>
                <div className="space-y-2">
                  {Array.from({ length: 3 }).map((__, i) => (
                    <div key={i} className="rounded-2xl border border-border bg-surface-raised p-4 shadow-sm">
                      <Skeleton className="h-3 w-16 rounded-full" />
                      <Skeleton className="mt-2 h-4 w-3/4" />
                      <Skeleton className="mt-2 h-3 w-1/2" />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      ) : goals.length === 0 ? (
        <EmptyState
          icon={<Target size={48} />}
          title={t("goals.emptyTitle")}
          description={t("goals.emptyDesc")}
          action={
            <Button
              onClick={() => {
                setEditingGoal(null);
                setModalOpen(true);
              }}
            >
              <Plus size={16} />
              {t("goals.createFirstBtn")}
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-3">
          {COLUMNS.map((col) => {
            const cards = byColumn[col.id];
            return (
              <div key={col.id} className="rounded-3xl border border-[#1e293b] bg-[#111827] min-h-[220px] p-4 shadow-lg">
                {/* Column header */}
                <div className="mb-3.5 flex items-center gap-2 px-1">
                  <span className={cn("h-2 w-2 rounded-full", col.id === "backlog" ? "bg-slate-400" : col.id === "in_progress" ? "bg-[#6366f1]" : "bg-[#10b981]")} />
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    {t(col.labelKey)}
                  </span>
                  <span className="rounded-full bg-[#0b0f17] border border-[#1e293b] px-2 py-0.5 font-mono text-[10px] tabular-nums text-slate-400">
                    {cards.length}
                  </span>
                  <span className="ms-auto hidden text-[10px] text-slate-400 lg:block">
                    {t(col.hintKey)}
                  </span>
                </div>

                {/* Drop slot 0 */}
                <DropSlot
                  active={dropHint?.col === col.id && dropHint.index === 0}
                  onDragOver={(e) => onDragOverSlot(e, col.id, 0)}
                  onDrop={(e) => onDropSlot(e, col.id, 0)}
                />

                {cards.map((g, i) => {
                  const ms = milestones.filter((m) => m.goalId === g.id).sort((a, b) => a.order - b.order);
                  const doneMs = ms.filter((m) => m.done).length;
                  const overdue = isOverdue(g, nowMs);
                  const goalSubjectIds = g.subjectIds && g.subjectIds.length > 0
                    ? g.subjectIds
                    : (g.subjectId ? [g.subjectId] : []);
                  const goalSubjects = goalSubjectIds
                    .map((sid) => subjectOf(sid))
                    .filter((s): s is SubjectRec => Boolean(s));
                  const expanded = expandedId === g.id;
                  return (
                    <div key={g.id}>
                      <motion.div
                        custom={i}
                        variants={CARD_VARIANTS}
                        initial="hidden"
                        animate="show"
                      >
                        <Card
                          hover
                          data-goal-id={g.id}
                          className={cn(
                            "group relative cursor-grab p-4",
                            dragId === g.id && "opacity-40"
                          )}
                          draggable
                          onDragStart={(e) => onDragStart(e, g.id)}
                          onDragEnd={onDragEnd}
                        >
                          {/* Hover actions — always visible on touch, keyboard-reachable via focus */}
                          <div className="absolute top-3 end-3 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 max-md:opacity-100">
                            <button
                              aria-label={t("goals.editGoal")}
                              onClick={() => {
                                setEditingGoal(g);
                                setModalOpen(true);
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded-full border border-[#1e293b] bg-[#0b0f17] text-muted-fg transition-colors hover:border-[#6366f1] hover:text-white"
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              aria-label={t("goals.deleteGoal")}
                              onClick={() => setDeleteTarget(g)}
                              className="flex h-7 w-7 items-center justify-center rounded-full border border-[#1e293b] bg-[#0b0f17] text-muted-fg transition-colors hover:border-red-500 hover:text-red-400"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>

                          {/* Horizon badge */}
                          {g.horizon === "long" ? (
                            <Badge variant="accent">
                              <Rocket size={10} /> {t("goals.longTerm")}
                            </Badge>
                          ) : (
                            <Badge variant="flow">
                              <ListTodo size={10} />{t("goals.todo")}</Badge>
                          )}

                          <h3 className="mt-2 pe-14 font-semibold tracking-tight text-fg">
                            {g.title}
                          </h3>
                          {g.description && (
                            <p className="mt-1 line-clamp-2 text-sm text-muted-fg">
                              {g.description}
                            </p>
                          )}

                          {/* Meta row */}
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            {g.dueDate && (
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 font-mono text-[10px] tabular-nums text-muted-fg",
                                  overdue && "border-danger/40 text-danger"
                                )}
                              >
                                <Calendar size={10} />
                                {overdue ? `${t("goals.overdue")} · ${formatDue(g.dueDate)}` : formatDue(g.dueDate)}
                              </span>
                            )}
                            {g.repeat && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-flow/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-flow">
                                <Repeat size={10} />
                                {g.repeat}
                              </span>
                            )}
                            {goalSubjects.map((s, sIdx) => {
                              const isPrimary = sIdx === 0;
                              const hasTopic = isPrimary && g.topicId && topicOf(g.topicId);
                              return (
                                <span
                                  key={s.id}
                                  className="inline-flex items-center gap-1.5 rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-fg"
                                >
                                  <ElementDot
                                    color={s.color}
                                    className="h-1.5 w-1.5 rounded-full"
                                  />
                                  {s.name}
                                  {hasTopic ? ` › ${topicOf(g.topicId)!.name}` : ""}
                                </span>
                              );
                            })}
                            {goalSubjects.length === 0 && g.topicId && topicOf(g.topicId) && (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-fg">
                                <ElementDot color={null} className="h-1.5 w-1.5 rounded-full" />
                                {topicOf(g.topicId)!.name}
                              </span>
                            )}
                          </div>

                          {/* Milestone progress */}
                          {ms.length > 0 && (
                            <div className="mt-3">
                              <div className="h-1 overflow-hidden rounded-full bg-muted">
                                <div
                                  className="h-full rounded-full bg-flow transition-all"
                                  style={{ width: `${(doneMs / ms.length) * 100}%` }}
                                />
                              </div>
                              <p className="mt-1 font-mono text-[10px] tabular-nums text-muted-fg">
                                {doneMs}/{ms.length} {t("goals.steps")}
                              </p>
                            </div>
                          )}

                          {/* Footer row: expand + move buttons */}
                          <div className="mt-3 flex items-center justify-between gap-2">
                            <button
                              onClick={() => setExpandedId(expanded ? null : g.id)}
                              className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-muted-fg transition-colors hover:text-primary"
                            >
                              <ChevronRight
                                size={12}
                                className={cn("transition-transform", expanded && "rotate-90")}
                              />{t("goals.steps")}</button>
                            <div className="flex gap-1 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 max-md:opacity-100">
                              {PREV_STATUS[g.status] && (
                                <button
                                  type="button"
                                  aria-label={t("goals.movePrev")}
                                  onClick={() => moveByButton(g, "prev")}
                                  className="flex h-6 w-6 items-center justify-center rounded-full border border-[#1e293b] bg-[#111827] text-muted-fg transition-colors hover:border-[#6366f1] hover:text-[#6366f1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366f1]"
                                >
                                  <ChevronLeft size={12} />
                                </button>
                              )}
                              {NEXT_STATUS[g.status] && (
                                <button
                                  type="button"
                                  aria-label={t("goals.moveNext")}
                                  onClick={() => moveByButton(g, "next")}
                                  className="flex h-6 w-6 items-center justify-center rounded-full border border-[#1e293b] bg-[#111827] text-muted-fg transition-colors hover:border-[#6366f1] hover:text-[#6366f1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366f1]"
                                >
                                  <ChevronRight size={12} />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Milestone checklist */}
                          {expanded && (
                            <div
                              className="mt-3 space-y-1.5 border-t border-border pt-3"
                              onMouseDown={(e) => e.stopPropagation()}
                              onPointerDown={(e) => e.stopPropagation()}
                            >
                              {ms.length === 0 ? (
                                <p className="py-1 text-xs text-muted-fg">{t("goals.noSteps")}</p>
                              ) : (
                                <Reorder.Group
                                  axis="y"
                                  values={ms}
                                  onReorder={async (newOrder) => {
                                    setMilestones((prev) => {
                                      const others = prev.filter((m) => m.goalId !== g.id);
                                      const updated = newOrder.map((m, idx) => ({ ...m, order: idx }));
                                      return [...others, ...updated];
                                    });
                                    await reorderMilestones(g.id, newOrder.map((m) => m.id));
                                  }}
                                  className="space-y-1"
                                >
                                  {ms.map((m) => (
                                    <MilestoneRow
                                      key={m.id}
                                      milestone={m}
                                      onToggle={async (id, done) => {
                                        await toggleMilestone(id, done);
                                        await refresh();
                                      }}
                                      onDelete={async (id) => {
                                        await deleteMilestone(id);
                                        await refresh();
                                      }}
                                    />
                                  ))}
                                </Reorder.Group>
                              )}
                              <input
                                placeholder={t("modal.addStep")}
                                aria-label={t("goals.addStepShort")}
                                value={newStep}
                                onChange={(e) => setNewStep(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") addStep(g.id);
                                }}
                                className="w-full rounded-xl border border-transparent bg-transparent px-1 py-1 text-sm text-fg placeholder:text-muted-fg/60 focus:outline-none"
                              />
                            </div>
                          )}
                        </Card>
                      </motion.div>

                      {/* Drop slot after each card */}
                      <DropSlot
                        active={dropHint?.col === col.id && dropHint.index === i + 1}
                        onDragOver={(e) => onDragOverSlot(e, col.id, i + 1)}
                        onDrop={(e) => onDropSlot(e, col.id, i + 1)}
                      />
                    </div>
                  );
                })}

                {cards.length === 0 && (
                  <p className="px-1 py-6 text-center text-xs text-muted-fg">
                    {filter !== "all" ? t("goals.noGoalsMatching") : t("ui.drop_goals_here")}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modals */}
      <GoalModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        goal={editingGoal}
        subjects={subjects}
        onSaved={refresh}
      />
      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title={t("modal.deleteGoal")}
      >
        <p className="text-sm text-muted-fg">
          سيتم حذف «{deleteTarget?.title}» وجميع خطواته بشكل نهائي.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteTarget(null)}>{t("common.cancel")}</Button>
          <Button variant="danger" onClick={confirmDelete}>
            <Trash2 size={14} />{t("goals.deleteGoal")}</Button>
        </div>
      </Modal>
    </div>
  );
}

// ─── Drop slot between cards ───────────────────────────────────────
function DropSlot({
  active,
  onDragOver,
  onDrop,
}: {
  active: boolean;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
}) {
  return (
    <div
      data-drop-slot
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={cn(
        "rounded-xl transition-all duration-150",
        active
          ? "my-1 h-10 rounded-xl border border-dashed border-flow/60 bg-flow/5"
          : "h-2"
      )}
    />
  );
}

// ─── Reorderable Milestone Row ─────────────────────────────────────
function MilestoneRow({
  milestone,
  onToggle,
  onDelete,
}: {
  milestone: MilestoneRec;
  onToggle: (id: string, done: boolean) => void;
  onDelete: (id: string) => void;
}) {
  const controls = useDragControls();
  const t = useT();

  return (
    <Reorder.Item
      value={milestone}
      id={milestone.id}
      dragListener={false}
      dragControls={controls}
      className="group/ms flex items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-white/[0.04]"
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        aria-label={t("goals.dragToReorder")}
        title={t("goals.dragToReorder")}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          controls.start(e);
        }}
        className="touch-none cursor-grab active:cursor-grabbing p-0.5 text-muted-fg/40 hover:text-white transition-colors"
      >
        <GripVertical size={13} />
      </button>
      <button
        type="button"
        aria-label={milestone.done ? t("ui.mark_step_not_done") : t("ui.mark_step_done")}
        onClick={() => onToggle(milestone.id, !milestone.done)}
        className={cn(
          "shrink-0 transition-colors",
          milestone.done ? "text-flow" : "text-muted-fg hover:text-primary"
        )}
      >
        {milestone.done ? <CheckSquare size={14} /> : <Square size={14} />}
      </button>
      <span
        className={cn(
          "flex-1 text-sm select-none",
          milestone.done ? "text-muted-fg line-through" : "text-fg"
        )}
      >
        {milestone.title}
      </span>
      <button
        type="button"
        aria-label={t("goals.deleteStep")}
        onClick={() => onDelete(milestone.id)}
        className="shrink-0 rounded-full p-1 text-muted-fg opacity-0 transition-opacity group-hover/ms:opacity-100 focus-visible:opacity-100 max-md:opacity-100 hover:text-danger"
      >
        <Trash2 size={12} />
      </button>
    </Reorder.Item>
  );
}
