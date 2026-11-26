// @ts-nocheck
"use client";

import Link from "next/link";
import { Sparkles, Send, Paperclip, Key, AlertCircle, RotateCcw, Layers, ExternalLink, Bot, User, Check, FileText, X, Compass, History } from "lucide-react";
import { cn } from "@/lib/utils";
import { Markdown } from "@/components/markdown";
import { isBYOKConfigured } from "@/lib/byok";
import { HistoryDrawer, RoadmapSidebar } from "./tutor-sidebars";
import { LibraryPopover } from "./tutor-library-popover";
import { TutorWelcome } from "./tutor-welcome";
import "./tutor.css";
import composerStyles from "./tutor-composer.module.css";

type TutorViewProps = { ctx: Record<string, any> };

export function TutorView({ ctx }: TutorViewProps) {
  const { activeChips, activeProvider, activeSessionId, allBundles, allCards, allNotes, attachedFilesList, byokConfig, clarifiedGoal, currentStepIndex, errorMsg, fileInputRef, handleDeleteSession, handleFileUpload, handleInsertDeck, handleInsertFlashcard, handleInsertNote, handleResetSession, handleResumeSession, handleSaveCardsToDeck, handleSaveSessionAsNote, handleSendMessage, historyDrawerOpen, inputText, isAr, isSavingCards, isSavingNote, isTyping, libraryMenuOpen, libraryMenuRef, librarySearch, libraryTab, messages, messagesEndRef, planSteps, readingFile, roadmapDrawerOpen, savedCount, savedNoteId, savedSessions, sessionPhase, setAttachedFilesList, setAttachedSources, setErrorMsg, setHistoryDrawerOpen, setInputText, setLibraryMenuOpen, setLibrarySearch, setLibraryTab, setRoadmapDrawerOpen, textareaRef, topic } = ctx;
  const isWelcome = sessionPhase === "init" && messages.every((message) => message.id === "welcome");
  const hasProvider = isBYOKConfigured(byokConfig);
  return (
    <div className="tutor-workspace mx-auto flex w-full max-w-[1440px] flex-col px-3 py-4 sm:px-6 sm:py-6">
      <header className="mb-5 flex shrink-0 flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl border border-border bg-surface text-primary"><Sparkles size={20} aria-hidden /></span>
          <div><h1 className="text-lg font-semibold text-fg">{isAr ? "معلّمك الشخصي" : "Your learning companion"}</h1><p className="mt-0.5 text-xs text-muted-fg">{isAr ? "اسأل. فكّر. افهم." : "Ask. Think. Understand."}</p></div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {topic && messages.length > 1 && <button type="button" onClick={handleSaveSessionAsNote} disabled={isSavingNote} className="tutor-tool"><FileText size={16} aria-hidden />{savedNoteId ? (isAr ? "تم الحفظ" : "Saved") : (isAr ? "حفظ كملاحظة" : "Save note")}</button>}
          {planSteps.length > 0 && <button type="button" aria-expanded={roadmapDrawerOpen} onClick={() => { setRoadmapDrawerOpen(!roadmapDrawerOpen); setHistoryDrawerOpen(false); }} className="tutor-tool"><Layers size={16} aria-hidden />{isAr ? "خطة التعلّم" : "Learning plan"}<span className="text-primary">{Math.min(currentStepIndex + 1, planSteps.length)}/{planSteps.length}</span></button>}
          <button type="button" aria-expanded={historyDrawerOpen} onClick={() => { setHistoryDrawerOpen(!historyDrawerOpen); setRoadmapDrawerOpen(false); }} className="tutor-tool"><History size={16} aria-hidden />{isAr ? "الجلسات السابقة" : "Past sessions"}{savedSessions.length > 0 && <span className="text-primary">{savedSessions.length}</span>}</button>
          {sessionPhase !== "init" && <button type="button" onClick={handleResetSession} className="tutor-tool"><RotateCcw size={16} aria-hidden />{isAr ? "جلسة جديدة" : "New session"}</button>}
        </div>
      </header>
      <div className="relative flex min-h-0 flex-1 overflow-hidden rounded-3xl border border-border bg-surface shadow-[var(--shadow-card)]">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-3 sm:px-8">
            <span className="flex min-w-0 items-center gap-2 text-xs font-medium text-muted-fg"><span className="size-1.5 shrink-0 rounded-full bg-primary" /><span className="truncate">{topic || (isAr ? "جلسة تعلّم جديدة" : "A fresh start")}</span></span>
            <Link href="/settings?tab=ai" className="flex min-h-8 shrink-0 items-center gap-2 text-xs text-muted-fg transition-colors hover:text-primary"><Key size={13} aria-hidden />{hasProvider ? activeProvider?.name || (isAr ? "مزود مخصص" : "Custom provider") : (isAr ? "إعداد المعلّم" : "Tutor setup")}</Link>
          </div>
          <div className={cn("min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-8", isWelcome ? "flex flex-col" : "space-y-6") }>
            {isWelcome && <TutorWelcome isAr={isAr} onChoose={(prompt) => { setInputText(prompt); textareaRef.current?.focus(); }} />}
            {messages.filter((m) => m.id !== "welcome").map((m) => (
              <div
                key={m.id}
                className={cn(
                  "mx-auto flex w-full max-w-3xl gap-3",
                  m.sender === "user" ? "flex-row-reverse" : "flex-row"
                )}
              >
                {/* Avatar */}
                <div
                  className={cn(
                    "flex h-8 w-8 shrink-0 select-none items-center justify-center rounded-xl text-xs font-bold shadow-xs",
                    m.sender === "user"
                      ? "bg-primary/10 text-primary"
                      : "bg-surface border border-border text-primary"
                  )}
                >
                  {m.sender === "user" ? <User size={15} /> : <Bot size={16} />}
                </div>

                {/* Message Bubble */}
                <div
                  className={cn(
                    "min-w-0 max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed [overflow-wrap:anywhere] sm:max-w-[85%]",
                    m.sender === "user"
                      ? "bg-primary/10 text-fg rounded-se-sm"
                      : "text-fg"
                  )}
                >
                  <Markdown content={m.text} />

                  {/* Generated Cards Interactive Preview (End of Session) */}
                  {m.generatedCards && m.generatedCards.length > 0 && (
                    <div className="mt-4 rounded-xl border border-primary/30 bg-primary/5 p-3.5 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-fg flex items-center gap-1.5">
                          <Sparkles size={14} className="text-primary" />
                          <span>{isAr ? "البطاقات المستنتجة:" : "Synthesized Flashcards:"}</span>
                        </span>
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                          {m.generatedCards.length} {isAr ? "بطاقة" : "cards"}
                        </span>
                      </div>

                      <div className="space-y-2 max-h-60 overflow-y-auto pe-1">
                        {m.generatedCards.map((c, i) => (
                          <div key={i} className="rounded-lg border border-border bg-bg/80 p-2.5 text-[11px] space-y-1">
                            <div className="font-semibold text-fg">❓ {c.front}</div>
                            <div className="text-muted-fg">💡 {c.back}</div>
                          </div>
                        ))}
                      </div>

                      <div className="pt-2 flex flex-wrap items-center gap-2 border-t border-primary/20">
                        {savedCount !== null ? (
                          <span className="text-emerald-500 font-bold flex items-center gap-1 text-[11px]">
                            <Check size={14} />
                            <span>{isAr ? `تم حفظ ${savedCount} بطاقة في مادتك!` : `Saved ${savedCount} cards!`}</span>
                          </span>
                        ) : (
                          <button
                            onClick={() => handleSaveCardsToDeck(m.generatedCards!)}
                            disabled={isSavingCards}
                            className="flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-primary/90 transition-all active:scale-95 disabled:opacity-50"
                          >
                            {isSavingCards ? (
                              <>
                                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                                <span>{isAr ? "جاري الحفظ..." : "Saving..."}</span>
                              </>
                            ) : (
                              <>
                                <Sparkles size={13} />
                                <span>{isAr ? "حفظ البطاقات في الـ Flashcards" : "Save to Flashcards"}</span>
                              </>
                            )}
                          </button>
                        )}

                        {savedNoteId ? (
                          <Link
                            href="/notes"
                            className="flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-all"
                          >
                            <Check size={13} />
                            <span>{isAr ? "تم حفظ الملاحظة! عرض في الملاحظات" : "Note Saved! Open in Notes"}</span>
                            <ExternalLink size={11} />
                          </Link>
                        ) : (
                          <button
                            onClick={handleSaveSessionAsNote}
                            disabled={isSavingNote}
                            className="flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-bold text-fg shadow-xs hover:border-primary/50 hover:bg-surface-hover transition-all active:scale-95 disabled:opacity-50"
                          >
                            {isSavingNote ? (
                              <>
                                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                                <span>{isAr ? "جاري الحفظ..." : "Saving..."}</span>
                              </>
                            ) : (
                              <>
                                <FileText size={13} className="text-primary" />
                                <span>{isAr ? "حفظ كملخص درس في ملاحظاتي" : "Save as Lesson Note"}</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="mt-3 text-end text-[10px] text-muted-fg">
                    {m.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </div>
                </div>
              </div>
            ))}

            {/* Typing indicator */}
            {isTyping && (
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface border border-border text-primary shadow-xs">
                  <Bot size={16} />
                </div>
                <div className="flex items-center gap-1.5 rounded-2xl rounded-tl-none border border-border bg-surface px-4 py-3 shadow-xs">
                  <span className="h-2 w-2 animate-bounce rounded-full bg-primary" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-primary [animation-delay:0.2s]" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-primary [animation-delay:0.4s]" />
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* ─── Interactive Option Chips (if question is waiting) ───── */}
          {activeChips && activeChips.length > 0 && !isTyping && (
            <div className="border-t border-border/40 bg-surface/40 px-4 py-2.5">
              <div className="text-[10px] font-semibold text-muted-fg mb-1.5 flex items-center gap-1">
                <Compass size={12} className="text-primary" />
                <span>{isAr ? "اختر إجابة سريعة أو اكتب تفكيرك بحرية بالأسفل:" : "Pick an answer or type freely below:"}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeChips.map((chip, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleSendMessage(undefined, chip)}
                    className="rounded-xl border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-medium text-fg shadow-2xs transition-all hover:bg-primary hover:text-white active:scale-95"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ─── Chat Input Bar ──────────────────────────────────────── */}
          <div className="relative mx-auto w-full max-w-4xl shrink-0 px-4 pb-4 pt-3 sm:px-8 sm:pb-6">
            {!hasProvider && <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-primary/5 px-4 py-3 text-xs"><p className="max-w-lg leading-relaxed text-muted-fg">{isAr ? "أضف مفتاح مزوّد الذكاء الاصطناعي لبدء الحوار. يمكنك تجهيز سؤالك ومصادرك الآن." : "Connect your AI provider to start the conversation. You can prepare your question and sources now."}</p><Link href="/settings?tab=ai" className="inline-flex min-h-10 shrink-0 items-center gap-2 font-semibold text-primary">{isAr ? "إعداد الاتصال" : "Connect provider"}<ExternalLink size={13} aria-hidden /></Link></div>}
            {errorMsg && <div role="alert" className="mb-3 flex items-start gap-3 rounded-xl border border-danger/20 bg-danger/5 p-3 text-sm text-danger"><AlertCircle size={17} className="mt-0.5 shrink-0" aria-hidden /><p className="flex-1">{errorMsg}</p><button type="button" aria-label={isAr ? "إغلاق الخطأ" : "Dismiss error"} onClick={() => setErrorMsg(null)} className="flex size-8 shrink-0 items-center justify-center"><X size={16} /></button></div>}
            {/* Attached Sources Bar */}
            {attachedFilesList.length > 0 && (
              <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-muted-fg font-medium">{isAr ? "المصادر المرفقة:" : "Attached:"}</span>
                {attachedFilesList.map((fn, i) => (
                  <span key={i} className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-2 py-0.5 text-xs text-fg">
                    <FileText size={11} className="text-primary" />
                    <span>{fn}</span>
                  </span>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setAttachedSources("");
                    setAttachedFilesList([]);
                  }}
                  className="text-danger hover:underline text-[10px] ms-1"
                >
                  {isAr ? "مسح" : "Clear"}
                </button>
              </div>
            )}

            <div className={composerStyles.composer}>
              {/* Textarea */}
              <div className="relative w-full">
                <textarea
                  ref={textareaRef}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  rows={2}
                  aria-label={isAr ? "رسالتك للمعلّم" : "Your message to the tutor"}
                  placeholder={
                    sessionPhase === "init"
                      ? isAr
                        ? "اكتب الموضوع الذي ترغب في استيعابه اليوم (مثال: خوارزمية FSRS، أو الانتروبيا)..."
                        : "Type the concept you want to master today (e.g. FSRS algorithm, entropy)..."
                      : isAr
                      ? "اكتب إجابتك، استفسارك، أو فكرتك بصوت عالٍ..."
                      : "Type your answer, thinking out loud, or side question..."
                  }
                  className="max-h-40 min-h-16 w-full resize-none border-0 bg-transparent px-1 py-2 text-base leading-relaxed text-fg placeholder:text-muted-fg focus:outline-none"
                />
              </div>

              <div className={composerStyles.actions}>
              {/* File upload hidden input */}
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.markdown,.json,.csv,.text"
                className="hidden"
                onChange={handleFileUpload}
              />

              {/* Upload source button */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={readingFile || isTyping}
                title={isAr ? "رفع ملف مذكرات أو مرجع (.txt, .md)" : "Upload notes or reference file"}
                aria-label={isAr ? "إرفاق ملف" : "Attach a file"}
                className={composerStyles.iconButton}
              >
                <Paperclip size={18} aria-hidden="true" />
              </button>

              {/* Insert from library (Notes, Flashcards, Decks) */}
              <LibraryPopover
                ref={libraryMenuRef}
                isAr={isAr}
                isTyping={isTyping}
                isOpen={libraryMenuOpen}
                tab={libraryTab}
                search={librarySearch}
                notes={allNotes}
                cards={allCards}
                bundles={allBundles}
                onToggle={() => {
                  setLibraryMenuOpen((prev) => !prev);
                  setLibrarySearch("");
                }}
                onClose={() => setLibraryMenuOpen(false)}
                onTabChange={setLibraryTab}
                onSearchChange={setLibrarySearch}
                onInsertNote={handleInsertNote}
                onInsertCard={handleInsertFlashcard}
                onInsertDeck={handleInsertDeck}
              />

              {/* Send Button */}
              <button
                type="button"
                onClick={() => handleSendMessage()}
                disabled={isTyping || !inputText.trim()}
                aria-label={isAr ? "إرسال الرسالة" : "Send message"}
                className={`${composerStyles.iconButton} ${composerStyles.sendButton}`}
              >
                <Send size={18} aria-hidden="true" />
              </button>
              </div>
            </div>
          </div>
        </div>

        <RoadmapSidebar
          isAr={isAr}
          planSteps={planSteps}
          currentStepIndex={currentStepIndex}
          sessionPhase={sessionPhase}
          clarifiedGoal={clarifiedGoal}
          roadmapDrawerOpen={roadmapDrawerOpen}
          onClose={() => setRoadmapDrawerOpen(false)}
        />
        {historyDrawerOpen && (
          <HistoryDrawer
            isAr={isAr}
            sessions={savedSessions}
            activeSessionId={activeSessionId}
            onReset={handleResetSession}
            onClose={() => setHistoryDrawerOpen(false)}
            onResume={handleResumeSession}
            onDelete={handleDeleteSession}
          />
        )}
      </div>
    </div>
  );
}
// @ts-nocheck
