"use client";

import { useEffect, useState, useRef, useCallback, startTransition } from "react";
import { Play, Pause, Mic, MicOff } from "lucide-react";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { isCloze, speechCloze } from "@/lib/card-kinds";
import { ClozeCardText } from "@/components/cloze-card-text";

interface SpeechRecognitionResultItem {
  transcript: string;
}
interface SpeechRecognitionResultList {
  [index: number]: { [index: number]: SpeechRecognitionResultItem };
  length: number;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}
interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

export interface AudioStudyPlayerProps {
  card: {
    front: string;
    back: string;
  } | null;
  isFlipped: boolean;
  onFlipTo: (flipped: boolean) => void;
  onRate: (quality: number) => void;
  onCloseHandsFree: () => void;
}

export function AudioStudyPlayer({ card, isFlipped, onFlipTo, onRate, onCloseHandsFree }: AudioStudyPlayerProps) {
  const t = useT();
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMicActive, setIsMicActive] = useState(false);
  const [currentStep, setCurrentStep] = useState<"reading_front" | "thinking" | "reading_back" | "listening">("reading_front");
  const [recognizedSpeech, setRecognizedSpeech] = useState<string>("");
  const [speechRate, setSpeechRate] = useState<number>(1.0);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const [speechRecognitionSupported] = useState(() => {
    if (typeof window === "undefined") return false;
    const w = window as unknown as { SpeechRecognition?: SpeechRecognitionConstructor; webkitSpeechRecognition?: SpeechRecognitionConstructor };
    return !!(w.SpeechRecognition || w.webkitSpeechRecognition);
  });

  // Speak helper
  const speakText = useCallback(
    (text: string, onEnd?: () => void) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        onEnd?.();
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = speechRate;

        utterance.onend = () => {
          onEnd?.();
        };
        utterance.onerror = () => {
          onEnd?.();
        };

        window.speechSynthesis.speak(utterance);
      } catch {
        onEnd?.();
      }
    },
    [speechRate]
  );

  // Recognition setup
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const w = window as unknown as { SpeechRecognition?: SpeechRecognitionConstructor; webkitSpeechRecognition?: SpeechRecognitionConstructor };
      const SpeechRecognition = w.SpeechRecognition || w.webkitSpeechRecognition;

      if (SpeechRecognition) {
        const rec = new SpeechRecognition();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = "en-US";

        rec.onresult = (event: SpeechRecognitionEventLike) => {
          let transcript = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            transcript += event.results[i][0].transcript;
          }
          transcript = transcript.trim().toLowerCase();
          setRecognizedSpeech(transcript);

          if (transcript.includes("again") || transcript.includes("wrong")) {
            onRate(1);
            setRecognizedSpeech("Rated: AGAIN");
          } else if (transcript.includes("hard")) {
            onRate(2);
            setRecognizedSpeech("Rated: HARD");
          } else if (transcript.includes("good") || transcript.includes("got it")) {
            onRate(3);
            setRecognizedSpeech("Rated: GOOD");
          } else if (transcript.includes("easy") || transcript.includes("perfect")) {
            onRate(4);
            setRecognizedSpeech("Rated: EASY");
          }
        };

        rec.onerror = () => {
          setIsMicActive(false);
          setRecognizedSpeech("Mic unavailable - use buttons below");
        };

        recognitionRef.current = rec;
      } else {
        recognitionRef.current = null;
      }
    } catch {
      recognitionRef.current = null;
    }
  }, [onRate]);

  // Voice toggle
  const toggleMic = () => {
    if (!speechRecognitionSupported || !recognitionRef.current) {
      setRecognizedSpeech("Voice input not supported on this browser. Use TTS + rating buttons.");
      return;
    }
    if (isMicActive) {
      try { recognitionRef.current.stop(); } catch {}
      setIsMicActive(false);
    } else {
      try {
        recognitionRef.current.start();
        setIsMicActive(true);
      } catch {
        setIsMicActive(false);
        setRecognizedSpeech("Mic permission denied or busy");
      }
    }
  };

  // Unmount cleanup — cancel any speech synthesis and stop mic
  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try { window.speechSynthesis.cancel(); } catch {}
      }
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch {}
      }
    };
  }, []);

  // Card / Flip change cleanup — stop previous speech immediately to avoid queue piling
  useEffect(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
  }, [card?.front, card?.back, isFlipped]);

  // Keyboard shortcut listeners (1, 2, 3, 4, Space)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA"
      ) {
        return;
      }
      if (e.key === "1") {
        e.preventDefault();
        onRate(1);
      } else if (e.key === "2") {
        e.preventDefault();
        onRate(2);
      } else if (e.key === "3") {
        e.preventDefault();
        onRate(3);
      } else if (e.key === "4") {
        e.preventDefault();
        onRate(4);
      } else if (e.code === "Space") {
        e.preventDefault();
        if (!isFlipped) {
          onFlipTo(true);
        } else {
          setIsPlaying((p) => !p);
        }
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isFlipped, onFlipTo, onRate]);

  // Automated study flow effect
  useEffect(() => {
    if (!card || !isPlaying) return;

    let timer: NodeJS.Timeout | null = null;
    if (!isFlipped) {
      startTransition(() => {
        setCurrentStep("reading_front");
      });
      const textToSpeak = isCloze(card.front) ? speechCloze(card.front) : card.front;
      speakText(textToSpeak, () => {
        setCurrentStep("thinking");
        timer = setTimeout(() => {
          onFlipTo(true);
        }, 2500);
      });
    } else {
      startTransition(() => {
        setCurrentStep("reading_back");
      });
      speakText(card.back, () => {
        setCurrentStep("listening");
      });
    }

    return () => {
      if (timer) clearTimeout(timer);
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try { window.speechSynthesis.cancel(); } catch {}
      }
    };
  }, [card, isFlipped, isPlaying, speakText, onFlipTo]);

  const handleExit = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch {}
    }
    onCloseHandsFree();
  };

  if (!card) return null;

  const stepLabel =
    currentStep === "reading_front"
      ? t("audio.stepReadingFront") || "Reading Question"
      : currentStep === "thinking"
      ? t("audio.stepThinking") || "Thinking Time"
      : currentStep === "reading_back"
      ? t("audio.stepReadingBack") || "Reading Answer"
      : t("audio.stepListening") || "Listening for Rating";

  return (
    <div className="relative overflow-hidden rounded-3xl border border-primary/30 bg-bg-raised/90 p-8 shadow-2xl backdrop-blur">
      {/* Top Bar */}
      <div className="flex items-center justify-between border-b border-border pb-4">
        <div className="flex items-center gap-2">
          <span className="relative flex h-3 w-3">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-primary" />
          </span>
          <span className="text-xs font-bold uppercase tracking-widest text-primary">
            {t("audio.handsFreeMode") || "Hands-Free Audio Study Mode"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={speechRate}
            onChange={(e) => setSpeechRate(parseFloat(e.target.value))}
            className="rounded-full border border-border bg-bg px-3 py-1 text-xs font-bold text-fg focus:outline-none"
          >
            <option value={0.8}>{t("audio.speed", { speed: "0.8" }) || "0.8x Speed"}</option>
            <option value={1.0}>{t("audio.speed", { speed: "1.0" }) || "1.0x Speed"}</option>
            <option value={1.25}>{t("audio.speed", { speed: "1.25" }) || "1.25x Speed"}</option>
            <option value={1.5}>{t("audio.speed", { speed: "1.5" }) || "1.5x Speed"}</option>
          </select>

          <Button variant="secondary" size="sm" onClick={handleExit}>
            {t("audio.exitHandsFree") || "Exit Hands-Free"}
          </Button>
        </div>
      </div>

      {/* Waveform animation display */}
      <div className="my-8 flex items-center justify-center gap-1.5 h-16">
        {[40, 75, 55, 90, 60, 100, 45, 80, 50, 85, 65, 95, 35].map((h, i) => (
          <div
            key={i}
            className="w-1.5 rounded-full bg-gradient-to-t from-primary/40 to-primary transition-all duration-300"
            style={{
              height: isPlaying ? `${h}%` : "15%",
              animationDelay: `${i * 0.1}s`,
            }}
          />
        ))}
      </div>

      {/* Main card display */}
      <div className="text-center">
        <span className="inline-block rounded-full bg-primary/10 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-primary mb-3">
          {isFlipped ? (t("audio.backAnswer") || "Back (Answer)") : (t("audio.frontQuestion") || "Front (Question)")}
        </span>

        <div className="text-2xl font-bold tracking-tight text-fg lg:text-3xl max-w-xl mx-auto">
          <ClozeCardText card={card} isFlipped={isFlipped} showAnswerPill={true} showBackNote={true} />
        </div>

        {/* Step indicator */}
        <p className="mt-4 text-xs font-semibold uppercase tracking-widest text-muted-fg">
          {t("audio.status", { status: stepLabel }) || `Status: ${stepLabel}`}
        </p>

        {recognizedSpeech && (
          <p className="mt-2 text-xs font-mono text-primary animate-pulse">
            {t("audio.voiceDetected", { text: recognizedSpeech }) || `Voice Detected: "${recognizedSpeech}"`}
          </p>
        )}
      </div>

      {/* Controls & Voice commands bar */}
      <div className="mt-8 pt-6 border-t border-border flex flex-wrap items-center justify-between gap-4">
        {/* Play/Pause & Mic buttons */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsPlaying(!isPlaying)}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-on-primary shadow-lg transition-transform hover:scale-105"
            aria-label={isPlaying ? (t("audio.pausePlayback") || "Pause audio playback") : (t("audio.playPlayback") || "Play audio playback")}
          >
            {isPlaying ? <Pause size={20} /> : <Play size={20} className="ms-0.5" />}
          </button>

          <button
            onClick={toggleMic}
            disabled={!speechRecognitionSupported}
            title={!speechRecognitionSupported ? (t("audio.voiceRatingUnavailable") || "Voice rating unavailable on this browser") : isMicActive ? (t("audio.micOff") || "Turn microphone off") : (t("audio.micOn") || "Turn microphone on")}
            className={`flex h-12 w-12 items-center justify-center rounded-full border transition-transform hover:scale-105 ${
              !speechRecognitionSupported
                ? "border-border bg-bg/50 text-muted-fg/40 cursor-not-allowed"
                : isMicActive
                ? "border-red-500 bg-red-500/20 text-red-500 animate-pulse"
                : "border-border bg-bg text-muted-fg"
            }`}
          >
            {isMicActive ? <Mic size={20} /> : <MicOff size={20} />}
          </button>
        </div>

        {/* Voice Command Hints / Chromium Fallback Status */}
        {speechRecognitionSupported ? (
          <div className="hidden sm:flex items-center gap-2 text-[10px] font-mono text-muted-fg">
            <span>{t("audio.sayHint") || "Say:"}</span>
            <span className="rounded bg-bg px-2 py-0.5 border border-border">&quot;Again&quot;</span>
            <span className="rounded bg-bg px-2 py-0.5 border border-border">&quot;Hard&quot;</span>
            <span className="rounded bg-bg px-2 py-0.5 border border-border">&quot;Good&quot;</span>
            <span className="rounded bg-bg px-2 py-0.5 border border-border">&quot;Easy&quot;</span>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-full border border-border bg-bg/80 px-3 py-1.5 text-[11px] font-medium text-muted-fg">
            <span className="h-2 w-2 rounded-full bg-amber-500 shrink-0" />
            <span>{t("audio.readoutActive") || "Audio Readout Active • Voice ratings available on Chromium"}</span>
          </div>
        )}

        {/* Rating Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => onRate(1)} className="text-red-400 min-h-[36px]">
            {t("audio.again") || "Again (1)"}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onRate(2)} className="text-amber-400 min-h-[36px]">
            {t("audio.hard") || "Hard (2)"}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onRate(3)} className="text-emerald-400 min-h-[36px]">
            {t("audio.good") || "Good (3)"}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onRate(4)} className="text-blue-400 min-h-[36px]">
            {t("audio.easy") || "Easy (4)"}
          </Button>
        </div>
      </div>

      <p className="mt-3 text-center text-[10px] text-muted-fg/70 uppercase tracking-widest font-mono">
        {t("audio.keyboardHints") || "Keyboard: Space (Flip / Pause) • 1-4 (Rate Card)"}
      </p>
    </div>
  );
}
