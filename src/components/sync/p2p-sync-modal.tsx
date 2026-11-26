"use client";

// ─── Peer-to-peer sync modal (transport: WebRTC DataChannel) ──
// Replaces the animated-QR air-gap modal. Two directions, no camera:
//
//   Send    — build a bundle, publish a 6-digit code, push the data the
//             moment a verified receiver dials in.
//   Receive — type the other device's code, pull the bundle, merge it.
//
// The file tab is unchanged and still the no-network fallback.
//
// Security note: a peer id is registered unauthenticated, so the sender only
// releases the bundle after the receiver proves it holds the install-derived
// secret (see lib/sync/p2p-protocol.ts). The six digits the user reads are a
// label, not the credential.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Download,
  FileUp,
  Loader2,
  Radio,
  Send,
  ShieldCheck,
} from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { showToast } from "@/components/toast";
import { useT } from "@/lib/i18n";
import { applySyncChanges } from "@/lib/db";
import { decodeBundle, deviceIdentity } from "@/lib/sync";
import {
  buildSyncBundle,
  decompressBundle,
  listSyncDecks,
  listSyncSubjects,
  summarizeBundle,
  type DeckScopeOption,
  type SubjectScopeOption,
  type SyncScope,
} from "@/lib/sync/bundle";
import {
  generateCode,
  parsePeerId,
  buildPeerId,
  P2P_CODE_DIGITS,
  type P2PFailure,
} from "@/lib/sync/p2p-protocol";
import {
  secretForCode,
  startSender,
  startReceiver,
  type ReceiveHandle,
  type SenderHandle,
} from "@/lib/sync/p2p-peer";

type Tab = "send" | "receive" | "file";

/** i18n key for each transport failure. */
const FAILURE_KEYS: Record<P2PFailure, string> = {
  "invalid-code": "sync.p2pErrInvalidCode",
  unauthorized: "sync.p2pErrUnauthorized",
  "connect-timeout": "sync.p2pErrConnectTimeout",
  "data-timeout": "sync.p2pErrDataTimeout",
  "peer-unavailable": "sync.p2pErrPeerUnavailable",
  network: "sync.p2pErrNetwork",
  "invalid-payload": "sync.p2pErrInvalidPayload",
  "same-device": "sync.p2pErrSameDevice",
  closed: "sync.p2pErrClosed",
};

function CodeDisplay({ code }: { code: string }) {
  return (
    <p
      className="select-all font-mono font-bold text-fg
        text-[clamp(1.5rem,10vw,2.25rem)] leading-tight
        tracking-[0.12em] sm:tracking-[0.3em]"
      dir="ltr"
      aria-label="pairing code"
    >
      {code}
    </p>
  );
}

// ─── Tab A: Send ──────────────────────────────────────────────

function SendTab() {
  const t = useT();
  const [scopeKind, setScopeKind] = useState<"full" | "subject" | "deck">("full");
  const [subjectId, setSubjectId] = useState("");
  const [subjects, setSubjects] = useState<SubjectScopeOption[] | null>(null);
  const [bundleId, setBundleId] = useState("");
  const [decks, setDecks] = useState<DeckScopeOption[] | null>(null);
  const [phase, setPhase] = useState<"idle" | "building" | "waiting" | "sent" | "done">("idle");
  const [code, setCode] = useState<string | null>(null);
  const [summary, setSummary] = useState<{
    cards: number;
    notes: number;
    subjects: number;
    decks: number;
  } | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const handleRef = useRef<SenderHandle | null>(null);
  // Set once the receiver acknowledges, so a late "closed" from tearing the
  // connection down is not reported as a failure.
  const ackedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listSyncSubjects(), listSyncDecks()])
      .then(([subjectList, deckList]) => {
        if (cancelled) return;
        setSubjects(subjectList);
        setDecks(deckList);
        setSubjectId((prev) => prev || subjectList[0]?.id || "");
        setBundleId((prev) => prev || deckList[0]?.id || "");
      })
      .catch(() => {
        if (!cancelled) {
          setSubjects([]);
          setDecks([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Tear the peer down on unmount so a closed modal leaves no open socket.
  useEffect(() => () => handleRef.current?.dispose(), []);

  const reset = () => {
    handleRef.current?.dispose();
    handleRef.current = null;
    ackedRef.current = false;
    setPhase("idle");
    setCode(null);
    setSummary(null);
    setErrorKey(null);
  };

  const generate = async () => {
    setPhase("building");
    setErrorKey(null);
    try {
      const scope: SyncScope =
      scopeKind === "subject" && subjectId
        ? { kind: "subject", subjectId }
        : scopeKind === "deck" && bundleId
          ? { kind: "deck", bundleId }
          : { kind: "full" };
      const bundle = await buildSyncBundle(scope);
      const info = summarizeBundle(bundle);
      // Show subjects and decks too. Reporting only cards and notes made a
      // subject transfer look like it had moved nothing but decks.
      setSummary({
        cards: info?.flashcards ?? 0,
        notes: info?.notes ?? 0,
        subjects: info?.subjects ?? 0,
        decks: info?.bundles ?? 0,
      });

      const nextCode = generateCode();
      handleRef.current = startSender({
        code: nextCode,
        secret: secretForCode(nextCode),
        bundle,
        callbacks: {
          onWaiting: () => {
            setCode(nextCode);
            setPhase("waiting");
          },
          onConnected: () => setPhase("sent"),
          onSent: () => setPhase("sent"),
          onAck: () => {
            ackedRef.current = true;
            setPhase("done");
            showToast(t("sync.p2pAcked"), "success");
            handleRef.current?.dispose();
            handleRef.current = null;
          },
          onPeerFailed: (reason) => {
            setErrorKey(FAILURE_KEYS[reason]);
            setPhase("idle");
            handleRef.current?.dispose();
            handleRef.current = null;
          },
          onFailed: (reason) => {
            // Tearing down after a confirmed sync also closes the socket;
            // that "closed" is our own doing, not a dropped transfer.
            if (ackedRef.current) return;
            setErrorKey(FAILURE_KEYS[reason]);
            setPhase("idle");
            handleRef.current?.dispose();
            handleRef.current = null;
          },
        },
      });
    } catch {
      setErrorKey("sync.p2pErrInvalidPayload");
      setPhase("idle");
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label={t("sync.p2pTabSend")}>
        {(
          [
            { kind: "full", title: t("sync.p2pScopeFull"), hint: t("sync.p2pScopeFullHint") },
            { kind: "subject", title: t("sync.p2pScopeSubject"), hint: t("sync.p2pScopeSubjectHint") },
            { kind: "deck", title: t("sync.p2pScopeDeck"), hint: t("sync.p2pScopeDeckHint") },
          ] as const
        ).map((opt) => (
          <button
            key={opt.kind}
            type="button"
            role="radio"
            aria-checked={scopeKind === opt.kind}
            onClick={() => {
              if (scopeKind !== opt.kind) reset();
              setScopeKind(opt.kind);
            }}
            className={`rounded-xl border px-4 py-3 text-start transition-colors ${
              scopeKind === opt.kind
                ? "border-primary/60 bg-primary-container/15"
                : "border-border bg-surface hover:border-primary/30"
            }`}
          >
            <p className="text-sm font-bold text-fg">{opt.title}</p>
            <p className="mt-0.5 text-xs text-muted-fg">{opt.hint}</p>
          </button>
        ))}
      </div>

      {scopeKind === "subject" && subjects !== null && subjects.length === 0 && (
        <p className="rounded-xl border border-border bg-surface px-3 py-2.5 text-xs leading-relaxed text-muted-fg">
          {t("sync.p2pNoSubjects")}
        </p>
      )}

      {scopeKind === "subject" && (subjects ?? []).length > 0 && (
        <select
          value={subjectId}
          onChange={(e) => {
            if (e.target.value !== subjectId) reset();
            setSubjectId(e.target.value);
          }}
          aria-label={t("sync.p2pChooseSubject")}
          className="w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm font-bold text-fg focus:outline-none"
        >
          {(subjects ?? []).map((s) => (
            <option key={s.id} value={s.id} className="bg-bg text-fg">
              {s.name} · {s.cardCount}
            </option>
          ))}
        </select>
      )}

      {scopeKind === "deck" && decks !== null && decks.length === 0 && (
        <p className="rounded-xl border border-border bg-surface px-3 py-2.5 text-xs leading-relaxed text-muted-fg">
          {t("sync.p2pNoDecks")}
        </p>
      )}

      {scopeKind === "deck" && (decks ?? []).length > 0 && (
        <select
          value={bundleId}
          onChange={(e) => {
            if (e.target.value !== bundleId) reset();
            setBundleId(e.target.value);
          }}
          aria-label={t("sync.p2pChooseDeck")}
          className="w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm font-bold text-fg focus:outline-none"
        >
          {(decks ?? []).map((d) => (
            <option key={d.id} value={d.id} className="bg-bg text-fg">
              {d.name}
              {d.subjectName ? ` — ${d.subjectName}` : ""} · {d.cardCount}
            </option>
          ))}
        </select>
      )}

      {(phase === "idle" || phase === "building") && (
        <Button
          size="sm"
          variant="primary"
          onClick={generate}
          loading={phase === "building"}
          disabled={
            (scopeKind === "subject" && !subjectId) || (scopeKind === "deck" && !bundleId)
          }
          className="w-full gap-2"
        >
          {phase === "building" ? (
            <>
              <Loader2 size={14} className="animate-spin" /> {t("sync.syncing")}
            </>
          ) : (
            <>
              <Radio size={14} /> {t("sync.p2pGenerate")}
            </>
          )}
        </Button>
      )}

      {(phase === "waiting" || phase === "sent") && code && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-primary/40 bg-primary-container/10 px-4 py-5">
          <CodeDisplay code={code} />
          <p className="text-xs font-bold uppercase tracking-widest text-primary">
            {phase === "sent" ? t("sync.p2pConnected") : t("sync.p2pWaiting")}
          </p>
          <p className="flex items-center gap-1.5 text-[11px] text-muted-fg">
            {phase === "sent" ? (
              <Loader2 size={11} className="animate-spin" />
            ) : (
              <ShieldCheck size={11} className="shrink-0" />
            )}
            {phase === "sent" ? t("sync.p2pSent") : t("sync.p2pSubtitle")}
          </p>
          {summary && (
            <span className="text-[11px] text-muted-fg">
              {t("sync.p2pHolding", {
                cards: summary.cards,
                notes: summary.notes,
                subjects: summary.subjects,
                decks: summary.decks,
              })}
            </span>
          )}
          <Button size="sm" variant="secondary" onClick={reset} className="mt-1 gap-2">
            {t("sync.p2pNewCode")}
          </Button>
        </div>
      )}

      {phase === "done" && (
        <div className="flex items-start gap-3 rounded-xl border border-success/40 bg-success/10 p-4">
          <Check size={18} className="mt-0.5 shrink-0 text-success" />
          <p className="text-sm font-bold text-fg">{t("sync.p2pAcked")}</p>
        </div>
      )}

      {errorKey && (
        <div className="flex items-start gap-2 rounded-xl border border-danger/40 bg-danger/10 p-3 text-xs text-danger">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <div className="space-y-2">
            <p>{t.dynamic(errorKey)}</p>
            <Button size="sm" variant="secondary" onClick={reset} className="gap-2">
              {t("sync.p2pRetry")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Tab B: Receive ───────────────────────────────────────────

function ReceiveTab({ onImported }: { onImported: () => void }) {
  const t = useT();
  const [code, setCode] = useState("");
  const [phase, setPhase] = useState<"idle" | "connecting" | "receiving" | "merging" | "done">("idle");
  const [done, setDone] = useState<{
    added: number;
    updated: number;
    deleted: number;
    subjects: number;
    decks: number;
    skipped: number;
  } | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const handleRef = useRef<ReceiveHandle | null>(null);

  useEffect(() => () => handleRef.current?.dispose(), []);

  const reset = useCallback(() => {
    handleRef.current?.dispose();
    handleRef.current = null;
    setPhase("idle");
    setCode("");
    setDone(null);
    setErrorKey(null);
  }, []);

  const connect = () => {
    const parsed = parsePeerId(code);
    if (!parsed) {
      setErrorKey("sync.p2pErrInvalidCode");
      return;
    }
    setErrorKey(null);
    setPhase("connecting");
    handleRef.current = startReceiver({
      peerId: buildPeerId(parsed.code),
      code: parsed.code,
      secret: secretForCode(parsed.code),
      callbacks: {
        onConnecting: () => setPhase("connecting"),
        onConnected: () => setPhase("receiving"),
        onReceiving: () => setPhase("merging"),
        onApplied: (report) => {
          const r = report as
            | {
                inserted?: number;
                replaced?: number;
                deleted?: number;
                skipped?: number;
                perTable?: Record<string, number>;
              }
            | undefined;
          const added = r?.inserted ?? 0;
          const updated = r?.replaced ?? 0;
          const deleted = r?.deleted ?? 0;
          // Spell out the subjects and decks: a bare count made a subject
          // transfer read as "only the decks arrived".
          const per = r?.perTable ?? {};
          const subjects = per.subjects ?? 0;
          const decks = per.bundles ?? 0;
          setDone({ added, updated, deleted, subjects, decks, skipped: r?.skipped ?? 0 });
          setPhase("done");
          showToast(t("sync.p2pApplied", { added, updated, deleted }), "success");
          onImported();
          // No dispose() here: the transport closes the channel itself once the
          // acknowledgement has flushed, so the sender sees a confirmation
          // rather than a dropped socket.
        },
        onFailed: (reason) => {
          setErrorKey(FAILURE_KEYS[reason]);
          setPhase("idle");
          handleRef.current?.dispose();
          handleRef.current = null;
        },
      },
    });
  };

  const busy = phase !== "idle" && phase !== "done";

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="p2p-code" className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-muted-fg">
          {t("sync.p2pCodeLabel")}
        </label>
        <input
          id="p2p-code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={P2P_MAX_INPUT}
          disabled={busy}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          placeholder={t("sync.p2pEnterCode")}
          className="w-full rounded-xl border border-border bg-bg px-3 py-2.5 text-center font-mono font-bold text-fg focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60
            text-[clamp(1.25rem,8vw,1.75rem)] tracking-[0.1em] sm:tracking-[0.3em]
            placeholder:text-xs placeholder:tracking-normal placeholder:font-sans sm:placeholder:text-sm"
          dir="ltr"
        />
      </div>

      {!busy && phase !== "done" && (
        <Button
          size="sm"
          variant="primary"
          onClick={connect}
          disabled={code.length !== P2P_CODE_LEN}
          className="w-full gap-2"
        >
          <Send size={14} /> {t("sync.p2pConnect")}
        </Button>
      )}

      {busy && (
        <div className="space-y-1.5">
          <div className="h-2 overflow-hidden rounded-full bg-surface">
            <div className="h-full w-1/3 animate-pulse rounded-full bg-primary" />
          </div>
          <p className="flex items-center justify-center gap-2 text-center text-sm text-muted-fg">
            <Loader2 size={14} className="animate-spin" />
            {phase === "connecting" ? t("sync.p2pConnecting") : t("sync.p2pReceiving")}
          </p>
        </div>
      )}

      {errorKey && (
        <div className="flex items-start gap-2 rounded-xl border border-danger/40 bg-danger/10 p-3 text-xs text-danger">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <div className="space-y-2">
            <p>{t.dynamic(errorKey)}</p>
            <Button size="sm" variant="secondary" onClick={reset} className="gap-2">
              {t("sync.p2pRetry")}
            </Button>
          </div>
        </div>
      )}

      {phase === "done" && done && (
        <div className="space-y-3">
          <div className="flex items-start gap-3 rounded-xl border border-success/40 bg-success/10 p-4">
            <Check size={18} className="mt-0.5 shrink-0 text-success" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-fg">
                {t("sync.p2pApplied", { added: done.added, updated: done.updated, deleted: done.deleted })}
              </p>
              {(done.subjects > 0 || done.decks > 0) && (
                <p className="text-xs text-muted-fg">
                  {t("sync.p2pArrived", { subjects: done.subjects, decks: done.decks })}
                </p>
              )}
              {done.skipped > 0 && (
                <p className="text-xs text-muted-fg">
                  {t("sync.p2pSkipped", { n: done.skipped })}
                </p>
              )}
            </div>
          </div>
          <Button size="sm" variant="secondary" onClick={reset} className="w-full">
            {t("sync.p2pNewCode")}
          </Button>
        </div>
      )}
    </div>
  );
}

// ─── Tab C: File backup (unchanged fallback) ──────────────────

function FileTab({ onImported }: { onImported: () => void }) {
  const t = useT();
  const [busy, setBusy] = useState<null | "export" | "import">(null);
  const [done, setDone] = useState<{ added: number; updated: number } | null>(null);
  const [badFile, setBadFile] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const exportFile = async () => {
    setBusy("export");
    try {
      const bundle = await buildSyncBundle({ kind: "full" });
      const blob = new Blob([bundle], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ruvren-backup-${new Date().toISOString().split("T")[0]}.ruvren.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(t("sync.toastExportSuccess"), "success");
    } catch {
      showToast(t("sync.toastExportFailed"), "danger");
    } finally {
      setBusy(null);
    }
  };

  const importFile = async (file: File) => {
    setBusy("import");
    setDone(null);
    setBadFile(false);
    try {
      const text = await file.text();
      const decoded =
        decodeBundle(text).ok ? decodeBundle(text) : decodeBundle(decompressBundle(text) ?? "");
      if (!decoded.ok || !decoded.payload) {
        setBadFile(true);
        return;
      }
      if (decoded.payload.deviceId === deviceIdentity().id) {
        showToast(t("sync.toastSameDevice"), "warning");
        return;
      }
      const report = await applySyncChanges(decoded.payload);
      setDone({ added: report.inserted, updated: report.replaced });
      showToast(t("sync.qrFileImported", { added: report.inserted, updated: report.replaced }), "success");
      onImported();
    } catch {
      setBadFile(true);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-xs leading-relaxed text-muted-fg">{t("sync.qrFileHint")}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" loading={busy === "export"} onClick={exportFile} className="gap-2">
          <Download size={14} /> {t("sync.qrExportFile")}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          loading={busy === "import"}
          onClick={() => fileRef.current?.click()}
          className="gap-2"
        >
          <FileUp size={14} /> {t("sync.qrImportFile")}
        </Button>
        <input
          ref={fileRef}
          type="file"
          aria-label={t("sync.qrImportFile")}
          accept=".ruvren.json,.ruvren,.json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void importFile(file);
            e.target.value = "";
          }}
        />
      </div>
      {badFile && (
        <div className="flex items-start gap-2 rounded-xl border border-danger/40 bg-danger/10 p-3 text-xs text-danger">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <p>{t("sync.qrBadFile")}</p>
        </div>
      )}
      {done && (
        <div className="flex items-start gap-3 rounded-xl border border-success/40 bg-success/10 p-4">
          <Check size={18} className="mt-0.5 shrink-0 text-success" />
          <p className="text-sm font-bold text-fg">
            {t("sync.qrFileImported", { added: done.added, updated: done.updated })}
          </p>
        </div>
      )}
    </div>
  );
}

// ─── Shell ───────────────────────────────────────────────────

const P2P_CODE_LEN = P2P_CODE_DIGITS;
const P2P_MAX_INPUT = 16; // the digits, or a pasted full peer id

export function P2PSyncModal({ onClose, onImported }: { onClose: () => void; onImported?: () => void }) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("send");

  const tabs: { id: Tab; label: string; icon: typeof Send }[] = [
    { id: "send", label: t("sync.p2pTabSend"), icon: Radio },
    { id: "receive", label: t("sync.p2pTabReceive"), icon: Send },
    { id: "file", label: t("sync.p2pTabFile"), icon: FileUp },
  ];

  return (
    <Modal open onClose={onClose} title={t("sync.p2pTitle")} maxWidth="max-w-2xl">
      <p className="-mt-1 text-xs leading-relaxed text-muted-fg">{t("sync.p2pSubtitle")}</p>
      <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl border border-border bg-surface p-1" role="tablist">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-bold uppercase tracking-widest transition-colors ${
              tab === id ? "bg-primary-container/25 text-primary" : "text-muted-fg hover:text-fg"
            }`}
          >
            <Icon size={13} />
            {label}
          </button>
        ))}
      </div>
      <div className="mt-4" role="tabpanel">
        {tab === "send" && <SendTab key="send" />}
        {tab === "receive" && <ReceiveTab key="receive" onImported={() => onImported?.()} />}
        {tab === "file" && <FileTab key="file" onImported={() => onImported?.()} />}
      </div>
      <div className="mt-3 flex justify-end">
        <Button size="sm" variant="secondary" onClick={onClose}>
          {t("sync.done")}
        </Button>
      </div>
    </Modal>
  );
}