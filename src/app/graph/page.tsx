"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n";
import { HubTabs } from "@/components/hub-tabs";
import { KnowledgeGraph } from "@/components/knowledge-graph";
import { Info, X, Tag, Link as LinkIcon, FolderTree, Sparkles, Layers, Brain, FileText } from "lucide-react";
import { useProTier } from "@/hooks/useProTier";
import { db } from "@/lib/db";
import { useLiveData } from "@/lib/use-live-data";
import { HairlineHub } from "@/components/hairline-figure";

export default function GraphPage() {
  const t = useT();
  const {} = useProTier();
  const [showGuide, setShowGuide] = useState(true);
  const noteCount = useLiveData(() => db.notes.count(), []) ?? 0;

  return (
    <div className="p-6 lg:p-10 space-y-8 pb-28">
      <HubTabs hub="library" />
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#1e293b] bg-[#111827] p-5 md:p-6 shadow-lg">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6366f1]/30 bg-[#6366f1]/10 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#818cf8]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#6366f1]" />
            {t("nav.learn")} {"//"} {t("nav.graph")}
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-white md:text-3xl lg:text-[34px] lg:leading-tight">
            {t("nav.graph")}
          </h1>
          <p className="mt-1.5 text-sm text-muted-fg">
            {t("graph.pageDesc")}
          </p>
        </div>
        <div className="w-28 sm:w-36 h-20 sm:h-24 shrink-0 flex items-center justify-center">
          <HairlineHub intensity={0.65} play />
        </div>
      </div>

      {/* Linking Guide Notice */}
      {showGuide && (
        <div className="rounded-2xl border border-[#1e293b] bg-[#111827] p-4 shadow-lg transition-all">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#818cf8]">
              <Info size={15} />
              <span>{t("graph.guideTitle")}</span>
            </div>
            <button
              onClick={() => setShowGuide(false)}
              className="text-muted-fg hover:text-white transition-colors"
              aria-label="Dismiss guide"
            >
              <X size={15} />
            </button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3 text-xs text-muted-fg">
            <div className="flex items-start gap-2.5 rounded-xl border border-[#1e293b] bg-[#0b0f17] p-3">
              <Tag size={16} className="mt-0.5 shrink-0 text-emerald-400" />
              <div>
                <strong className="block font-semibold text-white">{t("graph.guideTagsTitle")}</strong>
                {t("graph.guideTagsDesc")}
              </div>
            </div>
            <div className="flex items-start gap-2.5 rounded-xl border border-[#1e293b] bg-[#0b0f17] p-3">
              <LinkIcon size={16} className="mt-0.5 shrink-0 text-[#818cf8]" />
              <div>
                <strong className="block font-semibold text-white">{t("graph.guideWikiTitle")}</strong>
                {t("graph.guideWikiDesc")}
              </div>
            </div>
            <div className="flex items-start gap-2.5 rounded-xl border border-[#1e293b] bg-[#0b0f17] p-3">
              <FolderTree size={16} className="mt-0.5 shrink-0 text-purple-400" />
              <div>
                <strong className="block font-semibold text-white">{t("graph.guideHierarchyTitle")}</strong>
                {t("graph.guideHierarchyDesc")}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Graph Display Area */}
      <div className="relative overflow-hidden rounded-2xl border border-[#1e293b]">
        <KnowledgeGraph />
      </div>

      {/* Stitch: ProTip & Nodes Indexed Footer */}
      <div
        className="mt-8 rounded-2xl border border-[#1e293b] bg-[#111827] p-5 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-lg text-start"
      >
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-[#6366f1]/15 border border-[#6366f1]/30 text-[#818cf8] flex items-center justify-center shrink-0">
            <Sparkles size={16} />
          </div>
          <div className="text-xs text-slate-300">
            <strong className="font-semibold text-white me-1.5">{t("graph.tipLabel")}</strong>
            <span>{t("graph.tipText")}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-400">{noteCount} {t("graph.nodesIndexed")}</span>
          <span className="w-2 h-2 rounded-full bg-[#10b981] animate-pulse" />
        </div>
      </div>

      {/* Stitch: Academic Quick Reference Strip */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-5 text-start">
        <div className="p-6 rounded-2xl bg-[#111827] border border-[#1e293b] shadow-lg flex flex-col gap-2.5 hover:border-[#6366f1]/50 transition-all">
          <div className="flex items-center gap-2 text-[#818cf8]">
            <Layers size={18} />
            <span className="text-sm font-bold text-white">{t("graph.connectedThinking")}</span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">{t("graph.connectedThinkingDesc")}</p>
        </div>
        <div className="p-6 rounded-2xl bg-[#111827] border border-[#1e293b] shadow-lg flex flex-col gap-2.5 hover:border-[#6366f1]/50 transition-all">
          <div className="flex items-center gap-2 text-[#818cf8]">
            <Brain size={18} />
            <span className="text-sm font-bold text-white">{t("graph.synthesizedRecall")}</span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">{t("graph.synthesizedRecallDesc")}</p>
        </div>
        <div className="p-6 rounded-2xl bg-[#111827] border border-[#1e293b] shadow-lg flex flex-col gap-2.5 hover:border-[#6366f1]/50 transition-all">
          <div className="flex items-center gap-2 text-[#818cf8]">
            <FileText size={18} />
            <span className="text-sm font-bold text-white">{t("graph.universalMarkdown")}</span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">{t("graph.universalMarkdownDesc")}</p>
        </div>
      </div>
    </div>
  );
}
