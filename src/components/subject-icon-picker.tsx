"use client";

import { useT } from "@/lib/i18n";
import {
  BookOpen,
  Brain,
  Calculator,
  Atom,
  Code,
  Palette,
  Gamepad2,
  Globe,
  Heart,
  Star,
  Zap,
  Target,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export const SUBJECT_ICONS: Record<string, LucideIcon> = {
  "book-open": BookOpen,
  brain: Brain,
  calculator: Calculator,
  atom: Atom,
  code: Code,
  palette: Palette,
  gamepad: Gamepad2,
  globe: Globe,
  heart: Heart,
  star: Star,
  zap: Zap,
  target: Target,
  // Backwards compatibility for existing subjects saved with "music"
  music: Gamepad2,
};

export const SUBJECT_ICON_NAMES = [
  "book-open",
  "brain",
  "calculator",
  "atom",
  "code",
  "palette",
  "gamepad",
  "globe",
  "heart",
  "star",
  "zap",
  "target",
];

export function SubjectIconPicker({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (name: string) => void;
  className?: string;
}) {
  const t = useT();
  return (
    <div className={cn("space-y-2", className)}>
      <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-muted-fg">{t("ui.icon")}</p>
      <div className="grid grid-cols-6 gap-1.5">
        {SUBJECT_ICON_NAMES.map((name) => {
          const Icon = SUBJECT_ICONS[name];
          const active = name === value || (name === "gamepad" && value === "music");
          return (
            <button
              key={name}
              type="button"
              onClick={() => onChange(name)}
              aria-label={`Icon: ${name}`}
              aria-pressed={active}
              className={cn(
                "flex aspect-square items-center justify-center rounded-xl border transition-all",
                active
                  ? "border-primary bg-primary-container/15 text-primary"
                  : "border-border bg-bg text-muted-fg hover:border-primary hover:text-primary hover:bg-primary-container/15"
              )}
            >
              {Icon ? <Icon size={18} /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
