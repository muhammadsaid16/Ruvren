"use client";

import { useT } from "@/lib/i18n";

import { useState } from "react";
import { Share2, Lock, ShieldCheck } from "lucide-react";
import { Button, Modal, Input } from "@/components/ui";
import { exportBundle } from "@/app/actions";
import { SHARE_URL_LIMIT, encodeShareCompressed, encodeShareEncrypted, type SharedBundle } from "@/lib/share";

// SHARE button for the bundle cards page: copy a link (/share#…,
// works offline — the payload rides in the hash, no server) or download
// the same payload as a .studymax-bundle.json file for big decks.
export function ShareBundleButton({ bundleId, bundleName }: { bundleId: string; bundleName: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [tooBig, setTooBig] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [isEncryptedMode, setIsEncryptedMode] = useState(false);
  const [passcode, setPasscode] = useState("");

  async function payload(): Promise<SharedBundle> {
    const data = JSON.parse(await exportBundle(bundleId)) as {
      name: string; description?: string | null;
      cards: { front: string; back: string; description?: string | null; kind?: SharedBundle["cards"][number]["kind"]; choices?: string[] }[];
    };
    return {
      name: data.name,
      ...(data.description ? { description: data.description } : {}),
      cards: data.cards.map((c) => ({
        front: c.front,
        back: c.back,
        ...(c.description ? { description: c.description } : {}),
        ...(c.kind && c.kind !== "basic" ? { kind: c.kind } : {}),
        ...(c.choices?.length ? { choices: c.choices } : {}),
      })),
    };
  }

  async function makeLink() {
    setBusy(true); setError(""); setCopied(false);
    try {
      const p = await payload();
      if (!p.cards.length) {
        setError(`"${bundleName}" HAS NO CARDS YET — ADD CARDS BEFORE SHARING.`);
        return;
      }
      const hash = await encodeShareCompressed(p);
      if (hash.length > SHARE_URL_LIMIT) {
        setTooBig(true); setLink(null);
      } else {
        setTooBig(false);
        setLink(window.location.origin + "/share#" + hash);
      }
    } catch { setError(t("ui.could_not_build_share_link")); }
    finally { setBusy(false); }
  }

  async function makeEncryptedLink() {
    if (!passcode.trim()) {
      setError("Please enter a passcode to encrypt this deck.");
      return;
    }
    setBusy(true); setError(""); setCopied(false);
    try {
      const p = await payload();
      if (!p.cards.length) {
        setError(`"${bundleName}" HAS NO CARDS YET — ADD CARDS BEFORE SHARING.`);
        return;
      }
      const hash = await encodeShareEncrypted(p, passcode.trim());
      setTooBig(false);
      setLink(window.location.origin + "/share#" + hash);
    } catch { setError(t("ui.could_not_build_share_link")); }
    finally { setBusy(false); }
  }

  async function download(ext: "json" | "ruvren" = "ruvren") {
    setBusy(true); setError("");
    try {
      const p = await payload();
      if (!p.cards.length) {
        setError(`"${bundleName}" HAS NO CARDS YET — ADD CARDS BEFORE SHARING.`);
        return;
      }
      const blob = new Blob([JSON.stringify({ app: "studymax-share", version: 1, ...p }, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = bundleName.toLowerCase().replace(/[^a-z0-9]+/g, "-") + (ext === "ruvren" ? ".ruvren" : ".studymax-bundle.json");
      a.click();
      URL.revokeObjectURL(a.href);
    } catch { setError(t("ui.could_not_build_share_file")); }
    finally { setBusy(false); }
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch { setError("COPY FAILED — LONG-PRESS THE LINK INSTEAD."); }
  }

  return (
    <>
      <Button variant="secondary" onClick={() => { setOpen(true); setLink(null); setTooBig(false); setError(""); setIsEncryptedMode(false); setPasscode(""); }}>
        <Share2 size={16} />{t("common.share")}</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={t("modal.shareBundle")}>
        <div className="space-y-3">
          <p className="text-xs uppercase tracking-widest text-muted-fg">
            Anyone with the link or file can import “{bundleName}” into their library.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" disabled={busy} onClick={makeLink}>{busy ? "…" : t("ui.copy_link")}</Button>
            <Button variant="secondary" disabled={busy} onClick={() => download("ruvren")}>{busy ? "…" : t("ui.save_file")}</Button>
          </div>

          {/* Encrypted Sharing Section */}
          <div className="rounded-xl border border-border/80 bg-bg/60 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-fg">
                <Lock size={13} className="text-primary" />
                <span>{t("pro.encryptDeckPro")}</span>
              </div>
            </div>

            {!isEncryptedMode ? (
              <Button
                variant="secondary"
                size="sm"
                className="w-full text-xs font-semibold"
                onClick={() => {
                  setIsEncryptedMode(true);
                }}
              >
                <ShieldCheck size={13} className="text-emerald-500" />
                <span>{t("pro.createPasswordLink")}</span>
              </Button>
            ) : (
              <div className="space-y-2 pt-1">
                <Input
                  type="password"
                  placeholder={t("pro.passcodePlaceholder")}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  className="h-9 text-xs"
                />
                <Button
                  size="sm"
                  disabled={busy || !passcode.trim()}
                  onClick={makeEncryptedLink}
                  className="w-full text-xs font-bold"
                >
                  {busy ? "Encrypting…" : "Generate Encrypted Link"}
                </Button>
              </div>
            )}
          </div>

          {link && (
            <button type="button" onClick={copy} className="w-full break-all rounded-xl border border-primary bg-primary-container/10 p-3 text-start text-xs">
              {link}
              <span className="mt-1 block font-bold uppercase tracking-widest">{copied ? "Copied ✓" : t("ui.tap_to_copy")}</span>
            </button>
          )}
          {tooBig && <p className="text-xs uppercase tracking-widest text-tertiary">{t("ui.tooBigLink")}</p>}
          {error !== "" && <p className="text-xs font-bold uppercase tracking-widest text-danger">{error}</p>}
        </div>
      </Modal>
    </>
  );
}
