import { ArrowUpRight, GitBranch, Lightbulb, MessageCircle, Sigma } from "lucide-react";

export function TutorWelcome({ isAr, onChoose }: { isAr: boolean; onChoose: (prompt: string) => void }) {
  const suggestions = isAr ? [
    { icon: Lightbulb, label: "افهم فكرة معقدة", topic: "ما هي الإنتروبيا؟", prompt: "ساعدني أفهم الإنتروبيا من الصفر، خطوة بخطوة." },
    { icon: GitBranch, label: "اربط الأفكار ببعض", topic: "كيف تتعلم الشبكات العصبية؟", prompt: "كيف تتعلم الشبكات العصبية؟ اربط لي الفكرة بمثال بسيط." },
    { icon: Sigma, label: "فكّر في الحل", topic: "لماذا نستخدم المشتقات؟", prompt: "ساعدني أفهم معنى المشتقة واستخدامها من خلال أسئلة وأمثلة." },
  ] : [
    { icon: Lightbulb, label: "Unpack a concept", topic: "What is entropy, really?", prompt: "Help me understand entropy from first principles, one step at a time." },
    { icon: GitBranch, label: "Connect the dots", topic: "How do neural networks learn?", prompt: "How do neural networks learn? Connect the idea to a simple example." },
    { icon: Sigma, label: "Think it through", topic: "Why do we use derivatives?", prompt: "Help me understand derivatives through questions and practical examples." },
  ];
  return (
    <section className="mx-auto my-auto w-full max-w-3xl shrink-0 py-2 sm:py-8">
      <div aria-hidden="true" className="mb-6 hidden size-14 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary sm:inline-flex"><MessageCircle size={27} strokeWidth={1.5} /></div>
      <p className="mb-3 hidden text-xs font-semibold tracking-widest text-primary sm:block">{isAr ? "مساحة للتفكير والفهم" : "A LITTLE CURIOSITY GOES A LONG WAY"}</p>
      <h2 className="max-w-[19ch] text-2xl sm:text-[clamp(1.9rem,3vw,3rem)] font-semibold leading-[1.15] tracking-tight text-fg">{isAr ? "إيه اللي حابب تفهمه النهارده؟" : "What would you like to understand?"}</h2>
      <p className="mt-3 max-w-xl text-xs leading-relaxed text-muted-fg sm:mt-5 sm:text-base">{isAr ? "ابدأ بسؤال أو أضف ملاحظاتك. هنفكّ الفكرة مع بعض، بسؤال وخطوة في كل مرة." : "Bring a question, a tricky concept, or your notes. We’ll work through it together, one question at a time."}</p>
      <div className="mt-4 grid gap-3 sm:mt-8 sm:grid-cols-3">
        {suggestions.map(({ icon: Icon, label, topic, prompt }) => (
          <button key={label} type="button" onClick={() => onChoose(prompt)} className="group flex min-w-0 flex-col items-start gap-4 rounded-2xl border border-border bg-bg/40 p-4 text-start transition-colors hover:border-primary/50 hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
            <div className="flex w-full items-center justify-between text-muted-fg"><Icon size={19} aria-hidden /><ArrowUpRight size={16} aria-hidden className="text-muted-fg/60 transition-colors group-hover:text-primary rtl:-scale-x-100" /></div>
            <div><p className="text-xs text-muted-fg">{label}</p><p className="mt-1.5 text-sm font-medium leading-relaxed text-fg">{topic}</p></div>
          </button>
        ))}
      </div>
    </section>
  );
}
