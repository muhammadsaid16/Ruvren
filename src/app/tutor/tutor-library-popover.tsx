import { forwardRef, type Ref } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, FileText, Layers, Search, X } from "lucide-react";
import type { BundleRec, FlashcardRec, NoteRec } from "@/lib/db";
import { cn } from "@/lib/utils";
import composerStyles from "./tutor-composer.module.css";

type LibraryTab = "notes" | "cards" | "bundles";

interface LibraryPopoverProps {
  isAr: boolean;
  isTyping: boolean;
  isOpen: boolean;
  tab: LibraryTab;
  search: string;
  notes: NoteRec[];
  cards: FlashcardRec[];
  bundles: BundleRec[];
  onToggle: () => void;
  onClose: () => void;
  onTabChange: (tab: LibraryTab) => void;
  onSearchChange: (search: string) => void;
  onInsertNote: (id: string) => void;
  onInsertCard: (card: FlashcardRec) => void;
  onInsertDeck: (bundle: BundleRec, cards: FlashcardRec[]) => void;
}

export const LibraryPopover = forwardRef(function LibraryPopover(
  {
    isAr,
    isTyping,
    isOpen,
    tab,
    search,
    notes,
    cards,
    bundles,
    onToggle,
    onClose,
    onTabChange,
    onSearchChange,
    onInsertNote,
    onInsertCard,
    onInsertDeck,
  }: LibraryPopoverProps,
  ref: Ref<HTMLDivElement>
) {
  const query = search.toLowerCase();
  const filteredNotes = notes.filter((note) => !query || note.title.toLowerCase().includes(query) || note.content.toLowerCase().includes(query));
  const filteredCards = cards.filter((card) => !query || card.front.toLowerCase().includes(query) || card.back.toLowerCase().includes(query));
  const filteredBundles = bundles.filter((bundle) => !query || bundle.name.toLowerCase().includes(query) || Boolean(bundle.description?.toLowerCase().includes(query)));

  return (
    <div className="shrink-0" ref={ref}>
      <button type="button" onClick={onToggle} aria-expanded={isOpen} aria-label={isAr ? "إضافة من المكتبة" : "Add from library"} disabled={isTyping} title={isAr ? "إدراج من مكتبتك (ملاحظات، بطاقات استذكار، مجموعات)" : "Insert from library (notes, flashcards, decks)"} className={composerStyles.iconButton}>
        <BookOpen size={18} aria-hidden="true" />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div initial={{ opacity: 0, y: 8, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.96 }} transition={{ duration: 0.15 }} className="absolute bottom-20 start-3 end-3 z-50 flex sm:start-8 sm:end-auto sm:w-96 flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between border-b border-border/80 px-3.5 py-2.5 bg-surface/90">
              <span className="flex items-center gap-2 text-xs font-bold text-fg"><BookOpen size={14} className="text-primary" /><span>{isAr ? "إدراج من مكتبتك" : "Insert from Library"}</span></span>
              <button type="button" onClick={onClose} aria-label={isAr ? "إغلاق المكتبة" : "Close library"} className="rounded-lg p-1 text-muted-fg hover:bg-surface-hover hover:text-fg transition-colors"><X size={14} /></button>
            </div>

            <div className="flex border-b border-border/60 bg-bg/50 p-1.5 gap-1 text-[11px] font-medium">
              {(["notes", "cards", "bundles"] as const).map((item) => (
                <button key={item} type="button" onClick={() => onTabChange(item)} className={cn("flex-1 flex items-center justify-center gap-1.5 min-h-11 py-1.5 rounded-lg transition-all", tab === item ? "bg-surface text-primary font-bold shadow-xs border border-border/80" : "text-muted-fg hover:text-fg")}>
                  {item === "notes" ? <FileText size={13} /> : item === "cards" ? <BookOpen size={13} /> : <Layers size={13} />}
                  <span>{item === "notes" ? (isAr ? "ملاحظات" : "Notes") : item === "cards" ? (isAr ? "بطاقات" : "Cards") : isAr ? "مجموعات" : "Decks"}</span>
                  <span className="text-[10px] opacity-70">({item === "notes" ? notes.length : item === "cards" ? cards.length : bundles.length})</span>
                </button>
              ))}
            </div>

            <div className="p-2 border-b border-border/60">
              <div className="relative flex items-center">
                <Search size={13} className="absolute start-2.5 text-muted-fg pointer-events-none" />
                <input type="text" aria-label={isAr ? "البحث في المكتبة" : "Search library"} value={search} onChange={(event) => onSearchChange(event.target.value)} placeholder={tab === "notes" ? (isAr ? "ابحث في الملاحظات..." : "Search notes...") : tab === "cards" ? (isAr ? "ابحث في البطاقات..." : "Search flashcards...") : isAr ? "ابحث في المجموعات..." : "Search decks..."} className="w-full rounded-xl border border-border bg-bg py-1.5 ps-8 pe-3 text-xs text-fg placeholder:text-muted-fg/60 focus:border-primary focus:outline-hidden" autoFocus />
              </div>
            </div>

            <div className="max-h-60 overflow-y-auto p-1.5 space-y-1">
              {tab === "notes" && <NoteItems isAr={isAr} notes={filteredNotes} onSelect={(id) => { onInsertNote(id); onClose(); }} />}
              {tab === "cards" && <CardItems isAr={isAr} cards={filteredCards} onSelect={(card) => { onInsertCard(card); onClose(); }} />}
              {tab === "bundles" && <BundleItems isAr={isAr} bundles={filteredBundles} cards={cards} onSelect={(bundle, bundleCards) => { onInsertDeck(bundle, bundleCards); onClose(); }} />}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

function Empty({ children, icon: Icon }: { children: string; icon: typeof FileText }) {
  return <div className="py-6 text-center text-xs text-muted-fg"><Icon size={22} className="mx-auto mb-1.5 opacity-40" /><p>{children}</p></div>;
}

function NoteItems({ isAr, notes, onSelect }: { isAr: boolean; notes: NoteRec[]; onSelect: (id: string) => void }) {
  if (notes.length === 0) return <Empty icon={FileText}>{isAr ? "لا توجد ملاحظات مطابقة" : "No notes found"}</Empty>;
  return notes.map((note) => <button key={note.id} type="button" onClick={() => onSelect(note.id)} className="w-full text-start flex items-start gap-2.5 rounded-xl p-2 hover:bg-surface-hover transition-colors group border border-transparent hover:border-border/60"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary mt-0.5"><FileText size={13} /></span><div className="min-w-0 flex-1"><p className="text-xs font-semibold text-fg truncate group-hover:text-primary transition-colors">{note.title}</p>{note.content && <p className="text-[10px] text-muted-fg line-clamp-1 mt-0.5">{note.content.slice(0, 100)}</p>}</div></button>);
}

function CardItems({ isAr, cards, onSelect }: { isAr: boolean; cards: FlashcardRec[]; onSelect: (card: FlashcardRec) => void }) {
  if (cards.length === 0) return <Empty icon={BookOpen}>{isAr ? "لا توجد بطاقات مطابقة" : "No flashcards found"}</Empty>;
  return cards.map((card) => <button key={card.id} type="button" onClick={() => onSelect(card)} className="w-full text-start flex items-start gap-2.5 rounded-xl p-2 hover:bg-surface-hover transition-colors group border border-transparent hover:border-border/60"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500 mt-0.5"><BookOpen size={13} /></span><div className="min-w-0 flex-1"><p className="text-xs font-semibold text-fg line-clamp-1 group-hover:text-primary transition-colors">{card.front}</p><p className="text-[10px] text-muted-fg line-clamp-1 mt-0.5">{card.back}</p></div></button>);
}

function BundleItems({ isAr, bundles, cards, onSelect }: { isAr: boolean; bundles: BundleRec[]; cards: FlashcardRec[]; onSelect: (bundle: BundleRec, cards: FlashcardRec[]) => void }) {
  if (bundles.length === 0) return <Empty icon={Layers}>{isAr ? "لا توجد مجموعات مطابقة" : "No decks found"}</Empty>;
  return bundles.map((bundle) => { const bundleCards = cards.filter((card) => card.bundleId === bundle.id); return <button key={bundle.id} type="button" onClick={() => onSelect(bundle, bundleCards)} className="w-full text-start flex items-center justify-between rounded-xl p-2 hover:bg-surface-hover transition-colors group border border-transparent hover:border-border/60"><div className="flex items-center gap-2.5 min-w-0"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-500"><Layers size={13} /></span><div className="min-w-0"><p className="text-xs font-semibold text-fg truncate group-hover:text-primary transition-colors">{bundle.name}</p>{bundle.description && <p className="text-[10px] text-muted-fg truncate">{bundle.description}</p>}</div></div><span className="shrink-0 ms-2 rounded-full bg-bg px-2 py-0.5 text-[10px] font-bold text-muted-fg border border-border/80">{isAr ? `${bundleCards.length} بطاقة` : `${bundleCards.length} cards`}</span></button>; });
}
