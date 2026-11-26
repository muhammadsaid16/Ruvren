"use client";

import { useState, useRef } from "react";
import { useT } from "@/lib/i18n";
import { BUNDLE_COLORS } from "@/lib/bundle-colors";
import { cn } from "@/lib/utils";
import { Pipette } from "lucide-react";

export function BundleColorPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (c: string) => void;
}) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const selected = (value || "").toUpperCase();
  const isCustom = Boolean(value) && !BUNDLE_COLORS.some((c) => c.toUpperCase() === selected);

  const [hexEdit, setHexEdit] = useState<{ source: string; text: string } | null>(null);
  const [manualCustomOpen, setManualCustomOpen] = useState(false);

  const derivedHex = isCustom && /^#[0-9A-Fa-f]{6}$/.test(value) ? value.slice(1).toUpperCase() : "";
  const hexText = hexEdit && hexEdit.source === value ? hexEdit.text : derivedHex;
  const setHexText = (text: string) => setHexEdit({ source: value, text });
  const showCustomInput = manualCustomOpen || isCustom;

  const handleColorPick = (val: string) => {
    if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
      const upper = val.toUpperCase();
      onChange(upper);
      setHexText(upper.slice(1));
      setManualCustomOpen(true);
    }
  };

  const handleHexInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/[^0-9A-Fa-f]/g, "").slice(0, 6).toUpperCase();
    setHexText(raw);
    if (raw.length === 6) {
      onChange("#" + raw);
    }
  };

  const openPicker = () => {
    setManualCustomOpen(true);
    if (inputRef.current) {
      try {
        if ("showPicker" in HTMLInputElement.prototype) {
          inputRef.current.showPicker();
        } else {
          inputRef.current.click();
        }
      } catch {
        inputRef.current.click();
      }
    }
  };

  const safeInputVal = /^#[0-9A-Fa-f]{6}$/.test(value) ? value.toLowerCase() : "#8083ff";

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("fc.color")}</label>
        {isCustom && (
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
            {value.toUpperCase()}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {BUNDLE_COLORS.map((c) => {
          const active = selected === c.toUpperCase();
          return (
            <button
              key={c}
              type="button"
              onClick={() => {
                onChange(c);
                setManualCustomOpen(false);
              }}
              aria-label={`Color ${c}`}
              title={c}
              className={cn(
                "h-7 w-7 rounded-full border border-glass-border transition-transform hover:scale-110",
                active && "ring-2 ring-primary ring-offset-2 ring-offset-bg-raised"
              )}
              style={{ background: c }}
            />
          );
        })}

        {/* Custom color swatch button */}
        <button
          type="button"
          onClick={openPicker}
          title={t("common.customColor")}
          aria-label={t("common.customColor")}
          className={cn(
            "relative flex h-7 w-7 items-center justify-center rounded-full border border-glass-border transition-transform hover:scale-110",
            isCustom && "ring-2 ring-primary ring-offset-2 ring-offset-bg-raised"
          )}
          style={{
            background: isCustom
              ? value
              : "conic-gradient(from 0deg, #f43f5e, #f59e0b, #eab308, #22c55e, #06b6d4, #6366f1, #a855f7, #f43f5e)",
          }}
        />

        {/* Hidden native color input triggered safely via ref */}
        <input
          ref={inputRef}
          type="color"
          tabIndex={-1}
          value={safeInputVal}
          onChange={(e) => handleColorPick(e.target.value)}
          onInput={(e) => handleColorPick(e.currentTarget.value)}
          className="sr-only pointer-events-none fixed -top-96 left-0 opacity-0"
          aria-hidden="true"
        />
      </div>

      {/* Direct Hex input and Pipette trigger */}
      {showCustomInput && (
        <div className="flex items-center gap-2 pt-1">
          <div className="relative flex items-center">
            <span className="pointer-events-none absolute start-2.5 font-mono text-xs text-muted-fg">#</span>
            <input
              type="text"
              maxLength={6}
              value={hexText}
              onChange={handleHexInput}
              placeholder="RRGGBB"
              className="h-8 w-28 rounded-lg border border-border bg-surface ps-6 pe-2 font-mono text-xs uppercase tracking-wider text-fg focus:border-primary focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={openPicker}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-muted-fg hover:border-primary hover:text-fg transition-colors"
          >
            <Pipette size={13} />
            <span>{t("common.customColor")}</span>
          </button>
        </div>
      )}
    </div>
  );
}
