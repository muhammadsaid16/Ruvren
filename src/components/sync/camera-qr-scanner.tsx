"use client";

// ─── Camera QR Scanner for Device Sync ──────────────────────────
//
// 1. Prompts for camera permission explicitly via navigator.mediaDevices.getUserMedia
// 2. Streams video into a hidden canvas
// 3. Continuously scans frames using pure jsQR
// 4. Decodes the Ruvren pairing code or QR link
// 5. Handles camera permission errors (denied, not found, insecure context)
// 6. Guarantees tracks are released immediately on close or unmount

import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Camera, X, AlertCircle, RefreshCw, FlipHorizontal } from "lucide-react";
import { Button } from "@/components/ui";
import { isCameraContextSecure } from "@/lib/sync/qr";
import { normalizePairingCode, isValidPairingCode } from "@/lib/sync/crockford";

interface CameraQrScannerProps {
  onScanSuccess: (code: string) => void;
  onClose: () => void;
}

export function CameraQrScanner({ onScanSuccess, onClose }: CameraQrScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const onScanSuccessRef = useRef(onScanSuccess);

  useEffect(() => {
    onScanSuccessRef.current = onScanSuccess;
  }, [onScanSuccess]);

  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [retryTick, setRetryTick] = useState(0);
  const [permissionState, setPermissionState] = useState<"prompting" | "granted" | "denied" | "unsupported" | "insecure">("prompting");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const requestScan = useCallback(() => {
    const scan = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState !== video.HAVE_ENOUGH_DATA) {
        animFrameRef.current = requestAnimationFrame(scan);
        return;
      }

      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        animFrameRef.current = requestAnimationFrame(scan);
        return;
      }

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: "dontInvert",
      });

      if (code && code.data) {
        const raw = code.data.trim();
        let extracted = raw;

        // Extract pair code from URL if it's a link: https://.../?pair=XXXX
        try {
          if (raw.includes("?pair=") || raw.includes("&pair=")) {
            const url = new URL(raw.startsWith("http") ? raw : `http://${raw}`);
            const p = url.searchParams.get("pair");
            if (p) extracted = p;
          }
        } catch {
          // not a valid URL, treat as raw code
        }

        const norm = normalizePairingCode(extracted);
        if (isValidPairingCode(norm)) {
          stopStream();
          onScanSuccessRef.current(norm);
          return;
        }
      }

      animFrameRef.current = requestAnimationFrame(scan);
    };

    animFrameRef.current = requestAnimationFrame(scan);
  }, [stopStream]);

  useEffect(() => {
    let cancelled = false;

    const startCamera = async () => {
      stopStream();
      setErrorMessage(null);

      if (!isCameraContextSecure()) {
        setPermissionState("insecure");
        setErrorMessage("Camera access requires a secure connection (HTTPS or localhost).");
        return;
      }

      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setPermissionState("unsupported");
        setErrorMessage("Camera is not supported on this device/browser.");
        return;
      }

      setPermissionState("prompting");

      const attachStream = async (stream: MediaStream) => {
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        setPermissionState("granted");

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.setAttribute("playsinline", "true");
          await videoRef.current.play();
          if (!cancelled) requestScan();
        }
      };

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 640 },
            height: { ideal: 640 },
          },
        });
        await attachStream(stream);
      } catch (err: unknown) {
        if (cancelled) return;
        const error = err as Error;
        console.warn("Camera request error:", error);

        if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
          setPermissionState("denied");
          setErrorMessage("Camera permission was denied. Please allow camera access in browser site settings.");
        } else if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
          setPermissionState("unsupported");
          setErrorMessage("No camera found on this device.");
        } else {
          // If ideal facingMode failed (some devices don't have environment camera), try generic video: true
          try {
            const fallbackStream = await navigator.mediaDevices.getUserMedia({ video: true });
            await attachStream(fallbackStream);
          } catch {
            if (!cancelled) {
              setPermissionState("denied");
              setErrorMessage(error.message || "Failed to start camera.");
            }
          }
        }
      }
    };

    const raf = requestAnimationFrame(() => {
      void startCamera();
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      stopStream();
    };
  }, [facingMode, retryTick, requestScan, stopStream]);

  const toggleFacingMode = () => {
    setFacingMode((prev) => (prev === "environment" ? "user" : "environment"));
  };

  return (
    <div className="relative overflow-hidden rounded-2xl border border-border/80 bg-black text-white shadow-lg">
      {/* Header Bar */}
      <div className="absolute top-0 inset-x-0 z-20 flex items-center justify-between p-3 bg-gradient-to-b from-black/80 to-transparent">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <Camera size={14} className="text-primary" />
          <span>Scan Pairing QR Code</span>
        </div>
        <div className="flex items-center gap-1">
          {permissionState === "granted" && (
            <button
              type="button"
              onClick={toggleFacingMode}
              title="Flip camera"
              aria-label="Flip camera"
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/20 text-white hover:bg-white/30 transition-colors"
            >
              <FlipHorizontal size={14} />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            title="Close scanner"
            aria-label="Close scanner"
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/20 text-white hover:bg-white/30 transition-colors"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Video Viewport & Scanning Overlay */}
      <div className="relative flex aspect-square w-full max-h-[300px] items-center justify-center overflow-hidden bg-black">
        <video
          ref={videoRef}
          className="h-full w-full object-cover"
          playsInline
          muted
        />
        <canvas ref={canvasRef} className="hidden" />

        {permissionState === "prompting" && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-black/80 p-4 text-center">
            <RefreshCw size={24} className="animate-spin text-primary" />
            <p className="text-xs font-semibold text-white">Requesting camera access...</p>
            <p className="text-[11px] text-white/70 max-w-[240px]">
              Please tap &quot;Allow&quot; on your browser&apos;s camera permission prompt.
            </p>
          </div>
        )}

        {(permissionState === "denied" || permissionState === "unsupported" || permissionState === "insecure") && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-black/90 p-4 text-center">
            <AlertCircle size={26} className="text-amber-400" />
            <p className="text-xs font-bold text-white">Camera Unavailable</p>
            <p className="text-[11px] leading-relaxed text-white/80 max-w-[260px]">
              {errorMessage}
            </p>
            <div className="mt-2 flex gap-2">
              <Button
                size="sm"
                variant="primary"
                onClick={() => setRetryTick((n) => n + 1)}
                className="text-xs py-1.5 px-3"
              >
                Try Again
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={onClose}
                className="text-xs py-1.5 px-3 text-white border-white/20 hover:bg-white/10"
              >
                Type Code Manually
              </Button>
            </div>
          </div>
        )}

        {permissionState === "granted" && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            {/* Reticle / Targeting Frame */}
            <div className="relative h-48 w-48 rounded-xl border-2 border-primary/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.5)]">
              <div className="absolute top-0 inset-x-0 h-0.5 bg-primary animate-pulse" />
            </div>
          </div>
        )}
      </div>

      {/* Footer Info */}
      <div className="p-2.5 text-center bg-black/70 border-t border-white/10">
        <p className="text-[11px] text-white/75">
          Align the QR code within the frame to link automatically
        </p>
      </div>
    </div>
  );
}
