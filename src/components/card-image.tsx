"use client";

// ─── Card image UI (Contract 7 consumer boundary) ────────────────
// Review faces render <CardImage rec={...}/>; editors manage drafts with
// <CardImagePicker/>. All blob→URL lifecycle lives here so pages never
// call URL.createObjectURL themselves.

import { useEffect, useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import type { CardImageRec } from "@/lib/db";
import { useCardImageUrl, isSupportedImage } from "@/lib/card-images";
import { useT } from "@/lib/i18n";

/** The review-face renderer. Renders nothing when there is no image. Supports single rec or array (up to 5). */
export function CardImage({
  rec,
  recs,
  className = "",
  maxWidth = 340,
}: {
  rec?: CardImageRec | null | undefined;
  recs?: CardImageRec[] | null;
  className?: string;
  maxWidth?: number;
}) {
  const list = (recs ?? (rec ? [rec] : [])).filter(Boolean) as CardImageRec[];
  if (!list.length) return null;
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {list.map((r) => (
        <CardImageInner key={r.id} rec={r} maxWidth={list.length > 1 ? Math.min(maxWidth, 180) : maxWidth} className={className} />
      ))}
    </div>
  );
}

function CardImageInner({ rec, maxWidth, className }: { rec: CardImageRec; maxWidth: number; className: string }) {
  const url = useCardImageUrl(rec);
  if (!url) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={rec.name} style={{ maxWidth }} className={`max-h-56 w-auto rounded-xl border border-border/60 object-contain ${className}`} draggable={false} />;
}

/** Object-URL preview for a not-yet-saved File (create/edit drafts). */
export function useFileUrl(file: File | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- object-URL lifecycle must live in the effect; the null reset is part of it
      setUrl(null);
      return;
    }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
}

/** Thumb for an already-saved image. Hoisted out of the picker's map so the hook count never depends on list length. */
function SavedThumb({ rec }: { rec: CardImageRec }) {
  const u = useCardImageUrl(rec);
  if (!u) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={u} alt="" className="h-7 w-7 rounded object-cover" />;
}

/** Thumb for a picked-but-unsaved draft File (object URL lives in useFileUrl). */
function DraftThumb({ file }: { file: File }) {
  const url = useFileUrl(file);
  if (!url) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" className="h-7 w-7 rounded object-cover" />;
}

/**
 * Controlled draft picker. The parent owns the File state so the draft
 * survives modal re-renders and applies only when the parent saves.
 * Removal is instant (like wallpaper delete); picking a file is cancel-safe.
 *
 * `saved` is the image already stored for this side: it previews alongside the
 * draft so an edit reads as "here is what's there, here is what you're adding",
 * and it can be removed on its own.
 *
 * Paste: the wrapper is focusable and accepts a pasted image, so a screenshot
 * from anywhere can land on a card without saving it to disk first.
 */
export function CardMultiPicker({
  files,
  onFiles,
  label,
  saved,
  onRemoveSaved,
}: {
  files: File[];
  onFiles: (f: File[]) => void;
  label: string;
  saved?: CardImageRec[];
  onRemoveSaved?: (id: string) => void;
}) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const total = (saved?.length ?? 0) + files.length;
  const addFiles = (list: FileList | File[]) => {
    const arr = Array.from(list as FileList);
    const ok: File[] = [];
    for (const f of arr) {
      if (total + ok.length >= 5) { setError("Max 5 images"); break; }
      if (!isSupportedImage(f)) { setError("JPG/PNG/WebP/GIF/AVIF · max 8 MB"); continue; }
      ok.push(f);
    }
    if (ok.length) { setError(""); onFiles([...files, ...ok]); }
  };
  return (
    <div tabIndex={0} onPaste={(e) => {
      const items = Array.from(e.clipboardData?.items ?? []).filter((i) => i.type.startsWith("image/"));
      if (!items.length) return;
      e.preventDefault();
      addFiles(items.map((it) => it.getAsFile()!).filter(Boolean) as File[]);
    }} className="flex flex-wrap items-center gap-2 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" multiple className="hidden" onChange={(e) => { const fl = e.target.files; e.target.value=""; if(fl) addFiles(fl); }} />
      <button type="button" onClick={() => inputRef.current?.click()} disabled={total>=5} className="flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-muted-fg hover:border-primary/60 hover:text-primary disabled:opacity-40">
        <ImagePlus size={12} /> {label} {total>=1 && `(${total}/5)`}
      </button>
      <span className="hidden text-[10px] uppercase tracking-widest text-muted-fg/60 sm:inline">{t("img.pasteHint")}</span>
      {saved?.map((s) => (
        <span key={s.id} className="flex items-center gap-1 text-[10px] font-bold uppercase text-muted-fg"><SavedThumb rec={s}/><span className="max-w-[6rem] truncate normal-case">{s.name}</span>{onRemoveSaved && <button type="button" onClick={()=>onRemoveSaved(s.id)} className="text-muted-fg hover:text-danger"><X size={12}/></button>}</span>
      ))}
      {files.map((f,i) => (
        <span key={i} className="flex items-center gap-1 text-[10px] font-bold uppercase text-primary"><DraftThumb file={f}/><span className="max-w-[6rem] truncate normal-case">{f.name}</span><button type="button" onClick={()=>onFiles(files.filter((_,j)=>j!==i))} className="text-muted-fg hover:text-danger"><X size={12}/></button></span>
      ))}
      {error && <span className="text-[10px] font-bold text-danger">{error}</span>}
    </div>
  );
}

export function CardImagePicker({
  file,
  onFile,
  label,
  saved,
  onRemoveSaved,
}: {
  file: File | null;
  onFile: (f: File | null) => void;
  label: string;
  saved?: CardImageRec | null;
  onRemoveSaved?: () => void;
}) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const url = useFileUrl(file);
  const savedUrl = useCardImageUrl(saved);

  const accept = (f: File | null | undefined) => {
    if (!f) return;
    if (!isSupportedImage(f)) {
      setError("JPG/PNG/WebP/GIF/AVIF · max 8 MB");
      return;
    }
    setError("");
    onFile(f);
  };

  return (
    <div
      tabIndex={0}
      onPaste={(e) => {
        const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith("image/"));
        const blob = item?.getAsFile() ?? null;
        if (!blob) return;
        e.preventDefault();
        accept(new File([blob], blob.name || `pasted.${blob.type.split("/")[1] ?? "png"}`, { type: blob.type }));
      }}
      className="flex flex-wrap items-center gap-2 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          e.target.value = ""; // allow re-picking the same file
          accept(f);
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-muted-fg transition-colors hover:border-primary/60 hover:text-primary"
      >
        <ImagePlus size={12} />
        {label}
      </button>
      <span className="hidden text-[10px] uppercase tracking-widest text-muted-fg/60 sm:inline">
        {t("img.pasteHint")}
      </span>
      {saved && !file && (
        <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-fg">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {savedUrl && <img src={savedUrl} alt="" className="h-7 w-7 rounded object-cover" />}
          <span className="max-w-[9rem] truncate normal-case">{saved.name}</span>
          {onRemoveSaved && (
            <button type="button" aria-label={t("img.remove")} onClick={onRemoveSaved} className="text-muted-fg hover:text-danger">
              <X size={12} />
            </button>
          )}
        </span>
      )}
      {file && (
        <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-primary">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {url && <img src={url} alt="" className="h-7 w-7 rounded object-cover" />}
          <span className="max-w-[9rem] truncate normal-case">{file.name}</span>
          <button type="button" aria-label={t("img.remove")} onClick={() => onFile(null)} className="text-muted-fg hover:text-danger">
            <X size={12} />
          </button>
        </span>
      )}
      {error && <span className="text-[10px] font-bold text-danger">{error}</span>}
    </div>
  );
}
