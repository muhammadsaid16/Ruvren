"use client";

import { ChevronDown, ChevronRight, Pause, Play, Search, SlidersHorizontal } from "lucide-react";
import { useT } from "@/lib/i18n";

export type GraphLabelMode = "always" | "hover" | "off";

interface GraphControlsProps {
  controlsOpen: boolean;
  isSimulating: boolean;
  filterType: string;
  searchQuery: string;
  hideOrphans: boolean;
  labelMode: GraphLabelMode;
  nodeSizeMultiplier: number;
  repulsionForce: number;
  linkDistanceMultiplier: number;
  onToggleControls: () => void;
  onToggleSimulation: () => void;
  onFilterTypeChange: (value: string) => void;
  onSearchQueryChange: (value: string) => void;
  onHideOrphansChange: (value: boolean) => void;
  onLabelModeChange: (value: GraphLabelMode) => void;
  onNodeSizeChange: (value: number) => void;
  onRepulsionChange: (value: number) => void;
  onLinkDistanceChange: (value: number) => void;
}

export function KnowledgeGraphControls({
  controlsOpen,
  isSimulating,
  filterType,
  searchQuery,
  hideOrphans,
  labelMode,
  nodeSizeMultiplier,
  repulsionForce,
  linkDistanceMultiplier,
  onToggleControls,
  onToggleSimulation,
  onFilterTypeChange,
  onSearchQueryChange,
  onHideOrphansChange,
  onLabelModeChange,
  onNodeSizeChange,
  onRepulsionChange,
  onLinkDistanceChange,
}: GraphControlsProps) {
  const t = useT();
  const filters = [
    { id: "all", label: t("graph.filterAll") },
    { id: "subject", label: t("graph.filterSubjects") },
    { id: "topic", label: t("graph.filterTopics") },
    { id: "note", label: t("graph.filterNotes") },
    { id: "tag", label: t("graph.filterTags") },
    { id: "bundle", label: t("graph.filterDecks") },
    { id: "exam", label: t("graph.filterExams") },
  ];

  return (
    <div className="w-full rounded-2xl border border-[#1e293b] bg-[#111827] p-4 shadow-xl transition-all">
      <div className="flex items-center justify-between gap-2 border-b border-[#1e293b] pb-2">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white">
          <SlidersHorizontal size={14} className="text-[#818cf8]" />
          <span>{t("graph.settingsTitle") || "Graph Controls"}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={onToggleSimulation}
            title={isSimulating ? t("graph.pausePhysics") : t("graph.resumePhysics")}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#1e293b] bg-[#0b0f17] text-muted-fg transition-colors hover:text-white"
          >
            {isSimulating ? <Pause size={13} /> : <Play size={13} />}
          </button>
          <button
            onClick={onToggleControls}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#1e293b] bg-[#0b0f17] text-muted-fg transition-colors hover:text-white"
          >
            {controlsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>
        </div>
      </div>

      {controlsOpen && (
        <div className="mt-3 space-y-3 text-xs">
          <div className="relative">
            <Search size={14} className="absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-fg" />
            <input
              type="text"
              placeholder={t("graph.searchPlaceholder") || "Search graph..."}
              value={searchQuery}
              onChange={(event) => onSearchQueryChange(event.target.value)}
              className="w-full rounded-xl border border-[#1e293b] bg-[#0b0f17] py-1.5 ps-8 pe-3 text-xs text-white placeholder:text-muted-fg/60 focus:outline-none focus:ring-1 focus:ring-[#6366f1]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-muted-fg">
              {t("graph.filterNodes")}
            </label>
            <div className="flex flex-wrap gap-1">
              {filters.map((filter) => (
                <button
                  key={filter.id}
                  onClick={() => onFilterTypeChange(filter.id)}
                  className={`rounded-lg px-2.5 py-1 text-[10px] font-semibold transition-all ${
                    filterType === filter.id
                      ? "bg-primary text-on-primary shadow-sm"
                      : "border border-border/60 bg-bg text-muted-fg hover:text-fg"
                  }`}
                >
                  {filter.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 border-t border-border/40 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-muted-fg">{t("graph.hideOrphans")}</span>
              <input
                type="checkbox"
                checked={hideOrphans}
                onChange={(event) => onHideOrphansChange(event.target.checked)}
                className="h-3.5 w-3.5 rounded border-border text-primary focus:ring-primary"
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[11px] text-muted-fg">{t("graph.nodeLabels")}</span>
              <select
                value={labelMode}
                onChange={(event) => onLabelModeChange(event.target.value as GraphLabelMode)}
                className="rounded-lg border border-border bg-bg px-2 py-0.5 text-[11px] text-fg focus:outline-none"
              >
                <option value="always">{t("graph.labelAlways")}</option>
                <option value="hover">{t("graph.labelHover")}</option>
                <option value="off">{t("graph.labelHide")}</option>
              </select>
            </div>
          </div>

          <div className="space-y-2 border-t border-border/40 pt-1 text-[10px] text-muted-fg">
            <RangeControl
              label={t("graph.nodeSize")}
              value={nodeSizeMultiplier}
              min="0.5"
              max="2.2"
              onChange={onNodeSizeChange}
            />
            <RangeControl
              label={t("graph.repulsion")}
              value={repulsionForce}
              min="0.4"
              max="3.5"
              onChange={onRepulsionChange}
            />
            <RangeControl
              label={t("graph.linkDistance")}
              value={linkDistanceMultiplier}
              min="0.5"
              max="3.0"
              onChange={onLinkDistanceChange}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function RangeControl({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: string;
  max: string;
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <div className="flex justify-between">
        <span>{label}</span>
        <span>{value.toFixed(1)}x</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step="0.1"
        value={value}
        onChange={(event) => onChange(parseFloat(event.target.value))}
        className="w-full accent-primary"
      />
    </div>
  );
}
