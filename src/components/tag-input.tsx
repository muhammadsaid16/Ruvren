"use client";

import { useT } from "@/lib/i18n";

import { useState } from "react";
import { X } from "lucide-react";

interface TagInputProps {
  tags: string[];
  onChange: (tags: string[]) => void;
  placeholder?: string;
  label?: string;
}

/**
 * Multi-tag input: type + Enter or comma to add a chip,
 * click the × on a chip to remove it. Matches the ONF dark spec
 * (accent-soft pill badges).
 */
export function TagInput({ tags, onChange, placeholder, label }: TagInputProps) {
  const t = useT();
  const [draft, setDraft] = useState("");

  const commit = () => {
    const t = draft.trim().replace(/,+$/, "");
    if (!t) { setDraft(""); return; }
    // split on commas if the user pasted a comma-separated list, else single tag
    const parts = t.split(",").map((x) => x.trim()).filter(Boolean);
    const next = [...tags];
    for (const p of parts) {
      if (!next.includes(p)) next.push(p);
    }
    onChange(next);
    setDraft("");
  };

  const removeTag = (target: string) => {
    onChange(tags.filter((t) => t !== target));
  };

  return (
    <div className="space-y-1.5">
      {label && (
        <label className="text-xs font-semibold uppercase tracking-widest text-muted-fg">{label}</label>
      )}
      <div className="flex flex-wrap items-center gap-2 min-h-[44px] rounded-xl border border-[#1e293b] bg-[#0b0f17] px-3 py-1.5 focus-within:outline-none focus-within:border-[#6366f1] focus-within:ring-1 focus-within:ring-[#6366f1] transition-all">
        {tags.map((t) => (
          <span
            key={t}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#6366f1]/15 text-[#818cf8] border border-[#6366f1]/30 px-2.5 py-0.5 text-xs font-semibold"
          >
            <span>#{t}</span>
            <button
              type="button"
              onClick={() => removeTag(t)}
              aria-label={`Remove ${t}`}
              className="rounded-full p-0.5 text-[#818cf8]/70 transition-colors hover:text-white"
            >
              <X size={12} />
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              commit();
            } else if (e.key === "Backspace" && draft === "" && tags.length > 0) {
              removeTag(tags[tags.length - 1]);
            }
          }}
          onBlur={commit}
          placeholder={placeholder ?? t("ui.add_tag_press_enter")}
          className="min-w-[140px] flex-1 bg-transparent py-1 text-sm text-white placeholder:text-muted-fg/40 outline-none"
        />
      </div>
    </div>
  );
}