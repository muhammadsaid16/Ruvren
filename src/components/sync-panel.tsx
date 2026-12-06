"use client";
import { useT } from "@/lib/i18n";
import { useAppStore } from "@/lib/store";
import { formatRelative } from "@/lib/format";

// ─── Sync Panel (Study OS §19) ───────────────────────────────────
// Core mental model:
//   - ONE user, ONE library, many screens.
//   - Two paired devices are EQUAL PEERS: there is no main device, no sync
//     authority and no replica. Either side may create, edit or delete and the
//     change lands on the other.
//   - Transport is WebRTC over a pairing code (lib/sync/device-sync-manager),
//     with windows/tabs of the same browser kept in step over BroadcastChannel.
//   - Manual export/import is strictly demoted to emergency backup/recovery.

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, startTransition } from "react";
import {
  Wifi,
  WifiOff,
  Laptop,
  Smartphone,
  RefreshCw,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Download,
  Upload,
  Trash2,
  Radio,
} from "lucide-react";
import { Button, Input } from "@/components/ui";
import { PairNewDeviceCard } from "@/components/sync/pair-new-device-card";
import { usePeerSync } from "@/components/sync/peer-sync-provider";
import { showToast } from "@/components/toast";
import { HairlineVault } from "@/components/hairline-figure";
import {
  applySyncChanges,
  collectSyncChanges,
  getSyncStatus,
  pruneTombstones,
  type SyncStatus,
} from "@/lib/db";
import { decodeBundle, deviceIdentity, encodeBundle, setDeviceName } from "@/lib/sync";
import type { Translate } from "@/lib/i18n";
import {
  resolveSyncState,
  startTabSync,
  syncOpenTabs,
  type DeviceSyncState,
} from "@/lib/sync-lan";

// Peer-to-peer sync loads client-side only: it opens a WebRTC DataChannel,
// which must never execute on the server.
const P2PSyncModal = dynamic(
  () => import("@/components/sync/p2p-sync-modal").then((m) => m.P2PSyncModal),
  { ssr: false }
);

const PRUNE_AFTER_DAYS = 30;

function formatRelativeSyncTime(
  timestamp: number,
  t: Translate,
  lang: "en" | "ar"
): string {
  if (!timestamp) return t("sync.relNever");
  return formatRelative(new Date(timestamp), lang);
}

export function SyncPanel() {
  const t = useT();
  const lang = useAppStore((s) => s.lang);
  const peer = usePeerSync();

  // Browser-only state (localStorage). It must NOT be read during the first
  // render: the server rendered the defaults while the client rendered the
  // stored values, so React threw the whole panel away with "Hydration
  // failed…". It starts at the SSR-safe default and the mount effect fills it.
  const [deviceName, setDeviceNameState] = useState("This device");
  const [p2pOpen, setP2pOpen] = useState(false);
  const [isSyncingManual, setIsSyncingManual] = useState(false);
  const [showBackupSection, setShowBackupSection] = useState(true);

  // Backup & emergency export state
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [busy, setBusy] = useState<null | "export" | "import" | "prune">(null);
  const [confirmPrune, setConfirmPrune] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const refreshData = useCallback(() => {
    startTransition(() => {
      setDeviceNameState(deviceIdentity().name);
    });
    getSyncStatus().then((s) => {
      startTransition(() => {
        setStatus(s);
      });
    }).catch(() => {});
  }, []);

  useEffect(() => {
    refreshData();

    // Keep every open tab/window of this browser in step.
    const stopTabSync = startTabSync();

    const onStorage = () => refreshData();
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onStorage);

    return () => {
      stopTabSync();
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onStorage);
    };
  }, [refreshData]);

  const isLinked = Boolean(peer?.isPaired);

  // One status for the card, derived from the live peer link. "synced" is only
  // ever shown for an actual connection: a clean run that reached nobody is
  // "idle", never "Synced".
  const syncState: DeviceSyncState = useMemo(() => {
    if (!peer) return "idle";
    switch (peer.status) {
      case "syncing":
      case "connecting":
        return "syncing";
      case "connected":
        return resolveSyncState({ success: true, reached: true });
      default:
        return peer.error
          ? resolveSyncState({ success: false, reached: false })
          : isLinked
          ? "offline"
          : "idle";
    }
  }, [peer, isLinked]);

  const linkedName = peer?.connectedPeerName || t("sync.pairedPeerDefaultName");
  const linkedLastSync = peer?.lastSyncAt ?? 0;

  const handleSyncNow = async () => {
    if (!isLinked) {
      showToast(t("sync.toastNotLinked"), "warning");
      return;
    }
    setIsSyncingManual(true);
    try {
      await peer?.syncNow();
      await syncOpenTabs(0);
      showToast(t("sync.toastSyncSuccess"), "success");
    } catch {
      showToast(t("sync.toastSyncError"), "danger");
    } finally {
      setIsSyncingManual(false);
      refreshData();
    }
  };

  const handleUnlink = () => {
    if (typeof window !== "undefined" && !window.confirm(t("sync.liveUnpairConfirm"))) {
      return;
    }
    peer?.stopSync();
    showToast(t("sync.toastUnlinked"), "info");
  };

  const handleSaveDeviceName = () => {
    const trimmed = deviceName.trim();
    const nameToSave = trimmed === "هذا الجهاز" ? "This device" : (trimmed || "This device");
    const updated = setDeviceName(nameToSave);
    setDeviceNameState(updated.name);
    showToast(t("sync.toastNameSaved"));
    refreshData();
  };

  // Emergency file export/import
  const handleExportBundle = async () => {
    setBusy("export");
    try {
      const payload = await collectSyncChanges(0);
      const blob = new Blob([encodeBundle(payload)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ruvren-emergency-backup-${new Date().toISOString().split("T")[0]}.json`;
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

  const handleImportBundle = async (file: File) => {
    setBusy("import");
    try {
      const text = await file.text();
      const decoded = decodeBundle(text);
      if (!decoded.ok || !decoded.payload) {
        showToast(t("sync.toastNotDeviceBundle"), "warning");
        return;
      }
      if (decoded.payload.deviceId === deviceIdentity().id) {
        showToast(t("sync.toastSameDevice"), "warning");
        return;
      }
      const report = await applySyncChanges(decoded.payload);
      showToast(t("sync.toastImportSuccess", { inserted: report.inserted, replaced: report.replaced }), "success");
      refreshData();
    } catch {
      showToast(t("sync.toastNotDeviceBundle"), "warning");
    } finally {
      setBusy(null);
    }
  };

  const runPrune = async () => {
    setBusy("prune");
    try {
      const cutoff = Date.now() - PRUNE_AFTER_DAYS * 24 * 60 * 60 * 1000;
      const removed = await pruneTombstones(cutoff);
      showToast(t("sync.toastPruneSuccess", { count: removed }), "success");
      setConfirmPrune(false);
      refreshData();
    } catch {
      showToast(t("sync.toastPruneFailed"), "danger");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="mt-8 sm:mt-12 max-w-3xl space-y-4 sm:space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-fg">{t("sync.title")}</h2>
          <p className="mt-1 text-xs text-muted-fg">
            {t("sync.desc")}
          </p>
        </div>
        <div className="hidden sm:flex w-24 h-20 sm:w-28 sm:h-24 shrink-0 items-center justify-center">
          <HairlineVault intensity={0.7} play />
        </div>
      </div>

      {/* Device & Sync Status Card */}
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
          {/* This Device */}
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-fg">
              {t("sync.thisDevice")}
            </p>
            <p className="text-base font-bold text-fg truncate">
              {deviceName || t("sync.thisDeviceTag")}
            </p>
            <span className="inline-flex items-center gap-1 rounded-md bg-primary-container/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary">
              <ShieldCheck size={12} />
              {t("sync.unifiedPeer")}
            </span>
          </div>

          {/* Sync Status */}
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-fg">
              {t("sync.statusTitle")}
            </p>
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  syncState === "synced"
                    ? "bg-secondary animate-pulse"
                    : syncState === "syncing"
                    ? "bg-flow animate-spin"
                    : syncState === "idle"
                    ? "bg-muted-fg/60"
                    : "bg-danger/60"
                }`}
              />
              <span className="text-sm font-semibold capitalize text-fg">
                {syncState === "synced"
                  ? t("sync.synced")
                  : syncState === "syncing"
                  ? t("sync.syncing")
                  : syncState === "idle"
                  ? t("sync.noDeviceYet")
                  : t("sync.offline")}
              </span>
            </div>
            <p className="text-[11px] text-muted-fg">
              {syncState === "synced"
                ? t("sync.allUpToDate")
                : syncState === "idle"
                ? t("sync.noDeviceYetHint")
                : syncState === "syncing"
                ? t("sync.connectingPeerText")
                : t("sync.peerOfflineHint")}
            </p>
          </div>

          {/* Linked Device */}
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-fg">
              {t("sync.linkTitle")}
            </p>
            <div className="flex items-center gap-2">
              {isLinked && peer?.status === "connected" ? (
                <>
                  <Wifi size={15} className="text-secondary" />
                  <span className="text-sm font-semibold text-fg">{t("sync.linkActive")}</span>
                </>
              ) : (
                <>
                  <WifiOff size={15} className="text-muted-fg" />
                  <span className="text-sm font-semibold text-muted-fg">{t("sync.linkInactive")}</span>
                </>
              )}
            </div>
            <p className="text-[11px] text-muted-fg">
              {isLinked ? linkedName : t("sync.linkedDeviceNone")}
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-xl border border-primary/20 bg-primary-container/10 px-4 py-3">
          <p className="text-xs text-fg/90">
            <strong>{t("sync.autoActive")}</strong>
          </p>
        </div>

        {/* Action Buttons */}
        <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-border pt-5">
          <Button
            size="sm"
            variant="primary"
            onClick={() => setP2pOpen(true)}
            className="gap-2 font-semibold"
          >
            <Radio size={15} />
            {t("sync.p2pSyncButton")}
          </Button>

          <Button
            size="sm"
            variant="secondary"
            loading={isSyncingManual}
            onClick={handleSyncNow}
            className="gap-2"
          >
            <RefreshCw size={14} className={isSyncingManual ? "animate-spin" : ""} />
            {t("sync.syncNow")}
          </Button>
        </div>
      </div>

      {/* Pair once, then the two devices find each other on every launch.
          The manual Device Sync modal stays available as the on-demand
          fallback. */}
      <PairNewDeviceCard />

      {/* Linked Device */}
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
        <div className="border-b border-border pb-4">
          <h3 className="text-sm font-bold uppercase tracking-wider text-fg">
            {t("sync.linkedDeviceTitle")}
          </h3>
          <p className="mt-0.5 text-xs text-muted-fg">
            {t("sync.linkedDeviceDesc")}
          </p>
        </div>

        <div className="mt-4 divide-y divide-border">
          {/* This device */}
          <div className="flex items-center justify-between py-3.5 first:pt-1">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-muted/60 text-muted-fg border border-border">
                <Laptop size={17} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm text-fg">
                    {deviceName || t("sync.thisDeviceTag")}
                  </span>
                  <span className="rounded-md bg-secondary/15 px-1.5 py-0.5 text-[10px] font-bold text-secondary">
                    {t("sync.thisDeviceTag")}
                  </span>
                </div>
                <p className="text-xs text-muted-fg">{t("sync.linkedDeviceSelfHint")}</p>
              </div>
            </div>
          </div>

          {/* The other peer */}
          {isLinked ? (
            <div className="flex items-center justify-between py-3.5 last:pb-1">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-muted/60 text-muted-fg border border-border">
                  <Smartphone size={17} />
                </div>
                <div>
                  <span className="font-semibold text-sm text-fg">{linkedName}</span>
                  <p className="text-xs text-muted-fg">
                    {linkedLastSync
                      ? t("sync.lastSyncLabel", { time: formatRelativeSyncTime(linkedLastSync, t, lang) })
                      : t("sync.relNever")}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                    peer?.status === "connected" ? "text-secondary" : "text-muted-fg"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      peer?.status === "connected" ? "bg-secondary" : "bg-muted-fg/60"
                    }`}
                  />
                  {peer?.status === "connected" ? t("sync.synced") : t("sync.offline")}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 w-8 p-0 text-muted-fg hover:text-error"
                  title={t("sync.unpairDevice")}
                  onClick={handleUnlink}
                >
                  <Trash2 size={14} />
                </Button>
              </div>
            </div>
          ) : (
            <p className="py-4 text-sm text-muted-fg">{t("sync.linkedDeviceNone")}</p>
          )}
        </div>

        {/* Device Name Setting */}
        <div className="mt-6 flex flex-wrap items-end gap-3 border-t border-border pt-4">
          <div className="min-w-[240px] flex-1">
            <Input
              label={t("sync.thisDeviceNameLabel")}
              value={deviceName === "This device" && lang === "ar" ? "هذا الجهاز" : deviceName}
              placeholder={t("sync.thisDeviceNamePlaceholder")}
              maxLength={40}
              onChange={(e) => setDeviceNameState(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSaveDeviceName();
              }}
            />
          </div>
          <Button size="sm" variant="secondary" onClick={handleSaveDeviceName}>
            {t("sync.saveName")}
          </Button>
        </div>
      </div>

      {/* Peer-to-peer device sync over WebRTC: one device publishes a pairing
          code, the other types it in and receives the library. */}
      {p2pOpen && (
        <P2PSyncModal
          onClose={() => {
            setP2pOpen(false);
            refreshData();
          }}
          onImported={refreshData}
        />
      )}

      {/* Demoted: Manual Backup & Emergency Recovery Drawer */}
      <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <button
          type="button"
          onClick={() => setShowBackupSection(!showBackupSection)}
          className="flex w-full items-center justify-between text-start"
        >
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-fg">
              {t("sync.manualBackupTitle")}
            </h4>
            <p className="text-[11px] text-muted-fg/80">
              {t("sync.manualBackupDesc")}
            </p>
          </div>
          {showBackupSection ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {showBackupSection && (
          <div className="mt-4 space-y-4 border-t border-border pt-4">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" loading={busy === "export"} onClick={handleExportBundle}>
                <Download size={14} /> {t("sync.exportForDevice")}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                loading={busy === "import"}
                onClick={() => fileRef.current?.click()}
              >
                <Upload size={14} /> {t("sync.restoreFromFile")}
              </Button>
              <input
                ref={fileRef}
                type="file"
                aria-label={t("sync.restoreFromFile")}
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleImportBundle(file);
                  e.target.value = "";
                }}
              />
            </div>

            {status && (
              <div className="flex items-center justify-between pt-2 text-xs text-muted-fg">
                <span>
                  {t("sync.statusRecords", { records: status.rowCount, tombstones: status.tombstoneCount })}
                </span>
                {!confirmPrune ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={status.tombstoneCount === 0}
                    onClick={() => setConfirmPrune(true)}
                  >
                    <Trash2 size={13} /> {t("sync.pruneDeletions")}
                  </Button>
                ) : (
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="danger" loading={busy === "prune"} onClick={runPrune}>
                      {t("sync.confirmPrune")}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setConfirmPrune(false)}>
                      {t("sync.cancel")}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
