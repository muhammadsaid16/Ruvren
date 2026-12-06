import type { ChatMessage } from "./tutor-types";

export const emptySubscribe = () => () => {};

let tutorIdCounter = 0;

export function nextTutorId(prefix = "msg"): string {
  tutorIdCounter += 1;
  return `${prefix}_${Date.now()}_${tutorIdCounter}`;
}

export function createWelcomeMessage(isAr: boolean): ChatMessage {
  return {
    id: "welcome",
    sender: "tutor",
    text: isAr
      ? `مرحباً بك! أنا **المعلّم السقراطي الذكي** في رُفرن 🧠.\n\nهدفي أن أساعدك على استيعاب أي موضوع وفهمه استنتاجياً من جذوره خطوة بخطوة، بدلاً من الحفظ السطحي.\n\n**اختر مادتك من القائمة أعلاه أو اكتب الموضوع الذي ترغب في استيعابه اليوم، ويمكنك إرفاق مذكراتك أو مراجعك مباشرة:**`
      : `Welcome! I am your **AI Socratic Tutor** in Ruvren 🧠.\n\nMy goal is to help you derivatively master any difficult concept from foundational first principles, one step at a time.\n\n**Select your subject above or type the topic you want to understand today, and feel free to attach your lecture slides or notes:**`,
    timestamp: new Date(),
  };
}
