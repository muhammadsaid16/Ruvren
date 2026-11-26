"use client";

// ─── Real-Time P2P Device Sync Card ─────────────────────────────
//
// Dual-dialing WebRTC device synchronization with Crockford Base32
// pairing codes, QR code pairing, reload survival with stable tokens,
// pure JS SHA-256 cipher, dual exponential backoff ladder to prevent
// HTTP 429 rate limit bans, and live Dexie database synchronization.

import { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import {
  Check,
  Copy,
  Globe,
  Link2,
  QrCode,
  RefreshCw,
  Shield,
  Trash2,
  Users,
  Camera,
  AlertCircle,
  WifiOff,
} from "lucide-react";
import { Button } from "@/components/ui";
import { showToast } from "@/components/toast";
import { useT } from "@/lib/i18n";
import {
  generatePairingCode,
  normalizePairingCode,
  isValidPairingCode,
  formatDisplayCode,
} from "@/lib/sync/crockford";
import { generateQrSvg, isCameraContextSecure } from "@/lib/sync/qr";
import {
  type BrokerConfig,
  defaultBroker,
  describeBroker,
  loadBroker,
  parseBrokerAddress,
  resetBroker,
  saveBroker,
} from "@/lib/sync/device-sync-manager";
import { CameraQrScanner } from "./camera-qr-scanner";
import { usePeerSync } from "./peer-sync-provider";

const emptySubscribe = () => () => {};

export function PairNewDeviceCard() {
  const t = useT();
  const sync = usePeerSync();
  const hydrated = useSyncExternalStore(emptySubscribe, () => true, () => false);

  // Local state
  const [tab, setTab] = useState<"host" | "guest">("host");
  const [generatedCode, setGeneratedCode] = useState<{ raw: string; formatted: string } | null>(null);
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [inputCode, setInputCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showBrokerConfig, setShowBrokerConfig] = useState(false);
  const [brokerOverride, setBrokerOverride] = useState<BrokerConfig | null>(null);
  const [brokerInputOverride, setBrokerInputOverride] = useState<string | null>(null);
  const [brokerNote, setBrokerNote] = useState<string | null>(null);
  const [cameraWarning, setCameraWarning] = useState<string | null>(null);
  const [showScanner, setShowScanner] = useState(false);

  const broker = brokerOverride ?? (hydrated ? loadBroker() : defaultBroker());
  const brokerInput = brokerInputOverride ?? describeBroker(broker);
  const setBrokerInput = (val: string) => setBrokerInputOverride(val);

  // Initialize a fresh code if none active
  useEffect(() => {
    if (!sync?.code && !generatedCode) {
      const id = requestAnimationFrame(() => {
        setGeneratedCode(generatePairingCode());
      });
      return () => cancelAnimationFrame(id);
    }
  }, [sync?.code, generatedCode]);

  // Generate QR code SVG for direct pairing link
  const activePairingCode = sync?.code || generatedCode?.raw || "";
  useEffect(() => {
    if (!activePairingCode || typeof window === "undefined") return;
    const norm = normalizePairingCode(activePairingCode);
    const link = `${window.location.origin}/?pair=${norm}`;
    generateQrSvg(link, { margin: 1, width: 180 })
      .then((svg) => setQrSvg(svg))
      .catch(() => setQrSvg(null));
  }, [activePairingCode]);

  const copyCode = async () => {
    const codeToCopy = sync?.code ? formatDisplayCode(sync.code) : (generatedCode?.formatted || "");
    if (!codeToCopy) return;

    try {
      await navigator.clipboard.writeText(codeToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      showToast(t("sync.liveVaultCopied"), "success");
    } catch {
      // Fallback
      const ta = document.createElement("textarea");
      ta.value = codeToCopy;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      showToast(t("sync.liveVaultCopied"), "success");
    }
  };

  const handleStartHost = () => {
    if (!generatedCode) return;
    sync?.startSync(generatedCode.raw, "host");
    showToast(t("sync.liveVaultPaired"), "success");
  };

  const handleConnectGuest = () => {
    const norm = normalizePairingCode(inputCode);
    if (!isValidPairingCode(norm)) {
      setErrorMsg(t("sync.liveVaultInvalid"));
      return;
    }
    setErrorMsg(null);
    sync?.startSync(norm, "guest");
    showToast(t("sync.liveVaultPaired"), "success");
  };

  const handleUnpair = () => {
    if (typeof window !== "undefined" && !window.confirm(t("sync.liveUnpairConfirm"))) {
      return;
    }
    sync?.stopSync();
    const fresh = generatePairingCode();
    setGeneratedCode(fresh);
    setInputCode("");
    showToast(t("sync.liveUnpair"), "info");
  };

  const handleSaveBroker = () => {
    const parsed = parseBrokerAddress(brokerInput);
    if (!parsed) {
      setBrokerNote("Invalid broker address. Try https://host or http://host:9000");
      return;
    }
    saveBroker(parsed);
    setBrokerOverride(parsed);
    setBrokerInputOverride(describeBroker(parsed));
    setBrokerNote("Saved. Restarting connection with new broker...");
    showToast("Signaling broker settings saved", "success");
    sync?.restart();
  };

  const handleResetBroker = () => {
    const next = resetBroker();
    setBrokerOverride(next);
    setBrokerInputOverride(describeBroker(next));
    setBrokerNote("Reset to default public broker (0.peerjs.com).");
    showToast("Reset to public broker", "info");
    sync?.restart();
  };

  const handleCameraScanClick = () => {
    if (!isCameraContextSecure()) {
      setCameraWarning(t("sync.cameraSecureNotice"));
      return;
    }
    setCameraWarning(null);
    setShowScanner(true);
  };

  const handleScanSuccess = (scannedCode: string) => {
    setShowScanner(false);
    setInputCode(scannedCode);
    sync?.startSync(scannedCode, "guest");
    showToast(t("sync.liveVaultPaired"), "success");
  };

  const pageIsSecure = typeof window !== "undefined" && window.location.protocol === "https:";
  const brokerIsBlocked = pageIsSecure && !broker.secure;

  // Status badge styling
  const statusBadge = useMemo(() => {
    if (!sync?.isPaired) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-[11px] font-semibold text-muted-fg">
          <WifiOff size={12} />
          {t("sync.liveNotPaired")}
        </span>
      );
    }
    switch (sync.status) {
      case "connected":
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            {t("sync.liveBadgeReady")}
          </span>
        );
      case "syncing":
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
            <RefreshCw size={11} className="animate-spin" />
            {t("sync.liveSyncing")}
          </span>
        );
      case "connecting":
      default:
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/20 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
            <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
            {t("sync.livePhase_connecting")}
          </span>
        );
    }
  }, [sync?.isPaired, sync?.status, t]);

  return (
    <div className="space-y-4 rounded-2xl border border-border/80 bg-surface p-5 shadow-xs transition-colors">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-fg">
            <Users size={15} className="text-primary" />
            <span>{t("settings.sync.p2pTitle")}</span>
          </h4>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-fg">
            {sync?.isPaired
              ? t("sync.p2pCardDesc")
              : t("sync.p2pCardDescUnpaired")}
          </p>
        </div>
        <div className="shrink-0">{statusBadge}</div>
      </div>

      {/* Error / Reconnect Banner */}
      {sync?.error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
          <AlertCircle size={16} className="shrink-0 mt-0.5 text-amber-500" />
          <div className="space-y-1">
            <p className="font-medium leading-relaxed">{sync.error}</p>
            {sync.status === "connecting" && (
              <p className="text-[10px] text-amber-600/80 dark:text-amber-400/80">
                Automatic reconnect in progress...
              </p>
            )}
          </div>
        </div>
      )}

      {/* When Paired */}
      {sync?.isPaired ? (
        <div className="space-y-4 pt-1">
          {/* Connection status banner */}
          <div className="flex items-center justify-between rounded-xl border border-border/70 bg-bg/50 p-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Users size={16} />
              </div>
              <div>
                <p className="text-xs font-semibold text-fg">
                  {sync.connectedPeerName || (sync.status === "connected" ? t("sync.pairedPeerDefaultName") : t("sync.syncing"))}
                </p>
                <p className="text-[10px] text-muted-fg">
                  {sync.status === "connected"
                    ? t("sync.peerConnectedUnified")
                    : t("sync.peerConnectingUnified")}
                  {sync.lastSyncAt ? ` • ${t("sync.lastSyncLabel", { time: new Date(sync.lastSyncAt).toLocaleTimeString() })}` : ""}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="primary"
                onClick={() => void sync.syncNow()}
                disabled={sync.status === "syncing"}
                className="gap-1.5 text-xs py-1.5 px-3"
              >
                <RefreshCw size={12} className={sync.status === "syncing" ? "animate-spin" : ""} />
                <span>{t("sync.liveNow")}</span>
              </Button>
            </div>
          </div>

          {/* Active Pairing Code & QR Card */}
          <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl border border-border/70 bg-bg/30 p-3.5">
            {qrSvg && (
              <div className="shrink-0 rounded-xl bg-white p-2.5 shadow-xs border border-border/40">
                <div
                  className="h-28 w-28 [&_svg]:h-full [&_svg]:w-full"
                  dangerouslySetInnerHTML={{ __html: qrSvg }}
                />
              </div>
            )}
            <div className="flex-1 space-y-2 text-center sm:text-start">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-fg">
                Active Pairing Code
              </span>
              <div className="flex items-center justify-center sm:justify-start gap-2">
                <code className="rounded-lg border border-border bg-surface px-3 py-1.5 font-mono text-sm font-bold tracking-wider text-fg select-all">
                  {formatDisplayCode(sync.code!)}
                </code>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={copyCode}
                  className="h-8 w-8 p-0 shrink-0"
                  title="Copy Pairing Code"
                >
                  {copied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                </Button>
              </div>
              <p className="text-[10px] text-muted-fg">
                Scan the QR code with your mobile camera or copy the code to link an additional device.
              </p>
            </div>
          </div>

          {/* Action Footer */}
          <div className="flex items-center justify-between border-t border-border/60 pt-3">
            <Button
              size="sm"
              variant="secondary"
              onClick={handleUnpair}
              className="gap-1.5 text-danger hover:bg-danger/10 hover:border-danger/20 text-xs"
            >
              <Trash2 size={13} />
              <span>{t("sync.liveUnpair")}</span>
            </Button>

            <span className="flex items-center gap-1 text-[10px] text-muted-fg">
              <Shield size={11} className="text-emerald-500" />
              <span>End-to-End Encrypted (AES-CTR / SHA-256 MAC)</span>
            </span>
          </div>
        </div>
      ) : (
        /* When Not Paired */
        <div className="space-y-4 pt-1">
          {/* Mode Tabs */}
          <div className="flex rounded-xl bg-bg/80 p-1 border border-border/80">
            <button
              type="button"
              onClick={() => {
                setTab("host");
                setErrorMsg(null);
              }}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all text-center flex items-center justify-center gap-1.5 ${
                tab === "host"
                  ? "bg-surface text-primary font-bold shadow-xs border border-border/80"
                  : "text-muted-fg hover:text-fg"
              }`}
            >
              <QrCode size={13} />
              <span>{t("sync.pairModeHost")}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("guest");
                setErrorMsg(null);
              }}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all text-center flex items-center justify-center gap-1.5 ${
                tab === "guest"
                  ? "bg-surface text-primary font-bold shadow-xs border border-border/80"
                  : "text-muted-fg hover:text-fg"
              }`}
            >
              <Link2 size={13} />
              <span>{t("sync.pairModeGuest")}</span>
            </button>
          </div>

          {tab === "host" ? (
            /* Host View */
            <div className="space-y-3.5">
              <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl border border-border/70 bg-bg/40 p-4">
                {/* Light card wrapper for QR code to ensure ultra-high contrast on all themes */}
                {qrSvg && (
                  <div className="shrink-0 rounded-2xl bg-white p-3 shadow-sm border border-border/40">
                    <div
                      className="h-32 w-32 [&_svg]:h-full [&_svg]:w-full"
                      dangerouslySetInnerHTML={{ __html: qrSvg }}
                    />
                  </div>
                )}
                <div className="flex-1 space-y-2 text-center sm:text-start">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-fg">
                    Your Pairing Code
                  </span>
                  <div className="flex items-center justify-center sm:justify-start gap-2">
                    <code className="rounded-xl border border-border bg-surface px-3 py-2 font-mono text-base font-bold tracking-widest text-primary select-all">
                      {generatedCode?.formatted || "RUV-....-....-...."}
                    </code>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={copyCode}
                      className="h-9 w-9 p-0 shrink-0"
                      title="Copy Code"
                    >
                      {copied ? <Check size={15} className="text-emerald-500" /> : <Copy size={15} />}
                    </Button>
                  </div>
                  <p className="text-[11px] text-muted-fg leading-relaxed">
                    {t("sync.qrCardHint")}
                  </p>
                </div>
              </div>

              <Button
                size="sm"
                variant="primary"
                onClick={handleStartHost}
                className="w-full py-2.5 text-xs font-bold gap-2"
              >
                <Link2 size={14} />
                <span>Start Direct Sync Link</span>
              </Button>
            </div>
          ) : (
            /* Guest View */
            <div className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-fg mb-1.5">
                  Enter 12-Character Pairing Code
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={inputCode}
                    onChange={(e) => {
                      setInputCode(e.target.value.toUpperCase());
                      setErrorMsg(null);
                    }}
                    placeholder="e.g. RUV-9F5Y-KKBQ-QA8P"
                    className="min-w-0 flex-1 rounded-xl border border-border bg-bg/50 px-3.5 py-2.5 font-mono text-xs font-bold tracking-wider text-fg placeholder:text-muted-fg/40 focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={handleConnectGuest}
                    className="shrink-0 px-4 gap-1.5 text-xs font-bold"
                  >
                    <Check size={14} />
                    <span>Connect</span>
                  </Button>
                </div>
                {errorMsg && <p className="mt-1.5 text-[11px] text-danger">{errorMsg}</p>}
              </div>

              {/* Camera Scanner */}
              <div className="space-y-2">
                {showScanner ? (
                  <CameraQrScanner
                    onScanSuccess={handleScanSuccess}
                    onClose={() => setShowScanner(false)}
                  />
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleCameraScanClick}
                    className="w-full gap-2 text-xs py-2 text-muted-fg hover:text-fg"
                  >
                    <Camera size={14} />
                    <span>Scan QR Code with Camera</span>
                  </Button>
                )}

                {cameraWarning && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-700 dark:text-amber-300">
                    <AlertCircle size={15} className="shrink-0 mt-0.5" />
                    <p className="leading-relaxed">{cameraWarning}</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Expandable Broker Settings (Always accessible) */}
      <div className="border-t border-border/60 pt-3">
        <button
          type="button"
          onClick={() => {
            setShowBrokerConfig(!showBrokerConfig);
            setBrokerNote(null);
          }}
          className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-fg hover:text-fg transition-colors"
        >
          <Globe size={13} />
          <span>Signalling server: {describeBroker(broker)}</span>
        </button>

        {showBrokerConfig && (
          <div className="mt-2.5 space-y-2.5 rounded-xl border border-border/70 bg-bg/40 p-3">
            <p className="text-[10px] text-muted-fg leading-relaxed">
              The public broker limits how many devices can pair from one address and responds with HTTP 429 when a network asks too often. Point both devices at a private broker if rate-limited.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={brokerInput}
                onChange={(e) => {
                  setBrokerInput(e.target.value);
                  setBrokerNote(null);
                }}
                placeholder="https://0.peerjs.com"
                spellCheck={false}
                autoComplete="off"
                className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-fg placeholder:text-muted-fg/40 focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <Button
                size="sm"
                variant="secondary"
                onClick={handleSaveBroker}
                className="shrink-0 text-xs px-3 font-semibold"
              >
                Save
              </Button>
            </div>
            {brokerIsBlocked && (
              <p className="text-[10px] text-danger leading-relaxed">
                This page is loaded over HTTPS, so the browser blocks insecure HTTP brokers. Use HTTPS or open the app over HTTP.
              </p>
            )}
            {brokerNote && (
              <p className="text-[10px] text-primary font-medium">{brokerNote}</p>
            )}
            <button
              type="button"
              onClick={handleResetBroker}
              className="text-[10px] text-muted-fg hover:text-primary transition-colors underline underline-offset-2 block"
            >
              Use the public server (0.peerjs.com)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
