"use client";
import { TutorView } from "./_tutor-view";
import { useState, useEffect, useRef, useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Sparkles,
  Send,
  Paperclip,
  Key,
  AlertCircle,
  RotateCcw,
  Layers,
  ExternalLink,
  Bot,
  User,
  Check,
  FileText,
  X,
  Compass,
  History,
} from "lucide-react";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { getBYOKConfig, getBYOKHeaders, isBYOKConfigured, BYOK_PROVIDERS } from "@/lib/byok";
import { Markdown } from "@/components/markdown";
import { useLiveData } from "@/lib/use-live-data";
import { getSubjects, getTopics, createFlashcard } from "@/app/actions";
import { createNote } from "@/lib/data/notes";
import { getDexieSetting, setDexieSetting } from "@/lib/dexie-storage";
import { db, type FlashcardRec, type BundleRec } from "@/lib/db";
import { HistoryDrawer, RoadmapSidebar } from "./tutor-sidebars";
import { LibraryPopover } from "./tutor-library-popover";
import { TutorSkeleton } from "./tutor-skeleton";
import { createWelcomeMessage, emptySubscribe, nextTutorId } from "./tutor-utils";
import type { ChatMessage, DiagnosticQuestion, GeneratedCard, SavedTutorSession, StepCheck, StepEvaluation, StepPlan } from "./tutor-types";
// ─── Socratic Tutor Client Component ─────────────────────────────────
export default function TutorClient() {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const lang = useAppStore((s) => s.lang);
  const isAr = lang === "ar";
  // Subjects & Topics from Dexie
  const subjects = useLiveData(getSubjects) ?? [];
  const [selectedSubjectId] = useState("");
  const [selectedTopicId] = useState("");
  const topics = useLiveData(
    () => (selectedSubjectId ? getTopics(selectedSubjectId) : Promise.resolve([])),
    [selectedSubjectId]
  ) ?? [];
  // Available user notes, flashcards, and decks from Dexie
  const allNotes = useLiveData(() => db.notes.toArray(), []) ?? [];
  const allCards = useLiveData(() => db.flashcards.toArray(), []) ?? [];
  const allBundles = useLiveData(() => db.bundles.toArray(), []) ?? [];
  // Library insertion popover state
  const [libraryMenuOpen, setLibraryMenuOpen] = useState(false);
  const [libraryTab, setLibraryTab] = useState<"notes" | "cards" | "bundles">("notes");
  const [librarySearch, setLibrarySearch] = useState("");
  const libraryMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (libraryMenuRef.current && !libraryMenuRef.current.contains(e.target as Node)) {
        setLibraryMenuOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setLibraryMenuOpen(false);
      }
    }
    if (libraryMenuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
      return () => {
        document.removeEventListener("mousedown", handleClickOutside);
        document.removeEventListener("keydown", handleKeyDown);
      };
    }
  }, [libraryMenuOpen]);
  // BYOK Status
  const byokConfig = useMemo(() => (mounted ? getBYOKConfig() : null), [mounted]);
  // Socratic Session Lifecycle State
  const [sessionPhase, setSessionPhase] = useState<"init" | "probing" | "teaching" | "completed">("init");
  const [topic, setTopic] = useState("");
  const [clarifiedGoal, setClarifiedGoal] = useState("");
  const [planSteps, setPlanSteps] = useState<StepPlan[]>([]);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  // Chat conversation
  const [messages, setMessages] = useState<ChatMessage[]>(() => [createWelcomeMessage(isAr)]);
  const [inputText, setInputText] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // Sources & attachments
  const [attachedSources, setAttachedSources] = useState("");
  const [attachedFilesList, setAttachedFilesList] = useState<string[]>([]);
  const [readingFile, setReadingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Current step state
  const [currentStepExplanation, setCurrentStepExplanation] = useState("");
  const [currentStepCheck, setCurrentStepCheck] = useState<StepCheck | null>(null);
  const [stepAwaitingAnswer, setStepAwaitingAnswer] = useState(false);
  // Probing diagnostics state
  const [pendingDiagnostics, setPendingDiagnostics] = useState<DiagnosticQuestion[]>([]);
  const [currentDiagnosticIdx, setCurrentDiagnosticIdx] = useState(0);
  const [diagnosticResponses, setDiagnosticResponses] = useState<Array<{ question: string; answer: string; thinking?: string }>>([]);
  // Final cards saving
  const [isSavingCards, setIsSavingCards] = useState(false);
  const [savedCount, setSavedCount] = useState<number | null>(null);
  // Session Persistence & History (Feature 1)
  const [activeSessionId, setActiveSessionId] = useState<string>(() => "session_" + Date.now());
  const [savedSessions, setSavedSessions] = useState<SavedTutorSession[]>([]);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  // Note Export (Feature 2)
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [savedNoteId, setSavedNoteId] = useState<string | null>(null);
  // Load saved sessions from Dexie on mount
  useEffect(() => {
    getDexieSetting<SavedTutorSession[]>("ruvren:tutor:sessions", []).then((list) => {
      if (list && Array.isArray(list)) {
        setSavedSessions(list);
      }
    });
  }, []);
  // UI layout
  const [roadmapDrawerOpen, setRoadmapDrawerOpen] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // Auto-save session debounced to Dexie
  useEffect(() => {
    if (!mounted) return;
    if (!topic && messages.length <= 1) return;
    const timer = setTimeout(async () => {
      try {
        const sessionToSave: SavedTutorSession = {
          id: activeSessionId,
          title: topic || (isAr ? "جلسة استيعاب" : "Socratic Session"),
          topic,
          clarifiedGoal,
          sessionPhase,
          currentStepIndex,
          planSteps,
          messages: messages.map((m) => ({
            ...m,
            timestamp: m.timestamp instanceof Date ? m.timestamp.toISOString() : m.timestamp,
          })),
          attachedFilesList,
          attachedSources,
          currentStepExplanation,
          currentStepCheck,
          stepAwaitingAnswer,
          pendingDiagnostics,
          currentDiagnosticIdx,
          diagnosticResponses,
          savedCount,
          updatedAt: Date.now(),
        };
        const existing = await getDexieSetting<SavedTutorSession[]>("ruvren:tutor:sessions", []);
        const list = Array.isArray(existing) ? existing : [];
        const idx = list.findIndex((s) => s.id === activeSessionId);
        let updated: SavedTutorSession[];
        if (idx >= 0) {
          updated = [...list];
          updated[idx] = sessionToSave;
        } else {
          updated = [sessionToSave, ...list];
        }
        await setDexieSetting("ruvren:tutor:sessions", updated);
        setSavedSessions(updated);
      } catch (e) {
        console.warn("Failed to auto-save tutor session:", e);
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [
    activeSessionId,
    topic,
    clarifiedGoal,
    sessionPhase,
    currentStepIndex,
    planSteps,
    messages,
    attachedFilesList,
    attachedSources,
    currentStepExplanation,
    currentStepCheck,
    stepAwaitingAnswer,
    pendingDiagnostics,
    currentDiagnosticIdx,
    diagnosticResponses,
    savedCount,
    mounted,
    isAr,
  ]);
  // Auto-scroll chat to bottom
  const scrollToBottom = (behavior: ScrollBehavior = "smooth") => {
    messagesEndRef.current?.scrollIntoView({ behavior });
  };
  useEffect(() => {
    if (messages.every((message) => message.id === "welcome")) return;
    scrollToBottom();
  }, [messages, isTyping]);
  // ─── File Upload & Notes Handlers ──────────────────────────────────
  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setReadingFile(true);
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        const header = `--- [Source File: ${file.name}] ---\n`;
        setAttachedSources((prev) => (prev ? `${prev}\n\n${header}${content}` : `${header}${content}`));
        setAttachedFilesList((prev) => [...prev, file.name]);
        // Add a message indicating the file was attached
        setMessages((prev) => [
          ...prev,
          {
            id: Math.random().toString(),
            sender: "user",
            text: isAr
              ? `📎 قمت بإرفاق ملف المرجع: **${file.name}** (${(file.size / 1024).toFixed(1)} KB)`
              : `📎 Attached reference source: **${file.name}** (${(file.size / 1024).toFixed(1)} KB)`,
            timestamp: new Date(),
            attachedFileName: file.name,
          },
        ]);
      }
      setReadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    };
    reader.onerror = () => {
      setErrorMsg(isAr ? "تعذر قراءة الملف." : "Failed to read file.");
      setReadingFile(false);
    };
    reader.readAsText(file);
  }
  function handleInsertNote(noteId: string) {
    const n = allNotes.find((note) => note.id === noteId);
    if (!n) return;
    const header = `--- [Note: ${n.title}] ---\n`;
    const body = n.content || "";
    setAttachedSources((prev) => (prev ? `${prev}\n\n${header}${body}` : `${header}${body}`));
    setAttachedFilesList((prev) => [...prev, `${isAr ? "ملاحظة: " : "Note: "}${n.title}`]);
    setMessages((prev) => [
      ...prev,
      {
        id: Math.random().toString(),
        sender: "user",
        text: isAr ? `📑 تم إدراج ملخص من ملاحظاتك: **${n.title}**` : `📑 Inserted saved note: **${n.title}**`,
        timestamp: new Date(),
        attachedFileName: n.title,
      },
    ]);
  }
  function handleInsertFlashcard(card: FlashcardRec) {
    const header = `--- [Flashcard: ${card.front}] ---\n`;
    const body = `Q: ${card.front}\nA: ${card.back}${card.frontDescription ? `\nDetails: ${card.frontDescription}` : ""}`;
    setAttachedSources((prev) => (prev ? `${prev}\n\n${header}${body}` : `${header}${body}`));
    const shortTitle = card.front.length > 25 ? `${card.front.slice(0, 25)}...` : card.front;
    setAttachedFilesList((prev) => [...prev, `${isAr ? "بطاقة: " : "Card: "}${shortTitle}`]);
    setMessages((prev) => [
      ...prev,
      {
        id: Math.random().toString(),
        sender: "user",
        text: isAr
          ? `🗂️ تم إدراج بطاقة استذكار:\n**السؤال:** ${card.front}\n**الإجابة:** ${card.back}`
          : `🗂️ Inserted flashcard:\n**Front:** ${card.front}\n**Back:** ${card.back}`,
        timestamp: new Date(),
        attachedFileName: card.front,
      },
    ]);
  }
  function handleInsertDeck(bundle: BundleRec, cardsInBundle: FlashcardRec[]) {
    if (cardsInBundle.length === 0) return;
    const header = `--- [Deck: ${bundle.name} (${cardsInBundle.length} cards)] ---\n`;
    const cardsBody = cardsInBundle
      .map((c, i) => `[Card ${i + 1}] Q: ${c.front} | A: ${c.back}`)
      .join("\n");
    setAttachedSources((prev) => (prev ? `${prev}\n\n${header}${cardsBody}` : `${header}${cardsBody}`));
    setAttachedFilesList((prev) => [...prev, `${isAr ? "مجموعة: " : "Deck: "}${bundle.name}`]);
    setMessages((prev) => [
      ...prev,
      {
        id: Math.random().toString(),
        sender: "user",
        text: isAr
          ? `📦 تم إدراج مجموعة بطاقات كاملة: **${bundle.name}** (${cardsInBundle.length} بطاقة)`
          : `📦 Inserted flashcard deck: **${bundle.name}** (${cardsInBundle.length} cards)`,
        timestamp: new Date(),
        attachedFileName: bundle.name,
      },
    ]);
  }
  // ─── Core Socratic Engine Flow ─────────────────────────────────────
  // Send a message or trigger next action
  async function handleSendMessage(overrideText?: string, selectedChip?: string) {
    const userText = (overrideText ?? inputText).trim();
    if (!userText && !selectedChip) return;
    setErrorMsg(null);
    // Enforce BYOK key / provider configuration requirement
    if (!isBYOKConfigured(byokConfig)) {
      setErrorMsg(
        isAr
          ? "أضف مفتاح مزوّد الذكاء الاصطناعي من الإعدادات لبدء المحادثة. سؤالك ما زال محفوظًا في حقل الكتابة."
          : "Connect your AI provider in Settings to start the conversation. Your question is still in the composer."
      );
      return;
    }
    const currentMsgText = selectedChip ? `${userText ? `${userText} (الخيار: ${selectedChip})` : selectedChip}` : userText;
    setInputText("");
    // Push User message
    const userMsgId = nextTutorId();
    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        sender: "user",
        text: currentMsgText,
        selectedOption: selectedChip,
        timestamp: new Date(),
      },
    ]);
    setIsTyping(true);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        ...getBYOKHeaders(),
      };
      // ─── PHASE 1: INIT -> PROBING ─────────────────────────────────
      if (sessionPhase === "init") {
        const targetTopic =
          userText ||
          (topics.find((t) => t.id === selectedTopicId)?.name ?? "") ||
          (subjects.find((s) => s.id === selectedSubjectId)?.name ?? "") ||
          (attachedFilesList.length > 0 ? attachedFilesList[0] : "") ||
          (isAr ? "موضوع عام" : "General Topic");
        setTopic(targetTopic);
        const res = await fetch("/api/ai/tutor", {
          method: "POST",
          headers,
          body: JSON.stringify({
            action: "probe",
            topic: targetTopic,
            notes: attachedSources,
            lang,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.ok) throw new Error(json.message || "Failed to start probe session");
        const goal = json.data.clarifiedGoal;
        const diagnostics: DiagnosticQuestion[] = json.data.diagnosticQuestions || [];
        const overviewNote = json.data.overviewNote || "";
        setClarifiedGoal(goal);
        setPendingDiagnostics(diagnostics);
        setCurrentDiagnosticIdx(0);
        setSessionPhase("probing");
        const firstQ = diagnostics[0];
        let tutorText = `🎯 **الهدف المنشود:** ${goal}\n\n`;
        if (overviewNote) tutorText += `${overviewNote}\n\n`;
        tutorText += `### السؤال التشخيصي الأول:\n**${firstQ.question}**\n\n*${firstQ.purpose || (isAr ? "لفحص نقطة البداية الدقيقة" : "To discover where your knowledge begins")}*`;
        setMessages((prev) => [
          ...prev,
          {
            id: Math.random().toString(),
            sender: "tutor",
            text: tutorText,
            options: firstQ.options && firstQ.options.length > 0 ? firstQ.options : undefined,
            isDiagnostic: true,
            timestamp: new Date(),
          },
        ]);
        return;
      }
      // ─── PHASE 2: PROBING QUESTIONS -> PLAN MINIMAL TREE ──────────
      if (sessionPhase === "probing") {
        const isRetry = currentMsgText.includes("إعادة المحاولة") || currentMsgText.includes("Retry");
        let updatedResponses = [...diagnosticResponses];
        if (!isRetry) {
          const curQ = pendingDiagnostics[currentDiagnosticIdx];
          if (curQ) {
            updatedResponses = [
              ...diagnosticResponses,
              { question: curQ.question, answer: currentMsgText },
            ];
            setDiagnosticResponses(updatedResponses);
          }
        }
        const nextIdx = isRetry ? currentDiagnosticIdx : currentDiagnosticIdx + 1;
        if (!isRetry && nextIdx < pendingDiagnostics.length) {
          // Ask next diagnostic question
          setCurrentDiagnosticIdx(nextIdx);
          const nextQ = pendingDiagnostics[nextIdx];
          setMessages((prev) => [
            ...prev,
            {
              id: Math.random().toString(),
              sender: "tutor",
              text: `### السؤال التشخيصي (${nextIdx + 1}/${pendingDiagnostics.length}):\n**${nextQ.question}**\n\n*${nextQ.purpose || ""}*`,
              options: nextQ.options && nextQ.options.length > 0 ? nextQ.options : undefined,
              isDiagnostic: true,
              timestamp: new Date(),
            },
          ]);
          return;
        }
        // All diagnostics answered -> Generate Minimal Tree Plan
        const planRes = await fetch("/api/ai/tutor", {
          method: "POST",
          headers,
          body: JSON.stringify({
            action: "plan",
            topic,
            clarifiedGoal,
            diagnostics: updatedResponses,
            lang,
          }),
        });
        const planJson = await planRes.json();
        if (!planRes.ok || !planJson.ok) throw new Error(planJson.message || "Failed to generate plan");
        const steps: StepPlan[] = planJson.data.steps || [];
        setPlanSteps(steps);
        setCurrentStepIndex(0);
        setSessionPhase("teaching");
        // Present Plan & automatically start Step 1
        let planIntro = isAr
          ? ` ممتاز! بناءً على تشخيص فهمك، قمت ببناء **شجرة الاستيعاب الدنيا** (${steps.length} خطوات مباشرة للوصول للهدف):\n\n`
          : ` Great! Based on your boundary diagnosis, I have built the **Minimal Derivation Tree** (${steps.length} steps):\n\n`;
        steps.forEach((s) => {
          planIntro += `* **الخطوة ${s.stepNumber}:** ${s.title} — *${s.targetProposition}*\n`;
        });
        planIntro += `\n---\n\n### 🚀 الخطوة 1: ${steps[0]?.title || ""}`;
        // Fetch Step 1 Teaching content
        const teachRes = await fetch("/api/ai/tutor", {
          method: "POST",
          headers,
          body: JSON.stringify({
            action: "teach_step",
            stepNumber: 1,
            stepTitle: steps[0]?.title,
            targetProposition: steps[0]?.targetProposition,
            previousStepsSummary: "Foundational opening step.",
            topic,
            lang,
          }),
        });
        const teachJson = await teachRes.json();
        if (!teachRes.ok || !teachJson.ok) throw new Error(teachJson.message || "Failed to load first step");
        const stepData = teachJson.data;
        setCurrentStepExplanation(stepData.explanationMarkdown);
        setCurrentStepCheck(stepData.checkQuestion);
        setStepAwaitingAnswer(true);
        const checkQ: StepCheck = stepData.checkQuestion;
        const fullStepText = `${planIntro}\n\n${stepData.explanationMarkdown}\n\n---\n\n**❓ فحص الاستيعاب الفوري:**\n**${checkQ.question}**\n*(اختر الإجابة أو اكتب سبب استنتاجك للتفكير بصوت عالٍ)*`;
        setMessages((prev) => [
          ...prev,
          {
            id: Math.random().toString(),
            sender: "tutor",
            text: fullStepText,
            options: checkQ.options,
            correctOptionIndex: checkQ.correctIndex,
            isCheckQuestion: true,
            stepNumber: 1,
            stepTitle: steps[0]?.title,
            timestamp: new Date(),
          },
        ]);
        return;
      }
      // ─── PHASE 3: TEACHING STEPS & CHECK QUESTIONS ────────────────
      if (sessionPhase === "teaching") {
        // If student is answering the verification question:
        if (stepAwaitingAnswer && currentStepCheck) {
          const selectedIdx = selectedChip
            ? currentStepCheck.options.indexOf(selectedChip)
            : -1;
          const evalRes = await fetch("/api/ai/tutor", {
            method: "POST",
            headers,
            body: JSON.stringify({
              action: "evaluate_step",
              selectedIndex: selectedIdx,
              correctIndex: currentStepCheck.correctIndex,
              userThinking: currentMsgText,
              explanationText: currentStepExplanation,
              questionText: currentStepCheck.question,
              options: currentStepCheck.options,
              lang,
            }),
          });
          const evalJson = await evalRes.json();
          if (!evalRes.ok || !evalJson.ok) throw new Error(evalJson.message || "Failed to evaluate answer");
          const evaluation: StepEvaluation = evalJson.data;
          let evalReply = evaluation.isCorrect
            ? `🎯 **${isAr ? "استنتاج صحيح وتفكير سليم!" : "Correct Reasoning!"}**\n\n${evaluation.feedback}`
            : `⚠️ **${isAr ? "تصحيح الفهم فوراً:" : "In-Place Misconception Repair:"}**\n\n${evaluation.feedback}`;
          if (evaluation.repairedExplanation) {
            evalReply += `\n\n> 💡 **${isAr ? "التوضيح المصحح:" : "Clarification:"}**\n${evaluation.repairedExplanation}`;
          }
          // Push evaluation message
          setMessages((prev) => [
            ...prev,
            {
              id: Math.random().toString(),
              sender: "tutor",
              text: evalReply,
              evaluation,
              timestamp: new Date(),
            },
          ]);
          // If can proceed -> advance to next step or complete
          if (evaluation.canProceed) {
            setStepAwaitingAnswer(false);
            const nextStepIdx = currentStepIndex + 1;
            if (nextStepIdx < planSteps.length) {
              setCurrentStepIndex(nextStepIdx);
              const nextStep = planSteps[nextStepIdx];
              // Fetch next step explanation
              const prevStepsSummary = planSteps
                .slice(0, nextStepIdx)
                .map((s) => `Step ${s.stepNumber} (${s.title}): ${s.targetProposition}`)
                .join("; ");
              const nextTeachRes = await fetch("/api/ai/tutor", {
                method: "POST",
                headers,
                body: JSON.stringify({
                  action: "teach_step",
                  stepNumber: nextStep.stepNumber,
                  stepTitle: nextStep.title,
                  targetProposition: nextStep.targetProposition,
                  previousStepsSummary: prevStepsSummary,
                  topic,
                  lang,
                }),
              });
              const nextTeachJson = await nextTeachRes.json();
              if (nextTeachJson.ok) {
                const nextStepData = nextTeachJson.data;
                setCurrentStepExplanation(nextStepData.explanationMarkdown);
                setCurrentStepCheck(nextStepData.checkQuestion);
                setStepAwaitingAnswer(true);
                const nextCheck: StepCheck = nextStepData.checkQuestion;
                const nextStepText = `### 🚀 الخطوة ${nextStep.stepNumber}: ${nextStep.title}\n\n${nextStepData.explanationMarkdown}\n\n---\n\n**❓ فحص الاستيعاب الفوري:**\n**${nextCheck.question}**`;
                setMessages((prev) => [
                  ...prev,
                  {
                    id: Math.random().toString(),
                    sender: "tutor",
                    text: nextStepText,
                    options: nextCheck.options,
                    correctOptionIndex: nextCheck.correctIndex,
                    isCheckQuestion: true,
                    stepNumber: nextStep.stepNumber,
                    stepTitle: nextStep.title,
                    timestamp: new Date(),
                  },
                ]);
              }
              return;
            } else {
              // ALL STEPS MASTERED -> Export Flashcards
              setSessionPhase("completed");
              const cardsRes = await fetch("/api/ai/tutor", {
                method: "POST",
                headers,
                body: JSON.stringify({
                  action: "export_cards",
                  topic,
                  steps: planSteps.map((s) => ({ title: s.title, proposition: s.targetProposition })),
                  lang,
                }),
              });
              const cardsJson = await cardsRes.json();
              const finalCards: GeneratedCard[] = cardsJson.ok ? cardsJson.data.cards || [] : [];
              const completeText = isAr
                ? `🎉 **رائع جداً! تم استيعاب جميع خطوات المنهج بنجاح.**\n\nلقد قمت بتحويل هذا الفهم الاستنتاجي إلى **${finalCards.length} بطاقات استذكار نشطة** جاهزة للحفظ في مادتك لمراجعتها عبر التكرار المتباعد (FSRS).`
                : `🎉 **Brilliant! All derivation steps mastered.**\n\nI have solidified this into **${finalCards.length} high-yield active recall flashcards** ready to save to your decks for FSRS spaced repetition.`;
              setMessages((prev) => [
                ...prev,
                {
                  id: Math.random().toString(),
                  sender: "tutor",
                  text: completeText,
                  generatedCards: finalCards,
                  timestamp: new Date(),
                },
              ]);
              return;
            }
          }
        } else {
          // Freeform side question during teaching:
          const currentStep = planSteps[currentStepIndex];
          const context = `Step ${currentStep?.stepNumber || 1}: ${currentStep?.title || ""}\n${currentStepExplanation}`;
          const sideRes = await fetch("/api/ai/tutor", {
            method: "POST",
            headers,
            body: JSON.stringify({
              action: "side_question",
              sideQuestion: currentMsgText,
              currentStepContext: context,
              lang,
            }),
          });
          const sideJson = await sideRes.json();
          if (sideJson.ok && sideJson.data?.answer) {
            setMessages((prev) => [
              ...prev,
              {
                id: Math.random().toString(),
                sender: "tutor",
                text: `💬 **${isAr ? "إجابة جانبية سريعة:" : "Quick Side Note:"}**\n${sideJson.data.answer}\n\n*${isAr ? "والآن لنكمل فحص الخطوة الحالية:" : "Now let's return to our current step check:"}*`,
                options: currentStepCheck?.options,
                isCheckQuestion: true,
                timestamp: new Date(),
              },
            ]);
          }
          return;
        }
      }
      // ─── PHASE 4: COMPLETED -> Open discussion ─────────────────────
      if (sessionPhase === "completed") {
        const sideRes = await fetch("/api/ai/tutor", {
          method: "POST",
          headers,
          body: JSON.stringify({
            action: "side_question",
            sideQuestion: currentMsgText,
            currentStepContext: `Completed topic: ${topic}. Clarified goal: ${clarifiedGoal}`,
            lang,
          }),
        });
        const sideJson = await sideRes.json();
        setMessages((prev) => [
          ...prev,
          {
            id: Math.random().toString(),
            sender: "tutor",
            text: sideJson.ok && sideJson.data?.answer ? sideJson.data.answer : "أحسنت! هل تود استيعاب موضوع آخر؟",
            timestamp: new Date(),
          },
        ]);
      }
    } catch (err: unknown) {
      const msg = (err as Error).message || (isAr ? "حدث خطأ غير متوقع." : "An unexpected error occurred.");
      setErrorMsg(msg);
      setMessages((prev) => [
        ...prev,
        {
          id: Math.random().toString(),
          sender: "tutor",
          text: `⚠️ **${isAr ? "خطأ في الاتصال" : "Connection Glitch"}:** ${msg}\n\n${
            isAr
              ? "تعذر الاتصال بالخادم مؤقتاً، اضغط على زر إعادة المحاولة لمتابعة الجلسة:"
              : "Temporary connection error. Click retry to resume:"
          }`,
          options: [isAr ? "🔄 إعادة المحاولة" : "🔄 Retry"],
          timestamp: new Date(),
        },
      ]);
    } finally {
      setIsTyping(false);
    }
  }
  // Save generated cards to Dexie
  async function handleSaveCardsToDeck(cards: GeneratedCard[]) {
    if (!cards || cards.length === 0 || isSavingCards) return;
    setIsSavingCards(true);
    try {
      let effectiveTopicId = selectedTopicId;
      if (!effectiveTopicId) {
        if (topics.length > 0) {
          effectiveTopicId = topics[0].id;
        } else {
          const firstDbTopic = await db.topics.toCollection().first();
          if (firstDbTopic) {
            effectiveTopicId = firstDbTopic.id;
          } else {
            const firstSubject = await db.subjects.toCollection().first();
            let subjectId = firstSubject?.id;
            if (!subjectId) {
              subjectId = "general";
              await db.subjects.add({
                id: subjectId,
                name: "General",
                color: "blue",
                icon: "BookOpen",
                createdAt: new Date(),
                updatedAt: new Date(),
              });
            }
            effectiveTopicId = "socratic-tutor";
            await db.topics.add({
              id: effectiveTopicId,
              subjectId,
              name: "Socratic Sessions",
              order: 0,
              createdAt: new Date(),
              updatedAt: new Date(),
            });
          }
        }
      }
      let count = 0;
      for (const c of cards) {
        await createFlashcard({
          front: c.front,
          back: c.back,
          subjectId: selectedSubjectId !== "general" ? selectedSubjectId || undefined : undefined,
          topicId: effectiveTopicId,
          kind: c.kind || "basic",
          choices: c.choices || [],
        });
        count++;
      }
      setSavedCount(count);
    } catch (e) {
      console.error("Save cards error:", e);
    } finally {
      setIsSavingCards(false);
    }
  }
  // Resume a past session
  function handleResumeSession(session: SavedTutorSession) {
    setActiveSessionId(session.id);
    setTopic(session.topic || "");
    setClarifiedGoal(session.clarifiedGoal || "");
    setSessionPhase(session.sessionPhase || "init");
    setPlanSteps(session.planSteps || []);
    setCurrentStepIndex(session.currentStepIndex || 0);
    setAttachedFilesList(session.attachedFilesList || []);
    setAttachedSources(session.attachedSources || "");
    setCurrentStepExplanation(session.currentStepExplanation || "");
    setCurrentStepCheck(session.currentStepCheck || null);
    setStepAwaitingAnswer(session.stepAwaitingAnswer || false);
    setPendingDiagnostics(session.pendingDiagnostics || []);
    setCurrentDiagnosticIdx(session.currentDiagnosticIdx || 0);
    setDiagnosticResponses(session.diagnosticResponses || []);
    setSavedCount(session.savedCount ?? null);
    setSavedNoteId(null);
    setErrorMsg(null);
    const parsedMessages: ChatMessage[] = (session.messages || []).map((m) => ({
      ...m,
      timestamp: new Date(m.timestamp),
    }));
    setMessages(parsedMessages);
    setHistoryDrawerOpen(false);
  }
  // Delete a saved session
  async function handleDeleteSession(idToDelete: string, e: React.MouseEvent) {
    e.stopPropagation();
    const updated = savedSessions.filter((s) => s.id !== idToDelete);
    setSavedSessions(updated);
    await setDexieSetting("ruvren:tutor:sessions", updated);
    if (activeSessionId === idToDelete) {
      handleResetSession();
    }
  }
  // Export current session as note in library (Feature 2)
  async function handleSaveSessionAsNote() {
    if (isSavingNote) return;
    setIsSavingNote(true);
    try {
      const summaryLines: string[] = [];
      const sessionTitle = topic.trim() || (isAr ? "جلسة استيعاب سقراطية" : "Socratic Session");
      summaryLines.push(`# ${sessionTitle}\n`);
      if (clarifiedGoal) {
        summaryLines.push(`**${isAr ? "🎯 الهدف الأساسي المنشود:" : "🎯 Target Goal:"}** ${clarifiedGoal}\n`);
      }
      if (planSteps.length > 0) {
        summaryLines.push(`## ${isAr ? "🌳 شجرة الاستيعاب وخطوات المنهج" : "🌳 Derivation Tree Steps"}`);
        planSteps.forEach((s) => {
          summaryLines.push(`- **${isAr ? "الخطوة" : "Step"} ${s.stepNumber}: ${s.title}**\n  *${s.targetProposition}*`);
        });
        summaryLines.push("");
      }
      const tutorMsgs = messages.filter(
        (m) => m.sender === "tutor" && m.id !== "welcome" && !m.id.startsWith("error-")
      );
      if (tutorMsgs.length > 0) {
        summaryLines.push(`## ${isAr ? "💡 ملخص الشرح والحوار السقراطي" : "💡 Key Explanations & Dialogue"}`);
        tutorMsgs.forEach((m) => {
          if (m.text && !m.generatedCards) {
            summaryLines.push(m.text);
            summaryLines.push("\n---\n");
          }
        });
      }
      const lastWithCards = messages.find((m) => m.generatedCards && m.generatedCards.length > 0);
      if (lastWithCards?.generatedCards && lastWithCards.generatedCards.length > 0) {
        summaryLines.push(`## ${isAr ? "🗂️ بطاقات الاستذكار النشطة المستنتجة" : "🗂️ Synthesized Flashcards"}`);
        lastWithCards.generatedCards.forEach((c, i) => {
          summaryLines.push(`**${i + 1}. ${c.front}**\n- ${isAr ? "الإجابة" : "Answer"}: ${c.back}`);
        });
        summaryLines.push("");
      }
      summaryLines.push(`\n*${isAr ? "تم حفظ هذه الملاحظة تلقائياً من جلسة المعلم السقراطي في رُفرن." : "Generated automatically from Ruvren Socratic Tutor."}*`);
      const note = await createNote({
        topicId: selectedTopicId || undefined,
        title: `${isAr ? "ملخص جلسة:" : "Session Summary:"} ${sessionTitle}`,
        content: summaryLines.join("\n"),
        tags: [isAr ? "جلسة سقراطية" : "Socratic Session", topic].filter(Boolean) as string[],
      });
      setSavedNoteId(note.id);
    } catch (err) {
      console.error("Save note error:", err);
      setErrorMsg(isAr ? "تعذر حفظ الملاحظة في المكتبة." : "Failed to save note to library.");
    } finally {
      setIsSavingNote(false);
    }
  }
  // Reset / New Session
  function handleResetSession() {
    setActiveSessionId(nextTutorId("session"));
    setSessionPhase("init");
    setTopic("");
    setClarifiedGoal("");
    setPlanSteps([]);
    setCurrentStepIndex(0);
    setAttachedSources("");
    setAttachedFilesList([]);
    setPendingDiagnostics([]);
    setDiagnosticResponses([]);
    setStepAwaitingAnswer(false);
    setCurrentStepCheck(null);
    setCurrentStepExplanation("");
    setSavedCount(null);
    setSavedNoteId(null);
    setErrorMsg(null);
    setHistoryDrawerOpen(false);
    setMessages([
      {
        id: nextTutorId(),
        sender: "tutor",
        text: isAr
          ? "جلسة جديدة! ما المادة أو الفكرة التي تود استيعابها وفهمها الآن؟"
          : "Fresh session! What subject or concept would you like to master now?",
        timestamp: new Date(),
      },
    ]);
  }
  const activeProvider = isBYOKConfigured(byokConfig)
    ? BYOK_PROVIDERS.find((p) => p.id === byokConfig?.provider)
    : null;
  // SSR Skeleton
  if (!mounted) {
    return <TutorSkeleton />;
  }
  // Active quick options from the latest tutor message
  const lastMsg = messages[messages.length - 1];
  const activeChips = lastMsg?.sender === "tutor" ? lastMsg.options : undefined;
  return <TutorView ctx={{
    activeChips,
    activeProvider,
    activeSessionId,
    allBundles,
    allCards,
    allNotes,
    attachedFilesList,
    byokConfig,
    clarifiedGoal,
    currentStepIndex,
    errorMsg,
    fileInputRef,
    handleDeleteSession,
    handleFileUpload,
    handleInsertDeck,
    handleInsertFlashcard,
    handleInsertNote,
    handleResetSession,
    handleResumeSession,
    handleSaveCardsToDeck,
    handleSaveSessionAsNote,
    handleSendMessage,
    historyDrawerOpen,
    inputText,
    isAr,
    isSavingCards,
    isSavingNote,
    isTyping,
    libraryMenuOpen,
    libraryMenuRef,
    librarySearch,
    libraryTab,
    messages,
    messagesEndRef,
    planSteps,
    readingFile,
    roadmapDrawerOpen,
    savedCount,
    savedNoteId,
    savedSessions,
    sessionPhase,
    setAttachedFilesList,
    setAttachedSources,
    setErrorMsg,
    setHistoryDrawerOpen,
    setInputText,
    setLibraryMenuOpen,
    setLibrarySearch,
    setLibraryTab,
    setRoadmapDrawerOpen,
    textareaRef,
    topic,
  }} />;
}
