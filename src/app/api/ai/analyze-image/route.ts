import { NextResponse } from "next/server";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { parseAiCardsXml, type XmlCard } from "@/lib/ai-import/schema";
import { checkAiQuota, consumeAiCredit } from "@/lib/ai-quota";
import { callOllama } from "@/lib/ai/ollama";
import { resolveAiLang, type AiLang } from "@/lib/ai/gateway";

// Image-to-cards. The client uploads a photo of notes / a textbook page
// / a whiteboard, and the server sends it to Gemini 2.5 Flash (which is
// multimodal — handles text + images natively) and parses the model's
// XML answer — same contract as the text route.
//
// Why Gemini over Groq here: Groq's vision models were blocked for this
// key. Gemini handles the same task in one model with `inline_data`, so
// we have one less moving part (no separate OCR step).
//
// Why XML output: see src/app/api/ai/generate-cards/route.ts.

export const runtime = "nodejs";
export const maxDuration = 90;

const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB hard cap
const GEMINI_MODEL = "gemini-3.8-flash";

function getAnalyzeImageSystemPrompt(lang: AiLang): string {
  if (lang === "ar") {
    return `أنت مولّد بطاقات استذكار لتطبيق دراسة يعتمد على التكرار المتباعد.

تُعرض عليك صورة لمادة دراسية (صفحة كتاب، ملاحظات مكتوبة بخط اليد، شريحة عرض، سبورة، أو رسم توضيحي بتسميات). اقرأها بعناية وأجب بمستند XML بصيغة <cards>. كل بطاقة تمثل عنصر <card> يحتوي على العناصر الفرعية التالية:

  <front>            — مطلوب. سؤال قصير أو مصطلح (بحد أقصى 200 حرف).
  <back>             — مطلوب. الإجابة أو التعريف أو الشرح (بحد أقصى 800 حرف).
  <frontDescription> — اختياري. تلميح إضافي مع السؤال (بحد أقصى 200 حرف).
  <backDescription>  — اختياري. تلميح إضافي مع الإجابة (بحد أقصى 200 حرف).
  <tags>             — اختياري. 1 إلى 4 كلمات مفتاحية للموضوع مفصولة بفاصلة.
  <kind>             — اختياري. نوع البطاقة: basic (افتراضي)، cloze، أو choice.
                     cloze: ضع {{الفراغات}} في <front> حول المصطلح المهم، و<back> يحتوي على العبارة الكاملة.
                     choice: <back> هو الإجابة الصحيحة، واذكر 2-4 خيارات خاطئة داخل <choices> كعناصر <choice>.
  <choices>          — مطلوب عندما يكون kind هو choice: من 2 إلى 4 عناصر <choice> للإجابات الخاطئة.

القواعد:
- اقرأ كل النصوص الظاهرة في الصورة ولا تتخطَّ الفقرات أو التعليقات أو التسميات.
- إذا احتوت الصورة على رسوم أو مخططات، استخرج المفاهيم الموضحة إلى بطاقات.
- أجب بـ XML فقط — بدون أي كلام قبله أو بعده، وبدون Markdown fences.
- الكمية: غطِّ كل محتوى الصورة التعليمي المهم.
- اكتب البطاقات بنفس لغة النص الموجود في الصورة (أو بالعربية إذا كانت واضحة).
- تجاهل أرقام الصفحات والعلامات المائية والمراجع.

تنسيق الإخراج:
<cards>
  <card>
    <front>...</front>
    <back>...</back>
    <tags>موضوع، كلمة مفتاحية</tags>
  </card>
  <card>...</card>
</cards>`;
  }

  return `You are a flashcard generator for a spaced-repetition study app.

You are given an image of study material (a textbook page, handwritten notes, a slide, a whiteboard, a diagram with labels, etc.). Read it carefully and answer with an XML <cards> document. Each flashcard is one <card> element with these children:

  <front>            — required. A short question, term, or prompt (max 200 chars).
  <back>             — required. The answer, definition, or explanation (max 800 chars).
  <frontDescription> — optional. Hint shown alongside the question (max 200 chars). Omit when nothing useful to add.
  <backDescription>  — optional. Hint shown alongside the answer (max 200 chars). Omit when nothing useful to add.
  <tags>         — optional. 1-4 short topic keywords, comma-separated inside the element.
  <kind>         — optional. Card type: basic (default, omit), cloze, or choice.
                     cloze: put {{blanks}} in <front> around key terms. <back> holds the full un-blanked statement.
                     choice: <back> is the correct answer; list 2-4 wrong options as <choice> children inside <choices>.
  <choices>      — required when kind is choice: 2-4 <choice> children with wrong answers.

Rules:
- Read ALL visible text in the image. Don't skip paragraphs, captions, or labels.
- If the image has diagrams, extract the labeled concepts into cards.
- Answer with ONLY the XML — no prose before or after, no markdown fences, no commentary.
- QUANTITY: cover everything visible. Short notes: 2-4 cards. Dense pages: 20-60+ cards — every distinct concept gets its own card. There is NO card limit.
- One fact per card. Split dense passages into multiple cards.
- If the text is not in English, write the cards in that language.
- Skip page numbers, watermarks, references, and acknowledgments. Only teachable content.
- Use <front> for what the student should recall and <back> for the explanation.

Output format (exact skeleton — repeat <card> as many times as the image needs):
<cards>
  <card>
    <front>...</front>
    <back>...</back>
    <tags>topic, keyword</tags>
  </card>
  <card>...</card>
</cards>`;
}

interface ApiSuccess {
  ok: true;
  cards: XmlCard[];
  model: string;
  elapsedMs: number;
  ocrPreview: string;
}
interface ApiError {
  ok: false;
  error:
    | "NO_API_KEY"
    | "NO_IMAGE"
    | "IMAGE_TOO_LARGE"
    | "UNSUPPORTED_TYPE"
    | "RATE_LIMIT"
    | "UPSTREAM_ERROR"
    | "INVALID_OUTPUT"
    | "NO_CARDS"
    | "UNAUTHENTICATED"
    | "BANNED"
    | "FREE_TIER_LIMIT_REACHED"
    | "DAILY_PRO_CAP_REACHED";
  message: string;
}

function jsonError(body: ApiError, status: number) {
  return NextResponse.json(body, { status });
}

async function fileToBase64(file: File): Promise<string> {
  const buf = Buffer.from(await file.arrayBuffer());
  return buf.toString("base64");
}

export async function POST(req: Request) {
  const rl = rateLimit(`ai:analyze-image:` + clientIp(req), 10, 60_000);
  if (!rl.ok) return NextResponse.json({ error: "Too many requests — try again shortly." }, { status: 429, headers: { "Retry-After": String(Math.ceil(rl.retryAfterMs/1000)) } });

  // Server-side quota gate runs before any LLM tokens are burned.
  const gate = await checkAiQuota(req);
  if (!gate.allowed) {
    return jsonError({ ok: false, error: gate.error, message: gate.message }, gate.status);
  }

  const t0 = Date.now();
  const byokKey = req.headers.get("x-byok-key")?.trim();
  const byokProvider = (req.headers.get("x-byok-provider") || "gemini").toLowerCase();
  const byokModel = req.headers.get("x-byok-model")?.trim();

  const apiKey = byokKey || (process.env.NODE_ENV === "test" ? process.env.GEMINI_API_KEY : undefined);
  if (!apiKey && byokProvider !== "ollama") {
    return jsonError(
      {
        ok: false,
        error: "NO_API_KEY",
        message:
          "يرجى إضافة مفتاح الـ API الخاص بك في الإعدادات (يوفر Google Gemini ألف طلب مجاناً كل يوم دون بطاقة بنكية).",
      },
      400
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonError(
      { ok: false, error: "INVALID_OUTPUT", message: "Expected multipart/form-data with an image file." },
      400
    );
  }
  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) {
    return jsonError(
      { ok: false, error: "NO_IMAGE", message: "Upload a non-empty image file." },
      400
    );
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return jsonError(
      {
        ok: false,
        error: "IMAGE_TOO_LARGE",
        message: `Image is ${(file.size / 1024 / 1024).toFixed(1)} MB; max is 8 MB.`,
      },
      413
    );
  }
  if (!/^image\/(png|jpe?g|webp|gif)$/i.test(file.type)) {
    return jsonError(
      {
        ok: false,
        error: "UNSUPPORTED_TYPE",
        message: `Unsupported type "${file.type}". Use PNG, JPEG, WEBP, or GIF.`,
      },
      415
    );
  }

  const base64 = await fileToBase64(file);
  const cardKind = String(form.get("cardKind") ?? "all");
  const lang = resolveAiLang(req, form.get("lang"));
  const systemInstruction = getAnalyzeImageSystemPrompt(lang);
  let formatInstruction = lang === "ar"
    ? "اقرأ هذه الصورة بعناية وأرجع مستند بطاقات الاستذكار بصيغة XML."
    : "Read this image carefully and return the flashcard XML document.";
  if (cardKind === "basic") {
    formatInstruction += lang === "ar"
      ? " مهم: أنشئ فقط بطاقات سؤال وجواب قياسية (kind: basic). لا تنشئ cloze أو choice."
      : " IMPORTANT: Generate ONLY standard Front/Back flashcards (kind: basic). Do not generate cloze or choice cards.";
  } else if (cardKind === "cloze") {
    formatInstruction += lang === "ar"
      ? " مهم: أنشئ فقط بطاقات إكمال الفراغ (kind: cloze) مع {{فراغ}} حول المصطلح المهم في <front>."
      : " IMPORTANT: Generate ONLY cloze deletion flashcards (kind: cloze) with {{blank}} around key terms in <front>.";
  } else if (cardKind === "choice") {
    formatInstruction += lang === "ar"
      ? " مهم: أنشئ فقط أسئلة اختيار من متعدد (kind: choice) مع <back> كإجابة صحيحة و<choices> تحتوي على 2-4 خيارات خاطئة."
      : " IMPORTANT: Generate ONLY multiple-choice questions (kind: choice) with <back> as the answer and <choices> containing 2-4 wrong options.";
  }

  let raw = "";
  let usedModel = byokModel || GEMINI_MODEL;

  if (byokProvider === "ollama") {
    usedModel = byokModel || "llama3.2-vision";
    try {
      const result = await callOllama(formatInstruction, systemInstruction, false, usedModel, [base64]);
      raw = result.raw.trim();
      usedModel = result.model;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return jsonError({ ok: false, error: "UPSTREAM_ERROR", message: msg.slice(0, 260) }, 502);
    }
  } else if (byokProvider === "openai") {
    usedModel = byokModel || "gpt-4o-mini";
    const upstream = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: usedModel,
        messages: [
          { role: "system", content: systemInstruction },
          {
            role: "user",
            content: [
              { type: "text", text: formatInstruction },
              { type: "image_url", image_url: { url: `data:${file.type};base64,${base64}` } },
            ],
          },
        ],
        temperature: 0.3,
        max_tokens: 8192,
      }),
    });
    if (upstream.status === 429) {
      return jsonError({ ok: false, error: "RATE_LIMIT", message: "OpenAI rate-limited the request. Wait a moment and try again." }, 429);
    }
    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => "");
      return jsonError({ ok: false, error: "UPSTREAM_ERROR", message: `OpenAI returned ${upstream.status}. ${detail.slice(0, 240)}` }, 502);
    }
    const oaiJson = await upstream.json();
    raw = oaiJson.choices?.[0]?.message?.content?.trim() ?? "";
  } else {
    // Gemini multimodal
    const geminiEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/${usedModel}:generateContent?key=${apiKey}`;
    const upstream = await fetch(geminiEndpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: formatInstruction },
              { inline_data: { mime_type: file.type, data: base64 } },
            ],
          },
        ],
        systemInstruction: { parts: [{ text: systemInstruction }] },
        generationConfig: {
          temperature: 0.4,
          topP: 0.9,
          maxOutputTokens: 65_536,
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
    });

    if (upstream.status === 429) {
      return jsonError(
        {
          ok: false,
          error: "RATE_LIMIT",
          message: "Gemini rate-limited the request. Wait a moment and try again.",
        },
        429
      );
    }
    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => "");
      return jsonError(
        {
          ok: false,
          error: "UPSTREAM_ERROR",
          message: `Gemini returned ${upstream.status}. ${detail.slice(0, 240)}`,
        },
        502
      );
    }

    const upstreamJson = (await upstream.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    raw =
      upstreamJson.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? "")
        .join("")
        .trim() ?? "";
  }

  if (!raw) {
    return jsonError(
      { ok: false, error: "INVALID_OUTPUT", message: "AI provider returned an empty response." },
      502
    );
  }

  // parseAiCardsXml is naturally truncation-tolerant: an unterminated
  // trailing <card> is simply dropped, every complete card survives.
  let cards: XmlCard[];
  try {
    cards = parseAiCardsXml(raw);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return jsonError(
      {
        ok: false,
        error: msg === "NO_CARDS_XML" ? "NO_CARDS" : "INVALID_OUTPUT",
        message:
          msg === "NO_CARDS_XML"
            ? "The model returned no usable cards."
            : `Model output did not contain any valid <card> elements (${msg}). Try again with a clearer image.`,
      },
      502
    );
  }

  // Apply strict kind post-normalization
  if (cardKind === "basic") {
    cards.forEach((c) => {
      c.kind = "basic";
      c.choices = undefined;
    });
  } else if (cardKind === "cloze") {
    cards.forEach((c) => {
      c.kind = "cloze";
      c.choices = undefined;
      if (!c.front.includes("{{") && c.back && c.front.toLowerCase().includes(c.back.toLowerCase())) {
        const idx = c.front.toLowerCase().indexOf(c.back.toLowerCase());
        c.front = c.front.slice(0, idx) + "{{" + c.front.slice(idx, idx + c.back.length) + "}}" + c.front.slice(idx + c.back.length);
      }
    });
  } else if (cardKind === "choice") {
    cards.forEach((c) => {
      c.kind = "choice";
    });
  }

  const ocrPreview = raw.replace(/[\s\n]+/g, " ").slice(0, 200);

  await consumeAiCredit(gate.userId, gate.isPro);

  const body: ApiSuccess = {
    ok: true,
    cards,
    model: usedModel,
    elapsedMs: Date.now() - t0,
    ocrPreview,
  };
  return NextResponse.json(body);
}
