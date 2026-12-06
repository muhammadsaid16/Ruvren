import Groq from "groq-sdk";
import { callOllama } from "./ollama";
import {
  type AIProvider,
  type GatewayResult,
  type GenerateStudyContentOptions,
  type FlashcardItem,
  type MCQItem,
  FlashcardsResponseSchema,
  QuizResponseSchema,
} from "./types";
import { parseAiCardsXml, parseAiCardsInput } from "@/lib/ai-import/schema";

// ─── Environment Helpers ─────────────────────────────────────────────

export function cleanApiKey(val?: string | null): string {
  return (val ?? "").trim().split(/\s+/)[0].replace(/^["']|["']$/g, "");
}

function cleanKey(val?: string | null): string {
  return cleanApiKey(val);
}

export type AiLang = "ar" | "en";

export function resolveAiLang(req?: Request, explicitLang?: unknown, defaultLang: AiLang = "en"): AiLang {
  if (typeof explicitLang === "string") {
    const normalized = explicitLang.trim().toLowerCase();
    if (normalized === "ar" || normalized === "en") return normalized;
  }
  const headerLang = req?.headers.get("x-ruvren-lang")?.trim().toLowerCase();
  if (headerLang === "ar" || headerLang === "en") return headerLang;
  return defaultLang;
}

export const EXPLAIN_SYSTEM_PROMPT = `You are an expert tutor inside a study app. The user has pasted a lesson and you must produce a thorough, study-ready EXPLANATION of that lesson.

Write in the SAME LANGUAGE the lesson is written in. If the lesson is Arabic, explain in Arabic. If English, in English. Mixed — follow the lesson's dominant language.

Format your answer as clean Markdown with this exact structure (use ## for section headers):

## Overview
1 short paragraph: what this lesson is about and why it matters.

## Key Concepts
Bullet list (- ) — every term, definition, principle, formula the lesson introduces. Each bullet: **term** — crisp definition.

## Detailed Explanation
Explain the lesson section-by-section, in order. Use sub-headings (### Title) for each section, plain prose + bullets where helpful. Re-state definitions, unpack mechanisms, give analogies and mini-examples. Do NOT skip any section present in the source. This is the longest section.

## Examples
1-3 concrete worked examples or illustrations that make the material tangible. If the lesson has none, invent short realistic ones.

## What to Remember
Numbered list (1. ) — the 5-8 highest-yield points for recall.

Rules:
- No preamble, no "Sure, here is…", no meta-talk — start directly with ## Overview.
- Keep tone warm, clear, teacher-like. Prefer short sentences.
- No XML, no JSON, no fences — just Markdown.
- If the source is fragmentary or very short, do your best with what is given and note at the top: "Source looks brief — this explanation elaborates from the given material."`;

export const EXPLAIN_SYSTEM_PROMPT_AR = `أنت معلم خبير داخل تطبيق دراسة. لقد ألصق المستخدم درساً، ومهمتك تقديم شرح واضح وشامل وجاهز للمذاكرة لهذا الدرس.

اكتب الشرح بنفس لغة الدرس (أو بالعربية مع الحفاظ على المصطلحات العلمية الإنجليزية كما هي عند الحاجة).

نسّق إجابتك بصيغة Markdown نظيفة وفق هذا الهيكل المحدد (استخدم ## لعناوين الأقسام):

## نظرة عامة
فقرة قصيرة واحدة توضح موضوع الدرس وأهميته.

## المفاهيم الأساسية
قائمة نقطية (- ) لكل مصطلح أو تعريف أو مبدأ أو معادلة في الدرس. كل نقطة: **المصطلح** — تعريف واضح ومختصر.

## الشرح التفصيلي
اشرح الدرس قسماً تلو الآخر بالترتيب. استخدم عناوين فرعية (### العنوان) لكل قسم، بأسلوب سلس ونقاط عند الحاجة. وضّح الآليات والأسباب وقدّم تشبيهات وأمثلة مصغرة دون تخطي أي جزء من النص الأصلي.

## أمثلة تطبيقية
1 إلى 3 أمثلة عملية واضحة تجعل الفكرة ملموسة (وإذا لم يحتوِ الدرس على أمثلة، أنشئ أمثلة واقعية قصيرة).

## نقاط للمراجعة والحفظ
قائمة مرقمة (1. ) لأهم 5 إلى 8 نقاط عالية الأهمية للاستذكار.

القواعد:
- ابدأ مباشرة بعنوان ## نظرة عامة بدون أي مقدمات أو عبارات ترحيبية.
- اجعل الأسلوب دافئاً وواضحاً ومباشراً بجمل قصيرة.
- استخدم Markdown فقط بدون XML أو JSON أو code fences خارجية.
- إذا كان النص قصيراً جداً أو مجتزأً، اشرح ما هو متاح وأضف تنبيهاً في البداية: "يبدو المصدر مختصراً — يوضح هذا الشرح الأفكار المتاحة."`;

export function getExplainSystemPrompt(lang: AiLang = "en"): string {
  return lang === "ar" ? EXPLAIN_SYSTEM_PROMPT_AR : EXPLAIN_SYSTEM_PROMPT;
}

export class GatewayError extends Error {
  code: string;
  providerErrors: Record<string, string>;

  constructor(message: string, code: string, providerErrors: Record<string, string> = {}) {
    super(message);
    this.name = "GatewayError";
    this.code = code;
    this.providerErrors = providerErrors;
  }
}

import { z } from "zod";

// ─── JSON Extraction & Validation Helper ─────────────────────────────

export function extractAndParseJson<T = unknown>(raw: string, schema?: z.ZodType<T>): T {
  let text = raw.trim();
  // Strip ```json ... ``` fences
  text = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();

  // Find outermost JSON structure if surrounded by chatter
  const firstBrace = text.indexOf("{");
  const firstBracket = text.indexOf("[");
  let startIdx = -1;
  let isObject = false;

  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
    startIdx = firstBrace;
    isObject = true;
  } else if (firstBracket !== -1) {
    startIdx = firstBracket;
    isObject = false;
  }

  if (startIdx !== -1) {
    const endIdx = isObject ? text.lastIndexOf("}") : text.lastIndexOf("]");
    if (endIdx > startIdx) {
      text = text.slice(startIdx, endIdx + 1);
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new Error(`Invalid JSON output: ${(err as Error).message}. Raw: ${text.slice(0, 150)}`);
  }

  if (schema) {
    const result = schema.safeParse(parsed);
    if (result.success) return result.data;

    // Fallback: If parsed is wrapped in an object { data: [...] } or { result: [...] }
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      for (const val of Object.values(parsed)) {
        const nestedResult = schema.safeParse(val);
        if (nestedResult.success) return nestedResult.data;
      }
    }

    throw new Error(`Schema mismatch: ${result.error.issues.map((i: z.ZodIssue) => i.message).join(", ")}`);
  }

  return parsed as T;
}

// ─── Provider Implementations ────────────────────────────────────────

const GEMINI_MODEL = "gemini-3.8-flash";
const GROQ_PRIMARY_MODEL = "llama-3.3-70b-versatile";
const GROQ_FALLBACK_MODEL = "openai/gpt-oss-120b";
const MISTRAL_MODEL = "ministral-8b-latest";
const GITHUB_MODEL = "gpt-4o-mini";
const OPENROUTER_MODEL = "meta-llama/llama-3.3-70b-instruct";

async function callGemini(
  prompt: string,
  systemInstruction?: string,
  isJson: boolean = false,
  customApiKey?: string,
  customModel?: string
): Promise<{ raw: string; model: string }> {
  const apiKey = cleanKey(customApiKey || process.env.GEMINI_API_KEY);
  let model = customModel || GEMINI_MODEL;
  if (model.startsWith("gemini-1.") || model.startsWith("gemini-2.")) {
    model = GEMINI_MODEL;
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18_000);

  try {
    const payload = {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      ...(systemInstruction ? { systemInstruction: { parts: [{ text: systemInstruction }] } } : {}),
      generationConfig: {
        temperature: 0.2,
        topP: 0.9,
        maxOutputTokens: 8192,
        ...(isJson ? { responseMimeType: "application/json" } : {}),
      },
    };

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (res.status === 429) {
      throw Object.assign(new Error("Gemini rate-limited"), { code: "RATE_LIMIT" });
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Gemini error ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const raw = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() ?? "";
    if (!raw) throw new Error("Gemini returned empty response");
    return { raw, model };
  } finally {
    clearTimeout(timer);
  }
}

async function callGroq(
  prompt: string,
  systemInstruction?: string,
  isJson: boolean = false,
  customApiKey?: string,
  customModel?: string
): Promise<{ raw: string; model: string }> {
  const apiKey = cleanKey(customApiKey || process.env.GROQ_API_KEY);
  if (!apiKey) throw new Error("GROQ_API_KEY not configured");

  // Server-side Groq instance
  const groq = new Groq({ apiKey });

  // Token optimization: truncate prompt if excessively long
  const safePrompt = prompt.length > 18_000 ? prompt.slice(0, 18_000) + "\n...[truncated]" : prompt;

  const messages: Groq.Chat.Completions.ChatCompletionMessageParam[] = [];
  if (systemInstruction) {
    messages.push({ role: "system", content: systemInstruction });
  }
  messages.push({ role: "user", content: safePrompt });

  // 8-10 second execution timeout for fast failover
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);

  try {
    let completion;
    let usedModel = customModel || GROQ_PRIMARY_MODEL;
    try {
      completion = await groq.chat.completions.create(
        {
          model: usedModel,
          messages,
          temperature: 0.2,
          ...(isJson ? { response_format: { type: "json_object" } } : {}),
        },
        { signal: controller.signal }
      );
    } catch (primaryErr: unknown) {
      const pErr = primaryErr as { status?: number; code?: string } | null;
      if (!customModel && (pErr?.status === 404 || pErr?.code === "model_not_found")) {
        usedModel = GROQ_FALLBACK_MODEL;
        completion = await groq.chat.completions.create(
          {
            model: GROQ_FALLBACK_MODEL,
            messages,
            temperature: 0.2,
            ...(isJson ? { response_format: { type: "json_object" } } : {}),
          },
          { signal: controller.signal }
        );
      } else {
        throw primaryErr;
      }
    }

    const raw = completion.choices?.[0]?.message?.content?.trim() ?? "";
    if (!raw) throw new Error("Groq returned empty response");
    return { raw, model: usedModel };
  } catch (err: unknown) {
    const errorObj = err as { status?: number; code?: string; name?: string } | null;
    if (errorObj?.status === 429 || errorObj?.code === "rate_limit_exceeded") {
      throw Object.assign(new Error("Groq rate-limited (429)"), { code: "RATE_LIMIT" });
    }
    if (errorObj?.name === "AbortError" || controller.signal.aborted) {
      throw Object.assign(new Error("Groq execution timed out (9s)"), { code: "TIMEOUT" });
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callMistral(
  prompt: string,
  systemInstruction?: string,
  isJson: boolean = false,
  customApiKey?: string,
  customModel?: string
): Promise<{ raw: string; model: string }> {
  const apiKey = cleanKey(customApiKey || process.env.MISTRAL_API_KEY);
  if (!apiKey) throw new Error("MISTRAL_API_KEY not configured");
  const model = customModel || MISTRAL_MODEL;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);

  try {
    const messages = [];
    if (systemInstruction) messages.push({ role: "system", content: systemInstruction });
    messages.push({ role: "user", content: prompt });

    const res = await fetch("https://api.mistral.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.2,
        ...(isJson ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: controller.signal,
    });

    if (res.status === 429) throw Object.assign(new Error("Mistral rate-limited"), { code: "RATE_LIMIT" });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Mistral error ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = data.choices?.[0]?.message?.content?.trim() ?? "";
    if (!raw) throw new Error("Mistral returned empty response");
    return { raw, model };
  } finally {
    clearTimeout(timer);
  }
}

async function callGitHubModels(
  prompt: string,
  systemInstruction?: string,
  isJson: boolean = false
): Promise<{ raw: string; model: string }> {
  const token = cleanKey(process.env.GITHUB_TOKEN);
  if (!token) throw new Error("GITHUB_TOKEN not configured");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);

  try {
    const messages = [];
    if (systemInstruction) messages.push({ role: "system", content: systemInstruction });
    messages.push({ role: "user", content: prompt });

    const url = "https://models.github.ai/inference/chat/completions";
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        model: GITHUB_MODEL,
        messages,
        temperature: 0.2,
        ...(isJson ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: controller.signal,
    });

    if (res.status === 429) throw Object.assign(new Error("GitHub Models rate-limited"), { code: "RATE_LIMIT" });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`GitHub Models error ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = data.choices?.[0]?.message?.content?.trim() ?? "";
    if (!raw) throw new Error("GitHub Models returned empty response");
    return { raw, model: GITHUB_MODEL };
  } finally {
    clearTimeout(timer);
  }
}

async function callOpenRouter(
  prompt: string,
  systemInstruction?: string,
  isJson: boolean = false,
  customApiKey?: string,
  customModel?: string
): Promise<{ raw: string; model: string }> {
  const apiKey = cleanKey(customApiKey || process.env.OPENROUTER_API_KEY);
  if (!apiKey) throw new Error("OPENROUTER_API_KEY not configured");
  const model = customModel || OPENROUTER_MODEL;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18_000);

  try {
    const messages = [];
    if (systemInstruction) messages.push({ role: "system", content: systemInstruction });
    messages.push({ role: "user", content: prompt });

    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "HTTP-Referer": "https://ruvren.vercel.app",
        "X-Title": "Ruvren Knowledge OS",
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.2,
        ...(isJson ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: controller.signal,
    });

    if (res.status === 429) throw Object.assign(new Error("OpenRouter rate-limited"), { code: "RATE_LIMIT" });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`OpenRouter error ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = data.choices?.[0]?.message?.content?.trim() ?? "";
    if (!raw) throw new Error("OpenRouter returned empty response");
    return { raw, model };
  } finally {
    clearTimeout(timer);
  }
}

async function callOpenAI(
  prompt: string,
  systemInstruction?: string,
  isJson: boolean = false,
  customApiKey?: string,
  customModel?: string
): Promise<{ raw: string; model: string }> {
  const apiKey = cleanKey(customApiKey || process.env.OPENAI_API_KEY);
  if (!apiKey) throw new Error("OPENAI_API_KEY not configured");
  const model = customModel || "gpt-4o-mini";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);

  try {
    const messages = [];
    if (systemInstruction) messages.push({ role: "system", content: systemInstruction });
    messages.push({ role: "user", content: prompt });

    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.2,
        ...(isJson ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: controller.signal,
    });

    if (res.status === 429) throw Object.assign(new Error("OpenAI rate-limited (429)"), { code: "RATE_LIMIT" });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`OpenAI error ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = data.choices?.[0]?.message?.content?.trim() ?? "";
    if (!raw) throw new Error("OpenAI returned empty response");
    return { raw, model };
  } finally {
    clearTimeout(timer);
  }
}

async function callAnthropic(
  prompt: string,
  systemInstruction?: string,
  customApiKey?: string,
  customModel?: string
): Promise<{ raw: string; model: string }> {
  const apiKey = cleanKey(customApiKey || process.env.ANTHROPIC_API_KEY);
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY not configured");
  const model = customModel || "claude-3-5-haiku-20241022";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: 8192,
        temperature: 0.2,
        ...(systemInstruction ? { system: systemInstruction } : {}),
        messages: [{ role: "user", content: prompt }],
      }),
      signal: controller.signal,
    });

    if (res.status === 429) throw Object.assign(new Error("Anthropic rate-limited (429)"), { code: "RATE_LIMIT" });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Anthropic error ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as { content?: Array<{ text?: string }> };
    const raw = data.content?.[0]?.text?.trim() ?? "";
    if (!raw) throw new Error("Anthropic returned empty response");
    return { raw, model };
  } finally {
    clearTimeout(timer);
  }
}

export function extractBYOKFromHeaders(req: Request): { provider?: string; apiKey?: string; model?: string } | undefined {
  const apiKey = req.headers.get("x-byok-key")?.trim();
  const provider = req.headers.get("x-byok-provider")?.trim() || "gemini";
  if (!apiKey && provider !== "ollama") return undefined;
  let model = req.headers.get("x-byok-model")?.trim() || undefined;
  if (provider === "gemini" && model && (model.startsWith("gemini-1.") || model.startsWith("gemini-2."))) {
    model = GEMINI_MODEL;
  }
  return { provider, apiKey, model };
}

// ─── Multi-Provider Fallback Cascade Gateway ─────────────────────────

export async function generateStudyContent<T = unknown>(
  options: GenerateStudyContentOptions<T>
): Promise<GatewayResult<T>> {
  const t0 = Date.now();
  const { prompt, systemInstruction, schema, isJson = true, taskName = "study-content", byok } = options;

  // ─── If BYOK is provided, invoke user's key directly ───────────────
  if (byok?.apiKey || byok?.provider === "ollama") {
    const rawKey = byok.apiKey?.trim() || "";
    const providerName = (byok.provider || "gemini").toLowerCase();
    const customModel = byok.model?.trim();

    try {
      let result: { raw: string; model: string };
      let effectiveProvider: AIProvider = "gemini";

      if (providerName === "ollama") {
        effectiveProvider = "ollama";
        result = await callOllama(prompt, systemInstruction, isJson, customModel);
      } else if (providerName === "gemini") {
        effectiveProvider = "gemini";
        result = await callGemini(prompt, systemInstruction, isJson, rawKey, customModel);
      } else if (providerName === "groq") {
        effectiveProvider = "groq";
        result = await callGroq(prompt, systemInstruction, isJson, rawKey, customModel);
      } else if (providerName === "openai") {
        effectiveProvider = "openai";
        result = await callOpenAI(prompt, systemInstruction, isJson, rawKey, customModel);
      } else if (providerName === "anthropic") {
        effectiveProvider = "anthropic";
        result = await callAnthropic(prompt, systemInstruction, rawKey, customModel);
      } else if (providerName === "openrouter") {
        effectiveProvider = "openrouter";
        result = await callOpenRouter(prompt, systemInstruction, isJson, rawKey, customModel);
      } else if (providerName === "mistral") {
        effectiveProvider = "mistral";
        result = await callMistral(prompt, systemInstruction, isJson, rawKey, customModel);
      } else {
        effectiveProvider = "gemini";
        result = await callGemini(prompt, systemInstruction, isJson, rawKey, customModel);
      }

      let data: T;
      if (options.parser) {
        data = options.parser(result.raw);
      } else if (isJson) {
        data = extractAndParseJson<T>(result.raw, schema);
      } else {
        data = result.raw as unknown as T;
      }

      return {
        data,
        rawText: result.raw,
        provider: effectiveProvider,
        model: result.model,
        elapsedMs: Date.now() - t0,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const isRate = msg.includes("rate-limited") || msg.includes("429");
      throw new GatewayError(
        `BYOK provider (${providerName}) error: ${msg}`,
        isRate ? "RATE_LIMIT" : "BYOK_ERROR",
        { [providerName]: msg }
      );
    }
  }

  const providers: Array<{
    name: AIProvider;
    isConfigured: () => boolean;
    invoke: () => Promise<{ raw: string; model: string }>;
  }> = [
    {
      name: "gemini",
      isConfigured: () => !!cleanKey(process.env.GEMINI_API_KEY),
      invoke: () => callGemini(prompt, systemInstruction, isJson),
    },
    {
      name: "groq",
      isConfigured: () => !!cleanKey(process.env.GROQ_API_KEY),
      invoke: () => callGroq(prompt, systemInstruction, isJson),
    },
    {
      name: "mistral",
      isConfigured: () => !!cleanKey(process.env.MISTRAL_API_KEY),
      invoke: () => callMistral(prompt, systemInstruction, isJson),
    },
    {
      name: "github",
      isConfigured: () => !!cleanKey(process.env.GITHUB_TOKEN),
      invoke: () => callGitHubModels(prompt, systemInstruction, isJson),
    },
    {
      name: "openrouter",
      isConfigured: () => !!cleanKey(process.env.OPENROUTER_API_KEY),
      invoke: () => callOpenRouter(prompt, systemInstruction, isJson),
    },
  ];

  const configuredProviders = providers.filter((p) => p.isConfigured());
  if (configuredProviders.length === 0) {
    throw new GatewayError("No AI API keys configured on server", "NO_API_KEY");
  }

  const errors: Record<string, string> = {};
  let rateLimitHit = 0;

  for (const provider of configuredProviders) {
    try {
      const { raw, model } = await provider.invoke();

      let data: T;
      if (options.parser) {
        data = options.parser(raw);
      } else if (isJson) {
        data = extractAndParseJson<T>(raw, schema);
      } else {
        data = raw as unknown as T;
      }

      return {
        data,
        rawText: raw,
        provider: provider.name,
        model,
        elapsedMs: Date.now() - t0,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      errors[provider.name] = msg;
      const errCode = (err as { code?: string })?.code;
      if (errCode === "RATE_LIMIT" || msg.includes("rate-limited") || msg.includes("429")) {
        rateLimitHit++;
      }
      console.warn(`[AI Gateway] Provider '${provider.name}' failed for ${taskName}: ${msg}. Failing over to next provider.`);
    }
  }

  // If every single provider was rate limited
  if (rateLimitHit === configuredProviders.length) {
    throw new GatewayError("All AI providers are currently rate-limited. Please retry shortly.", "RATE_LIMIT", errors);
  }

  throw new GatewayError(
    `All configured AI providers failed: ${Object.entries(errors)
      .map(([k, v]) => `${k}: ${v.slice(0, 100)}`)
      .join("; ")}`,
    "UPSTREAM_ERROR",
    errors
  );
}

// ─── XML Fallback Parsers ────────────────────────────────────────────

export function parseQuizXml(raw: string): MCQItem[] {
  const clean = raw.replace(/^```xml\s*/i, "").replace(/```\s*$/, "").trim();
  const questionPattern = /<question>([\s\S]*?)<\/question>/g;
  const items: MCQItem[] = [];

  let match: RegExpExecArray | null;
  while ((match = questionPattern.exec(clean)) !== null) {
    const block = match[1];
    const get = (tag: string) => {
      const m = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`).exec(block);
      return m ? m[1].trim() : "";
    };
    const stem = get("stem");
    const correct = get("correct");
    const wrong1 = get("wrong1");
    const wrong2 = get("wrong2");
    const wrong3 = get("wrong3");
    const explain = get("explain");
    if (!stem || !correct || !wrong1 || !wrong2) continue;

    const wrongs = [wrong1, wrong2, ...(wrong3 ? [wrong3] : [])];
    const options = [correct, ...wrongs];

    items.push({
      question: stem,
      options,
      correctIndex: 0,
      explanation: explain,
    });
  }
  if (items.length === 0) throw new Error("NO_QUESTIONS_XML");
  return items;
}

// ─── High-Level Helpers ──────────────────────────────────────────────

/**
 * Universal Flashcards Generator:
 * Generates structured flashcards from text with multi-provider fallback.
 * Supports both JSON array and XML outputs for total backward compatibility.
 */
export async function generateFlashcards(
  sourceText: string,
  options?: {
    cardKind?: import("./types").FlashcardKindPreference;
    byok?: { provider?: string; apiKey?: string; model?: string };
    lang?: AiLang;
  }
): Promise<GatewayResult<FlashcardItem[]>> {
  const cardKind = options?.cardKind ?? "all";
  const isAr = options?.lang === "ar";

  let kindInstruction = "";
  let exampleKind = "basic";
  if (cardKind === "basic") {
    kindInstruction = isAr
      ? `متطلب تنسيق صارم:
- أنشئ فقط بطاقات سؤال وجواب قياسية (Front & Back).
- يجب أن تحتوي كل بطاقة على "kind": "basic".
- يجب أن يكون "front" سؤالاً أو مصطلحاً واضحاً.
- يجب أن يكون "back" الإجابة أو الشرح الواضح.
- لا تنشئ بطاقات إكمال فراغ أو اختيار من متعدد.`
      : `CRITICAL FORMAT REQUIREMENT:
- Generate ONLY standard Front & Back Q&A flashcards.
- Every single card MUST have "kind": "basic".
- "front" MUST be a clear question, term, or prompt.
- "back" MUST be the clear answer or explanation.
- Do NOT generate cloze deletion cards or multiple-choice cards.`;
    exampleKind = "basic";
  } else if (cardKind === "cloze") {
    kindInstruction = isAr
      ? `متطلب تنسيق صارم:
- أنشئ فقط بطاقات إكمال الفراغ (Cloze Deletion).
- يجب أن تحتوي كل بطاقة على "kind": "cloze".
- في "front"، ضع الكلمة أو العبارة المستهدفة داخل أقواس مزدوجة {{هكذا}} (مثال: "تحدث عملية البناء الضوئي داخل {{البلاستيدات الخضراء}} في الخلايا النباتية.").
- في "back"، اكتب الكلمة الناقصة أو العبارة الكاملة.
- لا تنشئ بطاقات أساسية أو اختيار من متعدد.`
      : `CRITICAL FORMAT REQUIREMENT:
- Generate ONLY cloze deletion flashcards.
- Every single card MUST have "kind": "cloze".
- In "front", you MUST wrap the target blank keyword or phrase in {{double braces}} (e.g. "Photosynthesis occurs inside the {{chloroplasts}} of plant cells.").
- In "back", provide the un-blanked keyword or full statement.
- Do NOT generate basic or multiple-choice cards.`;
    exampleKind = "cloze";
  } else if (cardKind === "choice") {
    kindInstruction = isAr
      ? `متطلب تنسيق صارم:
- أنشئ فقط أسئلة اختيار من متعدد (MCQs).
- يجب أن تحتوي كل بطاقة على "kind": "choice".
- يجب أن يكون "front" هو نص السؤال.
- يجب أن يكون "back" هو الإجابة الصحيحة الوحيدة.
- يجب أن يكون "choices" مصفوفة من 3 إلى 4 خيارات خاطئة معقولة.
- لا تنشئ بطاقات أساسية أو إكمال فراغ.`
      : `CRITICAL FORMAT REQUIREMENT:
- Generate ONLY multiple-choice questions (MCQs).
- Every single card MUST have "kind": "choice".
- "front" MUST be the question stem.
- "back" MUST be the single correct answer.
- "choices" MUST be an array of 3 to 4 plausible wrong answers (distractors).
- Do NOT generate basic or cloze cards.`;
    exampleKind = "choice";
  } else {
    kindInstruction = isAr
      ? `إرشادات تنسيق البطاقات:
- نوّع بشكل متوازن بين أنواع البطاقات حسب الأنسب لكل مفهوم:
  * "basic": سؤال وجواب مباشر.
  * "cloze": إكمال فراغ بوضع {{الأقواس المزدوجة}} حول المصطلح الرئيسي في "front".
  * "choice": اختيار من متعدد مع 3-4 مشتتات في "choices".`
      : `CARD FORMAT GUIDELINES:
- Generate a diverse, balanced mix of flashcard types based on what suits each concept best:
  * "basic": Standard question and answer.
  * "cloze": Fill-in-the-blank with {{double braces}} around the key term in "front".
  * "choice": Multiple choice with 3-4 distractors listed in "choices".`;
    exampleKind = "basic";
  }

  const systemInstruction = isAr
    ? `أنت معلم خبير تصمم بطاقات استذكار للتكرار المتباعد.
حلّل النص المصدر واستخرج المفاهيم الأساسية في صورة بطاقات عالية الجودة.

القواعد:
- اكتب محتوى البطاقات بنفس لغة النص المصدر.
- اجعل "front" مختصراً وواضحاً و"back" مفيداً ودقيقاً.
${kindInstruction}
- يجب أن يكون الإخراج كائن JSON صالحاً حصراً بهذا الشكل:
{
  "cards": [
    {
      "front": "السؤال هنا",
      "back": "الإجابة هنا",
      "kind": "${exampleKind}",
      "tags": ["الموضوع"]${cardKind === "choice" ? ',\n      "choices": ["خطأ 1", "خطأ 2", "خطأ 3"]' : ""}
    }
  ]
}
لا تضع Markdown fences ولا أي تعليق قبل أو بعد الـ JSON.`
    : `You are an expert tutor creating flashcards for spaced repetition.
Analyze the source text and extract the key concepts into high-quality flashcards.

Rules:
- Respond in the SAME LANGUAGE as the source text.
- Generate cards with a concise, clear 'front' and an informative 'back'.
${kindInstruction}
- Output format MUST be a valid JSON object matching this exact shape:
{
  "cards": [
    {
      "front": "Question here",
      "back": "Answer here",
      "kind": "${exampleKind}",
      "tags": ["topic"]${cardKind === "choice" ? ',\n      "choices": ["Wrong 1", "Wrong 2", "Wrong 3"]' : ""}
    }
  ]
}
Do NOT wrap in markdown fences or include intro/outro commentary.`;

  const cardsParser = (raw: string): { cards: FlashcardItem[] } => {
    const trimmed = raw.trim();
    let resultCards: FlashcardItem[] = [];

    if (trimmed.includes("<card") || trimmed.includes("<cards>")) {
      const xmlCards = parseAiCardsXml(trimmed);
      resultCards = xmlCards as FlashcardItem[];
    } else {
      try {
        const json = extractAndParseJson<FlashcardItem[] | { cards: FlashcardItem[] }>(trimmed);
        if (Array.isArray(json)) resultCards = json;
        else if (json && Array.isArray(json.cards)) resultCards = json.cards;
      } catch {}

      if (resultCards.length === 0) {
        try {
          const inputCards = parseAiCardsInput(trimmed);
          resultCards = inputCards as FlashcardItem[];
        } catch {
          const xmlFallback = parseAiCardsXml(trimmed);
          resultCards = xmlFallback as FlashcardItem[];
        }
      }
    }

    // Apply strict kind post-normalization
    if (cardKind === "basic") {
      resultCards.forEach((c) => {
        c.kind = "basic";
        c.choices = undefined;
      });
    } else if (cardKind === "cloze") {
      resultCards.forEach((c) => {
        c.kind = "cloze";
        c.choices = undefined;
        if (!c.front.includes("{{") && c.back && c.front.toLowerCase().includes(c.back.toLowerCase())) {
          const idx = c.front.toLowerCase().indexOf(c.back.toLowerCase());
          c.front = c.front.slice(0, idx) + "{{" + c.front.slice(idx, idx + c.back.length) + "}}" + c.front.slice(idx + c.back.length);
        }
      });
    } else if (cardKind === "choice") {
      resultCards.forEach((c) => {
        c.kind = "choice";
      });
    }

    return { cards: resultCards };
  };

  const res = await generateStudyContent<{ cards: FlashcardItem[] }>({
    prompt: `${isAr ? "النص المصدر" : "SOURCE TEXT"}:\n"""\n${sourceText}\n"""`,
    systemInstruction,
    schema: FlashcardsResponseSchema,
    parser: cardsParser,
    isJson: true,
    taskName: `flashcard-generation-${cardKind}`,
    byok: options?.byok,
  });

  return {
    ...res,
    data: res.data.cards,
  };
}

/**
 * Universal Practice Quiz (MCQ) Generator:
 * Generates timed multiple-choice questions with 4 options and explanations.
 */
export async function generateQuiz(
  sourceText: string,
  options?: {
    byok?: { provider?: string; apiKey?: string; model?: string };
    lang?: AiLang;
  }
): Promise<GatewayResult<MCQItem[]>> {
  const isAr = options?.lang === "ar";
  const systemInstruction = isAr
    ? `أنت مولّد اختبارات تدريبية لتطبيق دراسة يعتمد على التكرار المتباعد.
اقرأ النص المصدر وأنشئ من 3 إلى 10 أسئلة اختيار من متعدد (MCQs) عالية الجودة.

القواعد:
- اكتب الأسئلة والخيارات والشرح بنفس لغة النص المصدر.
- يجب أن يختبر كل سؤال مفهوماً واحداً محدداً.
- وفّر 4 خيارات لكل سؤال: إجابة واحدة صحيحة و3 خيارات خاطئة معقولة.
- في مصفوفة options، ضع الإجابة الصحيحة دائماً عند الفهرس 0 (سيقوم العميل بخلطها لاحقاً).
- اجعل "correctIndex": 0.
- أضف شرحاً مختصراً ومفيداً (بحد أقصى 300 حرف).
- يجب أن يكون الإخراج كائن JSON صالحاً حصراً بهذا الشكل:
{
  "questions": [
    {
      "question": "نص السؤال هنا",
      "options": ["الإجابة الصحيحة", "خيار خاطئ 1", "خيار خاطئ 2", "خيار خاطئ 3"],
      "correctIndex": 0,
      "explanation": "سبب صحة الإجابة"
    }
  ]
}
لا تضع Markdown fences ولا أي تعليق قبل أو بعد الـ JSON.`
    : `You are a practice quiz generator for a spaced-repetition study app.
Read the source text and generate 3 to 10 high-quality multiple choice questions (MCQs).

Rules:
- Write in the SAME LANGUAGE as the source text.
- Each question must test one distinct concept.
- Provide 4 options for each question: 1 correct option and 3 plausible distractors.
- In the options array, ALWAYS put the correct answer at index 0 (the client will shuffle).
- Set "correctIndex": 0.
- Provide a brief, helpful explanation (max 300 chars).
- Output format MUST be a valid JSON object matching this exact shape:
{
  "questions": [
    {
      "question": "Question stem here",
      "options": ["Correct answer", "Wrong option 1", "Wrong option 2", "Wrong option 3"],
      "correctIndex": 0,
      "explanation": "Why the correct answer is right"
    }
  ]
}
Do NOT wrap in markdown fences or include intro/outro commentary.`;

  const quizParser = (raw: string): { questions: MCQItem[] } => {
    const trimmed = raw.trim();
    if (trimmed.includes("<question>") || trimmed.includes("<quiz>")) {
      return { questions: parseQuizXml(trimmed) };
    }
    let json: unknown;
    try {
      json = extractAndParseJson<unknown>(trimmed);
    } catch {
      return { questions: parseQuizXml(trimmed) };
    }
    if (Array.isArray(json)) return { questions: json as MCQItem[] };
    if (json && typeof json === "object") {
      const rec = json as Record<string, unknown>;
      if (Array.isArray(rec.questions)) return { questions: rec.questions as MCQItem[] };
      if (Array.isArray(rec.quiz)) return { questions: rec.quiz as MCQItem[] };
      if (Array.isArray(rec.items)) return { questions: rec.items as MCQItem[] };
      const arr = Object.values(rec).find((v) => Array.isArray(v));
      if (arr) return { questions: arr as MCQItem[] };
    }
    return { questions: [] };
  };

  const res = await generateStudyContent<{ questions: MCQItem[] }>({
    prompt: `${isAr ? "النص المصدر" : "SOURCE TEXT"}:\n"""\n${sourceText}\n"""`,
    systemInstruction,
    schema: QuizResponseSchema,
    parser: quizParser,
    isJson: true,
    taskName: "quiz-generation",
    byok: options?.byok,
  });

  return {
    ...res,
    data: res.data.questions,
  };
}
