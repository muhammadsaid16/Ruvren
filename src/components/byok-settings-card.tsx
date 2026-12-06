"use client";

import { useState, useSyncExternalStore } from "react";
import {
  BYOK_PROVIDERS,
  type BYOKProvider,
  getBYOKConfig,
  setBYOKConfig,
  clearBYOKConfig,
  testBYOKKey,
  getProviderMeta,
} from "@/lib/byok";
import { Button } from "@/components/ui";
import { showToast } from "@/components/toast";
import { useAppStore } from "@/lib/store";
import {
  Sparkles,
  Key,
  ExternalLink,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  ShieldCheck,
  Check,
} from "lucide-react";
import { cn } from "@/lib/utils";

const emptySubscribe = () => () => {};

export function BYOKSettingsCard({ className }: { className?: string }) {
  const lang = useAppStore((s) => s.lang);
  const isAr = lang === "ar";
  const hydrated = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const stored = hydrated ? getBYOKConfig() : null;

  const [providerDraft, setProvider] = useState<BYOKProvider | null>(null);
  const [apiKeyDraft, setApiKey] = useState<string | null>(null);
  const [modelDraft, setModel] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [savedDraft, setIsSaved] = useState<boolean | null>(null);

  const provider = providerDraft ?? stored?.provider ?? "gemini";
  const apiKey = apiKeyDraft ?? stored?.apiKey ?? "";
  const model = modelDraft ?? stored?.model ?? "";
  const isSaved = savedDraft ?? Boolean(stored);

  // Testing status
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message?: string;
    elapsedMs?: number;
  } | null>(null);

  const meta = getProviderMeta(provider);
  const isOllama = provider === "ollama";
  const effectiveModel = (model || meta.defaultModel).trim();
  const canSubmit = isOllama ? Boolean(effectiveModel) : Boolean(apiKey.trim());

  const handleProviderChange = (newP: BYOKProvider) => {
    setProvider(newP);
    const newMeta = getProviderMeta(newP);
    setModel(newMeta.defaultModel);
    if (newP === "ollama") {
      setApiKey("");
    }
    setTestResult(null);
  };

  const handleSave = () => {
    if (!isOllama && !apiKey.trim()) {
      showToast(isAr ? "يرجى إدخال مفتاح API أولاً" : "Please enter an API key", "danger");
      return;
    }
    if (isOllama && !effectiveModel) {
      showToast(isAr ? "يرجى إدخال اسم طراز Ollama أولاً" : "Please enter an Ollama model name", "danger");
      return;
    }
    setBYOKConfig({
      provider,
      apiKey: isOllama ? "" : apiKey.trim(),
      model: effectiveModel,
    });
    setIsSaved(true);
    showToast(
      isOllama
        ? (isAr
            ? "تم تفعيل Ollama بنجاح! يمكنك الآن استخدام ميزات الذكاء الاصطناعي."
            : "Ollama activated! You can now use AI features.")
        : (isAr
            ? "تم حفظ مفتاح API بنجاح! يمكنك الآن استخدام ميزات الذكاء الاصطناعي."
            : "API key saved successfully! You can now use AI features."),
      "success"
    );
  };

  const handleClear = () => {
    clearBYOKConfig();
    setApiKey("");
    setModel(null);
    setProvider(null);
    setIsSaved(false);
    setTestResult(null);
    showToast(isAr ? "تمت إزالة الإعدادات المحفوظة" : "Saved AI configuration removed", "info");
  };

  const handleTest = async () => {
    if (!isOllama && !apiKey.trim()) {
      showToast(isAr ? "يرجى إدخال مفتاح لاختباره" : "Enter a key to test", "danger");
      return;
    }
    setIsTesting(true);
    setTestResult(null);

    const res = await testBYOKKey(provider, isOllama ? "" : apiKey, effectiveModel);
    setIsTesting(false);
    setTestResult(res);

    if (res.ok) {
      showToast(
        isOllama
          ? (isAr ? `تم الاتصال بـ Ollama بنجاح! (${res.elapsedMs}ms)` : `Ollama connected! (${res.elapsedMs}ms)`)
          : (isAr ? `المفتاح يعمل بنجاح! (${res.elapsedMs}ms)` : `Key validated successfully! (${res.elapsedMs}ms)`),
        "success"
      );
    } else {
      showToast(
        isAr ? `فشل التحقق: ${res.message}` : `Connection test failed: ${res.message}`,
        "danger"
      );
    }
  };

  return (
    <div className={cn("rounded-2xl border border-border bg-surface p-6 shadow-sm space-y-6", className)}>
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Key size={18} />
            </div>
            <h2 className="text-lg font-bold tracking-tight text-fg">
              {isAr ? "مفتاح الذكاء الاصطناعي الخاص بك (BYOK)" : "Bring Your Own Key (BYOK)"}
            </h2>
          </div>
          <p className="mt-1 text-xs text-muted-fg leading-relaxed">
            {isAr
              ? "استخدم مفتاح API الخاص بك أو شغّل Ollama محلياً للوصول لميزات توليد البطاقات والاختبارات وشرح الدروس."
              : "Connect your personal AI API key or local Ollama server for card generation, practice quizzes, and lesson explanations."}
          </p>
        </div>

        {isSaved && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-3 py-1 text-xs font-semibold text-success">
            <Check size={13} strokeWidth={3} />
            <span>{isAr ? "مفعل ومحفوظ" : "Active & Saved"}</span>
          </span>
        )}
      </div>

      {/* Featured Google Free Tier Announcement Banner */}
      <div className="relative overflow-hidden rounded-xl border border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent p-4">
        <div className="flex items-start gap-3">
          <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
          <div className="space-y-1">
            <p className="text-xs font-bold text-amber-500 uppercase tracking-wider">
              {isAr ? "⭐ الموصى به: مجاني تماماً 1,000 طلب يومياً" : "⭐ Recommended: 1,000 Free Requests / Day"}
            </p>
            <p className="text-xs text-fg leading-relaxed">
              {isAr
                ? "يمنحك Google AI Studio ما يصل إلى 1,000 طلب يومياً مجاناً تماماً عبر Gemini Flash دون الحاجة لإدخال بطاقة بنكية!"
                : "Google AI Studio grants up to 1,000 free requests per day on Gemini Flash with zero cost and no credit card required!"}
            </p>
            <div className="pt-2">
              <a
                href="https://aistudio.google.com/app/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-black transition-opacity hover:opacity-90"
              >
                <span>{isAr ? "الحصول على مفتاح مجاني من Google" : "Get Free Google Key"}</span>
                <ExternalLink size={13} />
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Provider Selection */}
      <div className="space-y-2">
        <label className="text-xs font-bold text-fg">
          {isAr ? "اختر مزود الذكاء الاصطناعي:" : "Select AI Provider:"}
        </label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {BYOK_PROVIDERS.map((p) => {
            const isSelected = p.id === provider;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handleProviderChange(p.id)}
                className={cn(
                  "relative flex flex-col items-start justify-between rounded-xl border p-3 text-start transition-all",
                  isSelected
                    ? "border-primary bg-primary/10 ring-1 ring-primary"
                    : "border-border bg-surface/50 hover:border-primary/50"
                )}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="text-xs font-bold text-fg">{p.name.split(" ")[0]}</span>
                  {p.recommended && (
                    <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold text-amber-500">
                      Free ⭐
                    </span>
                  )}
                </div>
                <span className="mt-1 text-[11px] text-muted-fg line-clamp-1">
                  {p.id === "gemini"
                    ? (isAr ? "1000 طلب مجاناً" : "1000 req/day")
                    : p.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Provider Details & Help Note */}
      <div className="rounded-xl border border-border bg-surface/40 p-3 text-xs space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-fg">{meta.name}</span>
          <a
            href={meta.keyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
          >
            <span>
              {isOllama
                ? (isAr ? "تحميل Ollama" : "Download Ollama")
                : (isAr ? "رابط إنشاء المفتاح" : "Get API Key")}
            </span>
            <ExternalLink size={12} />
          </a>
        </div>
        <p className="text-[11px] text-muted-fg leading-relaxed">
          {meta.freeTierNote[lang === "ar" ? "ar" : "en"]}
        </p>
      </div>

      {/* API Key Input OR Server Endpoint Notice for Ollama */}
      {isOllama ? (
        <div className="rounded-xl border border-border bg-background/60 p-3.5 text-xs space-y-1.5">
          <p className="font-semibold text-fg">
            {isAr ? "اتصال خادم Ollama المحلي" : "Local Ollama Server Connection"}
          </p>
          <p className="text-[11px] text-muted-fg leading-relaxed">
            {isAr
              ? "لا يحتاج Ollama إلى مفتاح API. يتصل سيرفر Ruvren افتراضياً بـ http://127.0.0.1:11434، ويمكن لمالك السيرفر تخصيص العنوان عبر متغير OLLAMA_BASE_URL وتفعيله في الإنتاج عبر OLLAMA_ENABLED=true."
              : "Ollama does not require an API key. The Ruvren server connects to http://127.0.0.1:11434 by default; the server owner can customize OLLAMA_BASE_URL and enable it in production via OLLAMA_ENABLED=true."}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <label className="text-xs font-bold text-fg flex items-center justify-between">
            <span>{isAr ? "مفتاح API الخاص بك:" : "Your API Key:"}</span>
            <span className="text-[11px] text-muted-fg font-normal">
              {meta.keyHelp[lang === "ar" ? "ar" : "en"]}
            </span>
          </label>
          <div className="relative flex items-center">
            <input
              type={showKey ? "text" : "password"}
              value={apiKey}
              onChange={(e) => {
                setApiKey(e.target.value);
                setTestResult(null);
              }}
              placeholder={meta.keyPlaceholder}
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 pe-10 text-xs font-mono text-fg placeholder:text-muted-fg/50 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <button
              type="button"
              onClick={() => setShowKey(!showKey)}
              className="absolute end-3 text-muted-fg hover:text-fg"
              aria-label={showKey ? "Hide key" : "Show key"}
            >
              {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>
      )}

      {/* Model Selection */}
      <div className="space-y-2">
        <label className="text-xs font-bold text-fg">
          {isAr ? "الطراز (Model):" : "Model:"}
        </label>
        {isOllama ? (
          <div className="space-y-2">
            <input
              type="text"
              value={model}
              onChange={(e) => {
                setModel(e.target.value);
                setTestResult(null);
              }}
              placeholder={meta.defaultModel}
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-mono text-fg placeholder:text-muted-fg/50 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              {["llama3.2", "qwen2.5", "mistral", "gemma3", "llama3.2-vision"].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setModel(preset);
                    setTestResult(null);
                  }}
                  className={cn(
                    "rounded-lg border px-2 py-0.5 text-[11px] font-mono transition-colors",
                    effectiveModel === preset
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-surface/60 text-muted-fg hover:text-fg"
                  )}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <select
            value={meta.models.some((m) => m.id === model) ? model : meta.defaultModel}
            onChange={(e) => {
              setModel(e.target.value);
              setTestResult(null);
            }}
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-fg focus:border-primary focus:outline-none"
          >
            {meta.models.map((m) => {
              const desc = typeof m.desc === "object" ? m.desc[isAr ? "ar" : "en"] : m.desc;
              return (
                <option key={m.id} value={m.id}>
                  {m.label} {desc ? `— ${desc}` : ""}
                </option>
              );
            })}
          </select>
        )}
      </div>

      {/* Test Status Feedback */}
      {testResult && (
        <div
          className={cn(
            "flex items-center gap-2.5 rounded-xl border p-3 text-xs",
            testResult.ok
              ? "border-success/30 bg-success/10 text-success"
              : "border-danger/30 bg-danger/10 text-danger"
          )}
        >
          {testResult.ok ? (
            <CheckCircle2 size={16} className="shrink-0" />
          ) : (
            <AlertCircle size={16} className="shrink-0" />
          )}
          <span className="leading-tight">
            {testResult.ok
              ? isOllama
                ? (isAr
                    ? `خادم Ollama متصل والطراز جاهز! (زمن الاستجابة: ${testResult.elapsedMs}ms)`
                    : `Ollama connected and model is ready! (Latency: ${testResult.elapsedMs}ms)`)
                : (isAr
                    ? `المفتاح صالح وجاهز للاستخدام! (زمن الاستجابة: ${testResult.elapsedMs}ms)`
                    : `Key is valid and active! (Latency: ${testResult.elapsedMs}ms)`)
              : testResult.message}
          </span>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            onClick={handleTest}
            disabled={isTesting || !canSubmit}
            className="py-2 px-3.5 text-xs flex items-center gap-1.5"
          >
            {isTesting ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
            <span>
              {isOllama
                ? (isAr ? "اختبار الاتصال" : "Test Connection")
                : (isAr ? "اختبار المفتاح" : "Test Key")}
            </span>
          </Button>

          <Button
            variant="primary"
            onClick={handleSave}
            disabled={!canSubmit}
            className="py-2 px-4 text-xs font-bold"
          >
            <span>{isAr ? "حفظ واستخدام" : "Save & Activate"}</span>
          </Button>
        </div>

        {isSaved && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1.5 text-xs text-muted-fg hover:text-danger transition-colors py-1 px-2"
          >
            <Trash2 size={13} />
            <span>{isOllama ? (isAr ? "إلغاء التفعيل" : "Disconnect") : (isAr ? "حذف المفتاح" : "Remove Key")}</span>
          </button>
        )}
      </div>

      {/* Privacy Notice */}
      <div className="flex items-center gap-2 pt-1 text-[11px] text-muted-fg/80">
        <ShieldCheck size={14} className="shrink-0 text-primary" />
        <span>
          {isOllama
            ? (isAr
                ? "تشغيل محلي بالكامل: تُعالج بياناتك على خادم Ollama الخاص بك ولا تُرسل إلى أي مزوّد خارجي."
                : "Local inference: Prompts are processed by your configured Ollama server rather than third-party cloud APIs.")
            : (isAr
                ? "الخصوصية مضمونة: مفتاحك يُحفظ محلياً على جهازك فقط، ولا يتم تخزينه في أي قاعدة بيانات."
                : "Client-side security: Your API key is stored locally in your browser and never saved to any database.")}
        </span>
      </div>
    </div>
  );
}
