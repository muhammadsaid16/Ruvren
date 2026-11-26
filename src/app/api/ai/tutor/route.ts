import { NextResponse } from "next/server";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { checkAiQuota, consumeAiCredit } from "@/lib/ai-quota";
import { generateStudyContent, GatewayError, extractBYOKFromHeaders, resolveAiLang } from "@/lib/ai/gateway";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 60;

// ─── Zod Schemas for Validation ──────────────────────────────────────

const DiagnosticQuestionSchema = z.object({
  id: z.string().nullish().transform((v) => v || `q_${Math.random().toString(36).substring(2, 9)}`),
  question: z.string().min(1),
  options: z.array(z.string()).nullish().transform((v) => v || []),
  purpose: z.string().nullish().transform((v) => v || ""),
});

const ProbeResponseSchema = z.preprocess((val: unknown) => {
  if (typeof val === "object" && val !== null) {
    const v = val as Record<string, unknown>;
    const goal = (v.clarifiedGoal || v.goal || v.targetGoal || "استيعاب المفهوم وتطبيقه") as string;
    const questions = v.diagnosticQuestions || v.questions || v.diagnostics || [];
    const overview = (v.overviewNote || v.overview || v.note || "") as string;
    return {
      clarifiedGoal: goal,
      diagnosticQuestions: questions,
      overviewNote: overview,
    };
  }
  return val;
}, z.object({
  clarifiedGoal: z.string().min(1),
  diagnosticQuestions: z.array(DiagnosticQuestionSchema).min(1).max(6),
  overviewNote: z.string().optional().default(""),
}));

const StepPlanSchema = z.preprocess((s: unknown) => {
  if (typeof s === "object" && s !== null) {
    const obj = s as Record<string, unknown>;
    return {
      stepNumber: obj.stepNumber || obj.step || obj.number || 1,
      title: (obj.title || obj.name || obj.stepTitle || "خطوة استنتاجية") as string,
      premise: (obj.premise || obj.prerequisite || obj.foundation || "المفهوم التأسيسي") as string,
      targetProposition: (obj.targetProposition || obj.proposition || obj.goal || obj.target || obj.description || "الحقيقة المستنتجة") as string,
      estimatedMinutes: obj.estimatedMinutes || obj.duration || 2,
    };
  }
  return s;
}, z.object({
  stepNumber: z.coerce.number().int().min(1).default(1),
  title: z.string().min(1),
  premise: z.string().min(1).default("الأساس المعرفي"),
  targetProposition: z.string().min(1),
  estimatedMinutes: z.coerce.number().int().min(1).max(30).optional().default(2),
}));

const PlanResponseSchema = z.preprocess((val: unknown) => {
  if (Array.isArray(val)) {
    return {
      steps: val,
      totalSteps: Math.max(val.length, 1),
      overview: "خطة التدريس السقراطية التراكمية",
    };
  }
  if (typeof val === "object" && val !== null) {
    const v = val as Record<string, unknown>;
    const candidateArray = [v.steps, v.planSteps, v.minimalTree, v.plan, v.curriculum, v.tree, v.items].find(Array.isArray);
    const steps = candidateArray || (Array.isArray(val) ? val : []);
    const totalSteps = typeof v.totalSteps === "number" && v.totalSteps > 0 ? v.totalSteps : Math.max(steps.length, 1);
    const overview = (v.overview || v.planOverview || v.summary || "خطة التدريس السقراطية التراكمية") as string;
    return { steps, totalSteps, overview };
  }
  return val;
}, z.object({
  steps: z.array(StepPlanSchema).min(1).max(10),
  totalSteps: z.coerce.number().int().min(1),
  overview: z.string().min(1).default("خطة التدريس السقراطية التراكمية"),
}));

const CheckQuestionSchema = z.preprocess((q: unknown) => {
  if (typeof q === "object" && q !== null) {
    const obj = q as Record<string, unknown>;
    return {
      question: (obj.question || obj.prompt || "ما هو الاستنتاج الرئيسي من هذه الخطوة؟") as string,
      options: Array.isArray(obj.options) && obj.options.length >= 2 ? obj.options : ["نعم، متفق مع الاستنتاج", "لا، يحتاج لمزيد من الإيضاح"],
      correctIndex: typeof obj.correctIndex === "number" ? obj.correctIndex : 0,
      hint: (obj.hint as string) || undefined,
    };
  }
  return q;
}, z.object({
  question: z.string().min(1),
  options: z.array(z.string().min(1)).min(2).max(6),
  correctIndex: z.coerce.number().int().min(0).max(5),
  hint: z.string().optional(),
}));

const TeachStepResponseSchema = z.preprocess((val: unknown) => {
  if (typeof val === "object" && val !== null) {
    const v = val as Record<string, unknown>;
    const stepNumber = v.stepNumber || 1;
    const explanationMarkdown = v.explanationMarkdown || v.explanation || v.content || "";
    const checkQuestion = v.checkQuestion || v.question || v.check || {};
    return { stepNumber, explanationMarkdown, checkQuestion };
  }
  return val;
}, z.object({
  stepNumber: z.coerce.number().int().min(1),
  explanationMarkdown: z.string().min(5),
  checkQuestion: CheckQuestionSchema,
}));

const EvaluateStepResponseSchema = z.preprocess((val: unknown) => {
  if (typeof val === "object" && val !== null) {
    const v = val as Record<string, unknown>;
    const isCorrect = typeof v.isCorrect === "boolean" ? v.isCorrect : (v.correct ?? true);
    return {
      isCorrect,
      feedback: (v.feedback || v.explanation || "تقييم الإجابة") as string,
      misconceptionAnalysis: (v.misconceptionAnalysis || v.misconception) as string | undefined,
      repairedExplanation: (v.repairedExplanation || v.clarification) as string | undefined,
      canProceed: typeof v.canProceed === "boolean" ? v.canProceed : isCorrect,
    };
  }
  return val;
}, z.object({
  isCorrect: z.boolean(),
  feedback: z.string().min(1),
  misconceptionAnalysis: z.string().optional(),
  repairedExplanation: z.string().optional(),
  canProceed: z.boolean(),
}));

const SideQuestionResponseSchema = z.preprocess((val: unknown) => {
  if (typeof val === "object" && val !== null) {
    const v = val as Record<string, unknown>;
    return {
      answer: (v.answer || v.response || v.explanation || "") as string,
    };
  }
  return val;
}, z.object({
  answer: z.string().min(1),
}));

const ExportCardsResponseSchema = z.preprocess((val: unknown) => {
  if (typeof val === "object" && val !== null) {
    const v = val as Record<string, unknown>;
    const cards = v.cards || v.flashcards || [];
    return { cards };
  }
  return val;
}, z.object({
  cards: z.array(
    z.object({
      front: z.string().min(1),
      back: z.string().min(1),
      kind: z.enum(["basic", "choice"]).default("basic"),
      choices: z.array(z.string()).optional(),
    })
  ).min(1),
}));

// ─── Main Route Handler ──────────────────────────────────────────────

export async function POST(req: Request) {
  const byok = extractBYOKFromHeaders(req);
  const maxReqs = byok ? 120 : 30;
  const rl = rateLimit(`ai:tutor:` + clientIp(req), maxReqs, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { ok: false, error: "RATE_LIMIT", message: "Too many tutor requests — please slow down." },
      { status: 429, headers: { "Retry-After": String(Math.ceil(rl.retryAfterMs / 1000)) } }
    );
  }

  // BYOK or session quota check
  const gate = await checkAiQuota(req);
  if (!gate.allowed) {
    return NextResponse.json({ ok: false, error: gate.error, message: gate.message }, { status: gate.status });
  }

  let body: {
    action: "probe" | "plan" | "teach_step" | "evaluate_step" | "side_question" | "export_cards";
    topic?: string;
    notes?: string;
    clarifiedGoal?: string;
    diagnostics?: Array<{ question: string; answer: string; thinking?: string }>;
    stepNumber?: number;
    stepTitle?: string;
    targetProposition?: string;
    previousStepsSummary?: string;
    selectedIndex?: number;
    correctIndex?: number;
    userThinking?: string;
    explanationText?: string;
    questionText?: string;
    options?: string[];
    sideQuestion?: string;
    currentStepContext?: string;
    steps?: Array<{ title: string; proposition: string }>;
    lang?: "ar" | "en";
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "INVALID_JSON", message: "Invalid JSON body." }, { status: 400 });
  }

  const action = body.action;
  const lang = resolveAiLang(req, body.lang, "ar");
  const isAr = lang === "ar";

  try {
    if (action === "probe") {
      let topic = (body.topic || "").trim();
      const notes = (body.notes || "").trim();
      if (!topic && !notes) {
        return NextResponse.json({ ok: false, error: "MISSING_TOPIC", message: "Topic or study notes required." }, { status: 400 });
      }
      if (!topic && notes) {
        topic = isAr ? "الموضوع المستخرج من الملاحظات والمصادر المرفقة" : "Topic from attached study sources";
      }

      const systemInstruction = isAr
        ? `أنت المعلم السقراطي الذكي في منصة Ruvren (قياس الفهم قبل التدريس).
مهمتك: فحص حدود فهم المتعلم الحالية لتحديد نقطة البداية الدقيقة والهدف المنشود.
القواعد:
1. صغ هدفاً تعليمياً دقيقاً ومحدداً (clarifiedGoal).
2. اطرح من 2 إلى 3 أسئلة تشخيصية سريعة وهادفة (diagnosticQuestions). كل سؤال يحتوي على: id, question, options, purpose.
3. اكتب ملاحظة ترحيبية تشجيعية تبين خطة الانطلاق (overviewNote).
أخرج النتيجة كـ JSON صالح حصراً بهذا الهيكل:
{
  "clarifiedGoal": "...",
  "diagnosticQuestions": [
    { "id": "q1", "question": "...", "options": ["...", "..."], "purpose": "..." }
  ],
  "overviewNote": "..."
}`
        : `You are the Ruvren Socratic Tutor.
Your task: Probe the learner's current boundary of understanding before teaching.
Rules:
1. Clarify a concrete, measurable goal (clarifiedGoal).
2. Generate 2 to 3 targeted diagnostic questions (diagnosticQuestions) with choices to discover where their knowledge ends.
3. Write an encouraging overview note (overviewNote).
Output must be strictly valid JSON matching this exact structure:
{
  "clarifiedGoal": "...",
  "diagnosticQuestions": [
    { "id": "q1", "question": "...", "options": ["...", "..."], "purpose": "..." }
  ],
  "overviewNote": "..."
}`;

      const prompt = isAr
        ? `الموضوع: ${topic}\nملاحظات وسياق إضافي: ${notes || "لا يوجد"}`
        : `Topic: ${topic}\nAdditional Notes/Context: ${notes || "None provided"}`;
      const result = await generateStudyContent({
        prompt,
        systemInstruction,
        schema: ProbeResponseSchema,
        isJson: true,
        taskName: "tutor-probe",
        byok,
      });

      await consumeAiCredit(gate.userId, gate.isPro);
      return NextResponse.json({ ok: true, data: result.data, model: result.model });
    }

    if (action === "plan") {
      const topic = (body.topic || "").trim();
      const clarifiedGoal = (body.clarifiedGoal || "").trim();
      const diagnostics = body.diagnostics || [];

      const systemInstruction = isAr
        ? `أنت مخطط المنهج السقراطي في Ruvren.
مهمتك: بناء "شجرة التبعيات الدنيا" (Minimal Dependency Tree) من فهم المتعلم الحالي نحو الهدف.
القواعد:
1. ابنِ من 3 إلى 5 خطوات استنتاجية مرتبة منطقياً، بحيث كل خطوة تؤدي حتماً وبشكل بديهي للخطوة التالية.
2. كل خطوة لها: stepNumber, title (عنوان الخطوة), premise (الأساس الذي تبني عليه), targetProposition (الحقيقة أو الفكرة المستنتجة), estimatedMinutes (الزمن المتوقع دقيقة إلى 3 دقائق).
3. لا تشتت المتعلم بأي تفاصيل فرعية خارج مسار الوصول للهدف.
أخرج النتيجة كـ كائن JSON صالح حصراً بهذا الهيكل:
{
  "steps": [
    {
      "stepNumber": 1,
      "title": "عنوان الخطوة الأولى",
      "premise": "الأساس المعرفي",
      "targetProposition": "الحقيقة أو الاستنتاج المستهدف",
      "estimatedMinutes": 2
    }
  ],
  "totalSteps": 3,
  "overview": "مقدمة موجزة لخطة التدريس"
}`
        : `You are the Ruvren Socratic curriculum planner.
Your task: Build the Minimal Dependency Tree from the learner's diagnosed knowledge to the goal.
Rules:
1. Construct 3 to 5 logical steps, each a single reasoning derivation building on the previous.
2. Each step has: stepNumber, title, premise, targetProposition, estimatedMinutes.
3. Prune irrelevant detours; focus purely on the shortest derivation path.
Output strictly JSON matching this structure:
{
  "steps": [
    {
      "stepNumber": 1,
      "title": "Step Title",
      "premise": "Foundational premise",
      "targetProposition": "Target proposition to derive",
      "estimatedMinutes": 2
    }
  ],
  "totalSteps": 3,
  "overview": "Brief curriculum overview"
}`;

      const prompt = isAr
        ? `الموضوع: ${topic}\nالهدف المحدد: ${clarifiedGoal}\nإجابات المتعلم التشخيصية:\n${JSON.stringify(diagnostics, null, 2)}`
        : `Topic: ${topic}\nTarget Goal: ${clarifiedGoal}\nLearner Diagnostic Responses:\n${JSON.stringify(diagnostics, null, 2)}`;
      const result = await generateStudyContent({
        prompt,
        systemInstruction,
        schema: PlanResponseSchema,
        isJson: true,
        taskName: "tutor-plan",
        byok,
      });

      await consumeAiCredit(gate.userId, gate.isPro);
      return NextResponse.json({ ok: true, data: result.data, model: result.model });
    }

    if (action === "teach_step") {
      const stepNumber = body.stepNumber || 1;
      const stepTitle = body.stepTitle || "";
      const targetProposition = body.targetProposition || "";
      const previousStepsSummary = body.previousStepsSummary || "";
      const topic = body.topic || "";

      const systemInstruction = isAr
        ? `أنت معلم Ruvren المتخصص في التدريس التراكمي السقراطي خطوة بخطوة.
القاعدة الذهبية: خطوة استدلال واحدة في كل مرة (Single reasoning step).
القواعد:
1. اشرح هذه الخطوة فقط بأسلوب فائق الوضوح ومباشر بدون إطالة أو حشو (explanationMarkdown). اجعل الاستنتاج يبدو بديهياً ومنطقياً بناءً على ما سبقه.
2. استخدم التنسيق الأنيق (Markdown، نقاط، معادلات LaTeX إذا لزم الأمر).
3. الرسوم البصرية (Mermaid): إذا كان المفهوم يحتوي على علاقة سببية، تسلسل خطوات، أو دورة، ضمّن مخططاً انسيابياً بصيغة \`\`\`mermaid\nflowchart TD\n...\`\`\` داخل الشرح لترسيخ الفهم بصرياً.
4. أنهِ الخطوة بـ سؤال فحص فوري تفاعلي (checkQuestion): سؤال متعدد الاختيارات (options) من 3-4 خيارات، مع تحديد correctIndex (من 0 إلى n-1) وتلميح خفيف (hint).
أخرج النتيجة كـ JSON حصراً بهذا الهيكل:
{
  "stepNumber": ${stepNumber},
  "explanationMarkdown": "الشرح المباشر للخطوة...",
  "checkQuestion": {
    "question": "سؤال الفحص الفوري؟",
    "options": ["اختيار 1", "اختيار 2", "اختيار 3"],
    "correctIndex": 0,
    "hint": "تلميح لمساعدة المتعلم"
  }
}`
        : `You are the Ruvren Step-by-Step Socratic Teacher.
Golden Rule: Move ONE reasoning step at a time.
Rules:
1. Explain only this step in crisp, crystal-clear prose (explanationMarkdown). Make the proposition feel obviously true.
2. Visuals (Mermaid): If the concept involves causality, cycles, or relationships, embed a concise \`\`\`mermaid\nflowchart TD\n...\`\`\` diagram inside explanationMarkdown.
3. End with an interactive verification check (checkQuestion): question, 3-4 options, correctIndex, and a hint.
Output strictly JSON matching this structure:
{
  "stepNumber": ${stepNumber},
  "explanationMarkdown": "Direct explanation of this single step...",
  "checkQuestion": {
    "question": "Check question?",
    "options": ["Option 1", "Option 2", "Option 3"],
    "correctIndex": 0,
    "hint": "Hint"
  }
}`;

      const prompt = isAr
        ? `الموضوع العام: ${topic}\nالخطوة الحالية: #${stepNumber} - ${stepTitle}\nالاستنتاج المستهدف: ${targetProposition}\nسياق الخطوات السابقة: ${previousStepsSummary || "هذه هي الخطوة التأسيسية الأولى."}`
        : `Overall Topic: ${topic}\nCurrent Step: #${stepNumber} - ${stepTitle}\nTarget Proposition to understand: ${targetProposition}\nPrior Steps Context: ${previousStepsSummary || "This is the first foundational step."}`;
      const result = await generateStudyContent({
        prompt,
        systemInstruction,
        schema: TeachStepResponseSchema,
        isJson: true,
        taskName: "tutor-teach-step",
        byok,
      });

      await consumeAiCredit(gate.userId, gate.isPro);
      return NextResponse.json({ ok: true, data: result.data, model: result.model });
    }

    if (action === "evaluate_step") {
      const selectedIndex = body.selectedIndex ?? -1;
      const correctIndex = body.correctIndex ?? 0;
      const userThinking = (body.userThinking || "").trim();
      const explanationText = body.explanationText || "";
      const questionText = body.questionText || "";
      const options = body.options || [];

      const systemInstruction = isAr
        ? `أنت مقيّم الفهم في Ruvren.
مهمتك: تقييم إجابة المتعلم وتفكيره بصوت عالٍ (Think Out Loud).
عقيدة Ruvren التعليمية: "لا تبنِ فوق أساس متصدع (Never build on a cracked foundation). أي سوء فهم يجب إصلاحه فوراً في موضعه قبل الانتقال للخطوة التالية".
القواعد:
1. إذا كانت الإجابة صحيحة وتفكيره سليم: اشكره وأكد على سلامة استنتاجه وضع canProceed: true و isCorrect: true.
2. إذا كانت الإجابة خاطئة أو أظهر تفكيره شكاً أو التباساً:
   - حلل الخطأ الفكري أو سوء الفهم (misconceptionAnalysis).
   - قدّم تصحيحاً فورياً واضحاً يشرح لماذا الخيار الصحيح هو الصواب (repairedExplanation).
   - ضع canProceed: true بعد التوضيح (أو false إذا كان يحتاج إعادة التفكير).
   - feedback: رد دافئ ومعلمي مشجع.
أخرج النتيجة كـ JSON حصراً بهذا الهيكل:
{
  "isCorrect": true,
  "feedback": "ملاحظاتك للمتعلم",
  "misconceptionAnalysis": "تحليل أي لبس فكري",
  "repairedExplanation": "الشرح المصحح إذا لزم",
  "canProceed": true
}`
        : `You are the Ruvren Reasoning Evaluator.
Evaluate both the learner's chosen option and their 'Think Out Loud' explanation.
Doctrine: Never build on a cracked foundation. If there's any misconception, repair it immediately in-place.
Output strictly JSON matching this structure:
{
  "isCorrect": true,
  "feedback": "Encouraging feedback",
  "misconceptionAnalysis": "Analysis if misconception exists",
  "repairedExplanation": "Clarification if needed",
  "canProceed": true
}`;

      const prompt = isAr
        ? `السؤال: ${questionText}\nالخيارات: ${JSON.stringify(options)}\nالفهرس المختار: ${selectedIndex}\nالفهرس الصحيح: ${correctIndex}\nتفسير المتعلم: "${userThinking || "لم يكتب تفسيراً"}"\nمحتوى الخطوة: ${explanationText.slice(0, 800)}`
        : `Question: ${questionText}\nOptions: ${JSON.stringify(options)}\nSelected Index: ${selectedIndex}\nCorrect Index: ${correctIndex}\nLearner Think-Out-Loud: "${userThinking || "No written thinking provided"}"\nStep Content: ${explanationText.slice(0, 800)}`;
      const result = await generateStudyContent({
        prompt,
        systemInstruction,
        schema: EvaluateStepResponseSchema,
        isJson: true,
        taskName: "tutor-eval-step",
        byok,
      });

      await consumeAiCredit(gate.userId, gate.isPro);
      return NextResponse.json({ ok: true, data: result.data, model: result.model });
    }

    if (action === "side_question") {
      const currentStepContext = body.currentStepContext || "";
      const sideQuestion = (body.sideQuestion || "").trim();
      if (!sideQuestion) {
        return NextResponse.json({ ok: false, error: "EMPTY_QUESTION", message: "Question cannot be empty." }, { status: 400 });
      }

      const systemInstruction = isAr
        ? `أنت رفيق الأسئلة الجانبية في Ruvren.
المتعلم يستفسر عن نقطة أو مصطلح أثناء الدرس.
القواعد الصارمة:
- أجب في 1 إلى 2 جملة دقيقة ومباشرة فقط!
- لا تلقِ محاضرة ولا تشتت المتعلم.
- اعتمد تماماً على سياق الخطوة الحالية.
أخرج النتيجة بصيغة JSON: {"answer": "..."}`
        : `You are the Ruvren Side Question Companion.
Rule: Answer in 1 to 2 crisp, focused sentences based strictly on the current step context. Do not lecture.
Output JSON: {"answer": "..."}`;

      const prompt = isAr
        ? `سياق الخطوة الحالية:\n${currentStepContext.slice(0, 1500)}\nسؤال المتعلم الجانبي: "${sideQuestion}"`
        : `Current Step Context:\n${currentStepContext.slice(0, 1500)}\nLearner Side Question: "${sideQuestion}"`;
      const result = await generateStudyContent({
        prompt,
        systemInstruction,
        schema: SideQuestionResponseSchema,
        isJson: true,
        taskName: "tutor-side-question",
        byok,
      });

      await consumeAiCredit(gate.userId, gate.isPro);
      return NextResponse.json({ ok: true, data: result.data, model: result.model });
    }

    if (action === "export_cards") {
      const topic = body.topic || "Socratic Study Session";
      const steps = body.steps || [];

      const systemInstruction = isAr
        ? `أنت مصمم بطاقات الاستذكار المبنية على المفاهيم في منصة Ruvren.
حول المفاهيم والاستنتاجات التي تعلمها المستخدم إلى بطاقات استذكار قوية ومحكمة للتكرار المتباعد FSRS.
القواعد:
- ركز على بطاقات تتطلب استدعاء نشط (Active Recall).
- السؤال واضح ودقيق والمفهوم المستنتج في الإجابة.
- ولد من 3 إلى 6 بطاقات ممتازة.
أخرج النتيجة بصيغة JSON فقط.`
        : `You are the Ruvren Proposition Flashcard Generator.
Convert the completed session propositions into high-yield active recall flashcards for FSRS spaced repetition.
Output strictly valid JSON.`;

      const prompt = isAr
        ? `الموضوع: ${topic}\nالاستنتاجات والخطوات المتعلّمة:\n${JSON.stringify(steps, null, 2)}`
        : `Topic: ${topic}\nLearned Propositions and Steps:\n${JSON.stringify(steps, null, 2)}`;
      const result = await generateStudyContent({
        prompt,
        systemInstruction,
        schema: ExportCardsResponseSchema,
        isJson: true,
        taskName: "tutor-export-cards",
        byok,
      });

      await consumeAiCredit(gate.userId, gate.isPro);
      return NextResponse.json({ ok: true, data: result.data, model: result.model });
    }

    return NextResponse.json({ ok: false, error: "UNKNOWN_ACTION", message: `Unknown action: ${action}` }, { status: 400 });
  } catch (err: unknown) {
    if (err instanceof GatewayError) {
      return NextResponse.json(
        { ok: false, error: err.code, message: err.message, providerErrors: err.providerErrors },
        { status: err.code === "RATE_LIMIT" ? 429 : 502 }
      );
    }
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR", message: msg }, { status: 500 });
  }
}
