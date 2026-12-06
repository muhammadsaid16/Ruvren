import { STORAGE_KEYS, hasLocalStorage } from "@/lib/storage-keys";

export type BYOKProvider = "gemini" | "openai" | "groq" | "anthropic" | "openrouter" | "ollama";

export interface BYOKConfig {
  provider: BYOKProvider;
  apiKey: string;
  model?: string;
}

export interface ModelMeta {
  id: string;
  label: string;
  desc?: string | { ar: string; en: string };
}

export interface ProviderMeta {
  id: BYOKProvider;
  name: string;
  badge?: string;
  recommended?: boolean;
  freeTierNote: {
    ar: string;
    en: string;
  };
  description: {
    ar: string;
    en: string;
  };
  keyHelp: {
    ar: string;
    en: string;
  };
  keyUrl: string;
  keyPlaceholder: string;
  defaultModel: string;
  models: ModelMeta[];
}

export const BYOK_PROVIDERS: ProviderMeta[] = [
  {
    id: "ollama",
    name: "Ollama (Local)",
    badge: "Local · No API key",
    freeTierNote: {
      ar: "يشغّل النماذج على جهاز سيرفر Ruvren. لا يحتاج مفتاح API، ويتطلب تثبيت Ollama وتنزيل النموذج.",
      en: "Runs models on the Ruvren server machine. No API key required; install Ollama and download your model first.",
    },
    description: { ar: "نماذج محلية عبر Ollama", en: "Local models through Ollama" },
    keyHelp: { ar: "لا يحتاج مفتاحاً", en: "No key required" },
    keyUrl: "https://ollama.com/download",
    keyPlaceholder: "",
    defaultModel: "llama3.2",
    models: [],
  },
  {
    id: "gemini",
    name: "Google Gemini (Google AI Studio)",
    badge: "1000 Free Req/Day ⭐",
    recommended: true,
    freeTierNote: {
      ar: "⭐ يوفر Google AI Studio ما يصل إلى 1,000 طلب يومياً مجاناً تماماً وبدون إدخال أي بطاقة بنكية!",
      en: "⭐ Google AI Studio provides up to 1,000 free requests per day completely free without any credit card required!",
    },
    description: {
      ar: "الخيار الأفضل والموصى به للموقع. سريع جداً، ذكي، يدعم قراءة وتلخيص الصور، وحدوده المجانية ضخمة.",
      en: "The best and recommended choice. Fast, multimodal vision, high intelligence, and generous daily free tier.",
    },
    keyHelp: {
      ar: "سجل بحساب Google واضغط على 'Create API Key' لنسخ مفتاحك فوراً.",
      en: "Sign in with your Google account and click 'Create API Key' to copy your key instantly.",
    },
    keyUrl: "https://aistudio.google.com/app/apikey",
    keyPlaceholder: "AIzaSy...",
    defaultModel: "gemini-3.8-flash",
    models: [
      {
        id: "gemini-3.8-flash",
        label: "Gemini 3.8 Flash",
        desc: {
          ar: "أحدث طراز، فائق السرعة ومتعدد الوسائط (موصى به)",
          en: "Latest model, ultra-fast & multimodal (Recommended)",
        },
      },
    ],
  },
  {
    id: "groq",
    name: "Groq (Llama 3.3)",
    badge: "Ultra Fast ⚡",
    freeTierNote: {
      ar: "⚡ فائق السرعة ومجاني بنظام Rate Limit لحظي سريع عبر Groq Cloud.",
      en: "⚡ Lightning-fast inference with a generous free tier on Groq Cloud.",
    },
    description: {
      ar: "استجابة فورية فائقة السرعة مع طرازات Llama 3.3 مفتوحة المصدر.",
      en: "Ultra-fast response times powered by Llama 3.3 open-weights models.",
    },
    keyHelp: {
      ar: "سجل في Groq Console وأنشئ مفتاح API مجاناً.",
      en: "Sign in to Groq Console and generate a free API key.",
    },
    keyUrl: "https://console.groq.com/keys",
    keyPlaceholder: "gsk_...",
    defaultModel: "llama-3.3-70b-versatile",
    models: [
      {
        id: "llama-3.3-70b-versatile",
        label: "Llama 3.3 70B Versatile",
        desc: {
          ar: "أقوى طرازات Groq وأدقها",
          en: "Most capable & accurate Groq model",
        },
      },
      {
        id: "llama-3.1-8b-instant",
        label: "Llama 3.1 8B Instant",
        desc: {
          ar: "فائق الخفة والسرعة",
          en: "Ultra lightweight & lightning fast",
        },
      },
      {
        id: "mixtral-8x7b-32768",
        label: "Mixtral 8x7B",
        desc: {
          ar: "سياق عريض 32K",
          en: "Wide 32K context window",
        },
      },
    ],
  },
  {
    id: "openai",
    name: "OpenAI (ChatGPT)",
    badge: "Official OpenAI",
    freeTierNote: {
      ar: "يتطلب رصيداً مدفوعاً أو اشتراك مطور في منصة OpenAI Platform.",
      en: "Requires credit balance or developer account on OpenAI Platform.",
    },
    description: {
      ar: "طرازات GPT-4o و GPT-4o-mini الشهيرة بدقة عالية في صياغة الأسئلة وشرح المحتوى.",
      en: "Industry-standard GPT-4o & GPT-4o-mini models with high reasoning quality.",
    },
    keyHelp: {
      ar: "أنشئ مفتاحك السري من لوحة تحكم OpenAI API Keys.",
      en: "Generate your secret key from OpenAI API keys dashboard.",
    },
    keyUrl: "https://platform.openai.com/api-keys",
    keyPlaceholder: "sk-proj-...",
    defaultModel: "gpt-4o-mini",
    models: [
      {
        id: "gpt-4o-mini",
        label: "GPT-4o Mini",
        desc: {
          ar: "اقتصادي، فائق السرعة ومثالي للبطاقات والامتحانات",
          en: "Cost-efficient, ultra-fast & ideal for cards and quizzes",
        },
      },
      {
        id: "gpt-4o",
        label: "GPT-4o",
        desc: {
          ar: "الأعلى ذكاءً وقدرة على فهم الصور المعقدة",
          en: "Highest intelligence & complex visual reasoning",
        },
      },
    ],
  },
  {
    id: "openrouter",
    name: "OpenRouter (All Models)",
    badge: "Multi-Model Hub",
    freeTierNote: {
      ar: "يدعم طرازات مجانية ومدفوعة مجمعة من عدة شركات (DeepSeek, Meta, Google).",
      en: "Aggregates free and paid models across providers (DeepSeek, Meta, Google).",
    },
    description: {
      ar: "بوابة موحدة للوصول إلى مئات الطرازات ومقدمي الخدمات بمفتاح واحد.",
      en: "Single gateway to access hundreds of AI models with one unified API key.",
    },
    keyHelp: {
      ar: "أنشئ مفتاح API من حسابك على OpenRouter.",
      en: "Create an API key from your OpenRouter account settings.",
    },
    keyUrl: "https://openrouter.ai/keys",
    keyPlaceholder: "sk-or-v1-...",
    defaultModel: "meta-llama/llama-3.3-70b-instruct",
    models: [
      {
        id: "meta-llama/llama-3.3-70b-instruct",
        label: "Llama 3.3 70B Instruct",
        desc: {
          ar: "شائع ومتوازن",
          en: "Popular & balanced",
        },
      },
      {
        id: "deepseek/deepseek-chat",
        label: "DeepSeek V3",
        desc: {
          ar: "قوي واقتصادي جداً",
          en: "Powerful & highly cost-effective",
        },
      },
      {
        id: "google/gemini-2.0-flash-exp:free",
        label: "Gemini 2.0 Flash (Free)",
        desc: {
          ar: "طراز مجاني عبر OpenRouter",
          en: "Free tier model via OpenRouter",
        },
      },
    ],
  },
  {
    id: "anthropic",
    name: "Anthropic (Claude)",
    badge: "Claude 3.5",
    freeTierNote: {
      ar: "يتطلب رصيداً في منصة Anthropic Console.",
      en: "Requires credits on Anthropic Console platform.",
    },
    description: {
      ar: "طرازات Claude 3.5 Sonnet و Haiku المعروفة بأسلوبها التعليمي المتقن وتفصيلها الدقيق.",
      en: "Claude 3.5 Sonnet & Haiku renowned for elegant academic explanations.",
    },
    keyHelp: {
      ar: "احصل على المفتاح من إعدادات Anthropic Console.",
      en: "Obtain your API key from Anthropic Console settings.",
    },
    keyUrl: "https://console.anthropic.com/settings/keys",
    keyPlaceholder: "sk-ant-api03-...",
    defaultModel: "claude-3-5-haiku-20241022",
    models: [
      {
        id: "claude-3-5-haiku-20241022",
        label: "Claude 3.5 Haiku",
        desc: {
          ar: "سريع وخفيف وممتاز لتوليد البطاقات",
          en: "Fast, lightweight & great for flashcards",
        },
      },
      {
        id: "claude-3-5-sonnet-20241022",
        label: "Claude 3.5 Sonnet",
        desc: {
          ar: "أعلى دقة أكاديمية وتوليد للمحتوى",
          en: "Highest academic precision & content synthesis",
        },
      },
    ],
  },
];

export function getProviderMeta(providerId: BYOKProvider): ProviderMeta {
  return (
    BYOK_PROVIDERS.find((p) => p.id === providerId) ?? BYOK_PROVIDERS[0]
  );
}

export function getBYOKConfig(): BYOKConfig | null {
  if (!hasLocalStorage()) return null;
  try {
    const apiKey = localStorage.getItem(STORAGE_KEYS.byokApiKey)?.trim() || "";
    const provider = (localStorage.getItem(STORAGE_KEYS.byokProvider)?.trim() as BYOKProvider) || "gemini";
    if (!apiKey && provider !== "ollama") return null;
    let model = localStorage.getItem(STORAGE_KEYS.byokModel)?.trim() || undefined;

    // Auto-migrate legacy/deprecated models for Gemini (e.g. 1.5, 2.0, 2.5) to gemini-3.8-flash
    if (provider === "gemini") {
      if (!model || model.startsWith("gemini-1.") || model.startsWith("gemini-2.")) {
        model = "gemini-3.8-flash";
        try {
          localStorage.setItem(STORAGE_KEYS.byokModel, model);
        } catch {}
      }
    }

    return { provider, apiKey, model };
  } catch {
    return null;
  }
}

export function isBYOKConfigured(config: Pick<BYOKConfig, "provider" | "apiKey"> | null | undefined): boolean {
  if (!config) return false;
  return config.provider === "ollama" || Boolean(config.apiKey?.trim());
}

export function hasBYOKKey(): boolean {
  return isBYOKConfigured(getBYOKConfig());
}

export function setBYOKConfig(config: BYOKConfig): void {
  if (!hasLocalStorage()) return;
  try {
    const provider = config.provider || "gemini";
    const apiKey = provider === "ollama" ? "" : config.apiKey.trim();
    let model = config.model?.trim() || "";
    if (provider === "gemini" && (!model || model.startsWith("gemini-1.") || model.startsWith("gemini-2."))) {
      model = "gemini-3.8-flash";
    }

    localStorage.setItem(STORAGE_KEYS.byokProvider, provider);
    localStorage.setItem(STORAGE_KEYS.byokApiKey, apiKey);
    if (model) {
      localStorage.setItem(STORAGE_KEYS.byokModel, model);
    } else {
      localStorage.removeItem(STORAGE_KEYS.byokModel);
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("ruvren:byok_updated", { detail: { provider, hasKey: Boolean(apiKey) } })
      );
    }
  } catch {}
}

export function clearBYOKConfig(): void {
  if (!hasLocalStorage()) return;
  try {
    localStorage.removeItem(STORAGE_KEYS.byokProvider);
    localStorage.removeItem(STORAGE_KEYS.byokApiKey);
    localStorage.removeItem(STORAGE_KEYS.byokModel);

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("ruvren:byok_updated", { detail: { provider: null, hasKey: false } })
      );
    }
  } catch {}
}

/**
 * Returns custom headers to attach to /api/ai/* calls when BYOK is configured.
 */
export function getBYOKHeaders(): Record<string, string> {
  const config = getBYOKConfig();
  if (!config) return {};
  let model = config.model;
  if (config.provider === "gemini" && (!model || model.startsWith("gemini-1.") || model.startsWith("gemini-2."))) {
    model = "gemini-3.8-flash";
  }
  const headers: Record<string, string> = {
    "x-byok-provider": config.provider,
    "x-byok-key": config.apiKey,
  };
  if (model) {
    headers["x-byok-model"] = model;
  }
  return headers;
}

/**
 * Validates a key live via server test endpoint.
 */
export async function testBYOKKey(
  provider: BYOKProvider,
  apiKey: string,
  model?: string
): Promise<{ ok: boolean; message?: string; elapsedMs?: number }> {
  try {
    const res = await fetch("/api/ai/test-key", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, apiKey: apiKey.trim(), model }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      return { ok: false, message: data.message || data.error || "Key validation failed" };
    }
    return { ok: true, message: data.message, elapsedMs: data.elapsedMs };
  } catch (err) {
    return { ok: false, message: (err as Error).message };
  }
}
