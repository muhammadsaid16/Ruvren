"use client";

import { useState, useEffect, useMemo } from "react";
import { useT } from "@/lib/i18n";
import { GitMerge, ArrowDown, AlertCircle, Layers } from "lucide-react";
import { Modal, Button, Input } from "@/components/ui";
import { BundleColorPicker } from "@/components/bundle-color-picker";
import { SubjectTopicMenu } from "@/components/subject-topic-menu";
import { themeAccent } from "@/lib/bundle-colors";
import { useAppStore } from "@/lib/store";
import { showToast } from "@/components/toast";
import { mergeBundles, getSubjects, type MergeBundlesResult } from "@/app/actions";
import type { BundleRec } from "@/lib/db";

export interface MergeDecksModalProps {
  open: boolean;
  onClose: () => void;
  initialDeckId?: string | null;
  bundles: (BundleRec & { _count?: { flashcards: number } })[];
  onMerged?: (result: MergeBundlesResult) => void;
}

export function MergeDecksModal({
  open,
  onClose,
  initialDeckId,
  bundles,
  onMerged,
}: MergeDecksModalProps) {
  if (!open) return null;
  return (
    <MergeDecksModalContent
      open={open}
      onClose={onClose}
      initialDeckId={initialDeckId}
      bundles={bundles}
      onMerged={onMerged}
    />
  );
}

function MergeDecksModalContent({
  open,
  onClose,
  initialDeckId,
  bundles,
  onMerged,
}: MergeDecksModalProps) {
  const t = useT();
  const theme = useAppStore((s) => s.theme);
  const activeColor = themeAccent(theme);

  const initialSourceAndTarget = useMemo(() => {
    if (bundles.length < 2) {
      return { sourceId: "", targetId: "", deckAId: "", deckBId: "" };
    }
    if (initialDeckId) {
      const other = bundles.find((b) => b.id !== initialDeckId);
      return {
        sourceId: other ? other.id : "",
        targetId: initialDeckId,
        deckAId: initialDeckId,
        deckBId: other ? other.id : "",
      };
    }
    return {
      sourceId: bundles[1].id,
      targetId: bundles[0].id,
      deckAId: bundles[0].id,
      deckBId: bundles[1].id,
    };
  }, [bundles, initialDeckId]);

  const [targetMode, setTargetMode] = useState<"existing" | "new">("existing");
  const [sourceDeckId, setSourceDeckId] = useState<string>(initialSourceAndTarget.sourceId);
  const [targetDeckId, setTargetDeckId] = useState<string>(initialSourceAndTarget.targetId);
  const [deckAId, setDeckAId] = useState<string>(initialSourceAndTarget.deckAId);
  const [deckBId, setDeckBId] = useState<string>(initialSourceAndTarget.deckBId);

  const initialNewName = useMemo(() => {
    const bA = bundles.find((b) => b.id === initialSourceAndTarget.deckAId);
    const bB = bundles.find((b) => b.id === initialSourceAndTarget.deckBId);
    if (bA && bB) return `${bA.name} & ${bB.name}`;
    if (bA) return `${bA.name} (Merged)`;
    return "";
  }, [bundles, initialSourceAndTarget]);

  const initialColor = useMemo(() => {
    const bA = bundles.find((b) => b.id === initialSourceAndTarget.deckAId);
    return bA?.color || activeColor;
  }, [bundles, initialSourceAndTarget, activeColor]);

  const [newDeckName, setNewDeckName] = useState<string>(initialNewName);
  const [newDeckDesc, setNewDeckDesc] = useState<string>("");
  const [newDeckColor, setNewDeckColor] = useState<string>(initialColor);
  const [newSubjectId, setNewSubjectId] = useState<string>("");
  const [newTopicId, setNewTopicId] = useState<string>("");
  const [subjects, setSubjects] = useState<{ id: string; name: string; color: string }[]>([]);

  const [cardAction, setCardAction] = useState<"copy" | "move">("move");
  const [deleteSourceAfterMerge, setDeleteSourceAfterMerge] = useState<boolean>(true);
  const [skipDuplicates, setSkipDuplicates] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [isNameManuallyEdited, setIsNameManuallyEdited] = useState(false);

  // Load subjects for new deck option
  useEffect(() => {
    getSubjects().then((s) => setSubjects(s)).catch(() => {});
  }, []);

  const updateSuggestedName = (aId: string, bId: string) => {
    if (isNameManuallyEdited) return;
    const bA = bundles.find((b) => b.id === aId);
    const bB = bundles.find((b) => b.id === bId);
    if (bA && bB) {
      setNewDeckName(`${bA.name} & ${bB.name}`);
      if (bA.color) setNewDeckColor(bA.color);
    } else if (bA) {
      setNewDeckName(`${bA.name} (Merged)`);
    }
  };

  const handleModeChange = (mode: "existing" | "new") => {
    setTargetMode(mode);
    setError("");
    if (mode === "new") {
      setCardAction("copy");
      setDeleteSourceAfterMerge(false);
    } else {
      setCardAction("move");
      setDeleteSourceAfterMerge(true);
    }
  };

  const handleCardActionChange = (action: "copy" | "move") => {
    setCardAction(action);
    if (action === "copy") {
      setDeleteSourceAfterMerge(false);
    }
  };

  const selectedSource = useMemo(() => bundles.find((b) => b.id === sourceDeckId), [bundles, sourceDeckId]);
  const selectedTarget = useMemo(() => bundles.find((b) => b.id === targetDeckId), [bundles, targetDeckId]);
  const selectedDeckA = useMemo(() => bundles.find((b) => b.id === deckAId), [bundles, deckAId]);
  const selectedDeckB = useMemo(() => bundles.find((b) => b.id === deckBId), [bundles, deckBId]);

  const sourceCardCount = selectedSource?._count?.flashcards ?? 0;
  const targetCardCount = selectedTarget?._count?.flashcards ?? 0;
  const deckACardCount = selectedDeckA?._count?.flashcards ?? 0;
  const deckBCardCount = selectedDeckB?._count?.flashcards ?? 0;

  const handleMerge = async () => {
    setError("");
    if (targetMode === "existing") {
      if (!sourceDeckId || !targetDeckId) {
        setError(t("bundles.selectDeckPlaceholder"));
        return;
      }
      if (sourceDeckId === targetDeckId) {
        setError(t("bundles.mergeErrorSame"));
        return;
      }
    } else {
      if (!deckAId || !deckBId) {
        setError(t("bundles.selectDeckPlaceholder"));
        return;
      }
      if (deckAId === deckBId) {
        setError(t("bundles.mergeErrorSame"));
        return;
      }
      if (!newDeckName.trim()) {
        setError(t("bundles.bundleNameShort") + " required");
        return;
      }
    }

    setBusy(true);
    try {
      const result = await mergeBundles({
        sourceBundleId: targetMode === "existing" ? sourceDeckId : deckAId,
        targetMode,
        targetBundleId: targetMode === "existing" ? targetDeckId : undefined,
        secondSourceBundleId: targetMode === "new" ? deckBId : undefined,
        newBundle:
          targetMode === "new"
            ? {
                name: newDeckName.trim(),
                description: newDeckDesc.trim() || undefined,
                color: newDeckColor,
                topicId: newTopicId || null,
                subjectId: newSubjectId || null,
              }
            : undefined,
        deleteSourceAfterMerge: cardAction === "move" ? deleteSourceAfterMerge : false,
        skipDuplicates,
        cardAction,
      });

      const baseMsg = t("bundles.mergeSuccess")
        .replace("{moved}", String(result.movedCardsCount))
        .replace("{target}", result.targetBundleName);
      const dupMsg =
        result.skippedDuplicatesCount > 0
          ? t("bundles.mergeSuccessDuplicates").replace("{skipped}", String(result.skippedDuplicatesCount))
          : "";
      showToast(`${baseMsg}${dupMsg}`, "success");

      onMerged?.(result);
      onClose();
    } catch (err: unknown) {
      console.error("[merge-decks] Failed to merge:", err);
      const msg = err instanceof Error ? err.message : "Failed to merge decks";
      setError(msg);
      showToast(msg, "danger");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t("bundles.mergeTitle")}>
      <div className="space-y-5">
        <p className="text-xs text-muted-fg">{t("bundles.mergeDesc")}</p>

        {bundles.length < 2 ? (
          <div className="rounded-xl border border-warning/30 bg-warning/10 p-4 text-warning flex items-start gap-3">
            <AlertCircle size={18} className="shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed">
              <p className="font-semibold">{t("bundles.needAtLeastTwo")}</p>
            </div>
          </div>
        ) : (
          <>
            {/* Mode Segmented Switch */}
            <div className="flex rounded-xl border border-border bg-bg-raised/60 p-1">
              <button
                type="button"
                onClick={() => handleModeChange("existing")}
                className={`flex-1 rounded-lg py-2 text-xs font-semibold transition-all ${
                  targetMode === "existing"
                    ? "bg-primary text-on-primary shadow-sm"
                    : "text-muted-fg hover:text-fg"
                }`}
              >
                {t("bundles.mergeModeExisting")}
              </button>
              <button
                type="button"
                onClick={() => handleModeChange("new")}
                className={`flex-1 rounded-lg py-2 text-xs font-semibold transition-all ${
                  targetMode === "new"
                    ? "bg-primary text-on-primary shadow-sm"
                    : "text-muted-fg hover:text-fg"
                }`}
              >
                {t("bundles.mergeModeNew")}
              </button>
            </div>

            {error && (
              <div className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
                {error}
              </div>
            )}

            {/* Mode 1: Merge into existing deck */}
            {targetMode === "existing" && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-widest text-muted-fg flex items-center justify-between">
                    <span>{t("bundles.sourceDeck")}</span>
                    {selectedSource && (
                      <span className="font-mono text-[10px] text-muted-fg">
                        {sourceCardCount} card{sourceCardCount !== 1 ? "s" : ""}
                      </span>
                    )}
                  </label>
                  <select
                    value={sourceDeckId}
                    onChange={(e) => {
                      setSourceDeckId(e.target.value);
                      setError("");
                    }}
                    className="w-full rounded-xl border border-border bg-bg px-3 py-2.5 text-sm text-fg focus:outline-none focus:border-primary"
                  >
                    {bundles.map((b) => (
                      <option key={b.id} value={b.id} className="bg-bg text-fg">
                        {b.name} ({b._count?.flashcards ?? 0} cards)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex justify-center my-0.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-primary shadow-sm">
                    <ArrowDown size={15} />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-widest text-muted-fg flex items-center justify-between">
                    <span>{t("bundles.targetDeck")}</span>
                    {selectedTarget && (
                      <span className="font-mono text-[10px] text-muted-fg">
                        {targetCardCount} card{targetCardCount !== 1 ? "s" : ""}
                      </span>
                    )}
                  </label>
                  <select
                    value={targetDeckId}
                    onChange={(e) => {
                      setTargetDeckId(e.target.value);
                      setError("");
                    }}
                    className="w-full rounded-xl border border-border bg-bg px-3 py-2.5 text-sm text-fg focus:outline-none focus:border-primary"
                  >
                    {bundles.map((b) => (
                      <option
                        key={b.id}
                        value={b.id}
                        disabled={b.id === sourceDeckId}
                        className="bg-bg text-fg disabled:opacity-40"
                      >
                        {b.name} ({b._count?.flashcards ?? 0} cards) {b.id === sourceDeckId ? "— (Source)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Mode 2: Merge into brand new deck */}
            {targetMode === "new" && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-widest text-muted-fg flex items-center justify-between">
                      <span>{t("bundles.deckA")}</span>
                      {selectedDeckA && (
                        <span className="font-mono text-[10px] text-muted-fg">
                          {deckACardCount} cards
                        </span>
                      )}
                    </label>
                    <select
                      value={deckAId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDeckAId(val);
                        setError("");
                        updateSuggestedName(val, deckBId);
                      }}
                      className="w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-fg focus:outline-none focus:border-primary"
                    >
                      {bundles.map((b) => (
                        <option key={b.id} value={b.id} className="bg-bg text-fg">
                          {b.name} ({b._count?.flashcards ?? 0} cards)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-widest text-muted-fg flex items-center justify-between">
                      <span>{t("bundles.deckB")}</span>
                      {selectedDeckB && (
                        <span className="font-mono text-[10px] text-muted-fg">
                          {deckBCardCount} cards
                        </span>
                      )}
                    </label>
                    <select
                      value={deckBId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDeckBId(val);
                        setError("");
                        updateSuggestedName(deckAId, val);
                      }}
                      className="w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-fg focus:outline-none focus:border-primary"
                    >
                      {bundles.map((b) => (
                        <option
                          key={b.id}
                          value={b.id}
                          disabled={b.id === deckAId}
                          className="bg-bg text-fg disabled:opacity-40"
                        >
                          {b.name} ({b._count?.flashcards ?? 0} cards)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-3 pt-1">
                  <Input
                    label={t("bundles.newDeckName")}
                    value={newDeckName}
                    onChange={(e) => {
                      setNewDeckName(e.target.value);
                      setIsNameManuallyEdited(true);
                      setError("");
                    }}
                    placeholder="e.g. Combined Deck"
                  />

                  <Input
                    label={t("ui.description_optional")}
                    value={newDeckDesc}
                    onChange={(e) => setNewDeckDesc(e.target.value)}
                    placeholder="Brief description of the combined deck"
                  />

                  <BundleColorPicker value={newDeckColor} onChange={setNewDeckColor} />

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">
                      Subject & topic (optional)
                    </label>
                    <SubjectTopicMenu
                      subjects={subjects}
                      subjectId={newSubjectId}
                      topicId={newTopicId}
                      onSubjectChange={setNewSubjectId}
                      onTopicChange={setNewTopicId}
                      subjectOptional
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Summary preview badge */}
            <div className="rounded-xl border border-border/70 bg-surface/50 p-3 text-xs flex items-center justify-between text-muted-fg">
              <span className="flex items-center gap-1.5 font-medium text-fg">
                <Layers size={14} className="text-primary" />
                {targetMode === "existing"
                  ? `${sourceCardCount} + ${targetCardCount} cards`
                  : `${deckACardCount} + ${deckBCardCount} cards`}
              </span>
              <span className="font-mono text-[11px] text-muted-fg">
                Total target: ~
                {targetMode === "existing"
                  ? sourceCardCount + targetCardCount
                  : deckACardCount + deckBCardCount}{" "}
                cards
              </span>
            </div>

            {/* Cards handling: Copy vs Move */}
            <div className="space-y-2 pt-1 border-t border-border/50">
              <label className="text-[11px] font-bold uppercase tracking-widest text-muted-fg">
                {t("bundles.cardAction")}
              </label>
              <div className="grid grid-cols-1 gap-2">
                <label
                  className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer text-xs transition-all select-none ${
                    cardAction === "copy"
                      ? "border-primary bg-primary/10"
                      : "border-border bg-surface/40 hover:border-border/80"
                  }`}
                >
                  <input
                    type="radio"
                    name="mergeCardAction"
                    value="copy"
                    checked={cardAction === "copy"}
                    onChange={() => handleCardActionChange("copy")}
                    className="mt-0.5 text-primary focus:ring-0"
                  />
                  <div>
                    <span className="font-semibold text-fg">{t("bundles.cardActionCopy")}</span>
                    <p className="text-[11px] text-muted-fg mt-0.5">
                      {t("bundles.cardActionCopyDesc")}
                    </p>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer text-xs transition-all select-none ${
                    cardAction === "move"
                      ? "border-primary bg-primary/10"
                      : "border-border bg-surface/40 hover:border-border/80"
                  }`}
                >
                  <input
                    type="radio"
                    name="mergeCardAction"
                    value="move"
                    checked={cardAction === "move"}
                    onChange={() => handleCardActionChange("move")}
                    className="mt-0.5 text-primary focus:ring-0"
                  />
                  <div>
                    <span className="font-semibold text-fg">{t("bundles.cardActionMove")}</span>
                    <p className="text-[11px] text-muted-fg mt-0.5">
                      {t("bundles.cardActionMoveDesc")}
                    </p>
                  </div>
                </label>
              </div>
            </div>

            {/* Checkboxes for options */}
            <div className="space-y-3 pt-1 border-t border-border/50">
              <label className="flex items-start gap-2.5 cursor-pointer text-xs select-none">
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                  className="mt-0.5 rounded border-border text-primary focus:ring-0"
                />
                <div>
                  <span className="font-semibold text-fg">{t("bundles.skipDuplicates")}</span>
                  <p className="text-[11px] text-muted-fg mt-0.5">
                    Avoid adding cards that already exist with the same question.
                  </p>
                </div>
              </label>

              {cardAction === "move" && (
                <label className="flex items-start gap-2.5 cursor-pointer text-xs select-none">
                  <input
                    type="checkbox"
                    checked={deleteSourceAfterMerge}
                    onChange={(e) => setDeleteSourceAfterMerge(e.target.checked)}
                    className="mt-0.5 rounded border-border text-primary focus:ring-0"
                  />
                  <div>
                    <span className="font-semibold text-fg">
                      {targetMode === "existing"
                        ? t("bundles.deleteSourceAfterMerge")
                        : t("bundles.deleteSourcesAfterMerge")}
                    </span>
                    <p className="text-[11px] text-muted-fg mt-0.5">
                      {targetMode === "existing"
                        ? "The source deck will be cleanly deleted after its cards are moved."
                        : "The original decks will be cleanly deleted after the new deck is created."}
                    </p>
                  </div>
                </label>
              )}
            </div>
          </>
        )}

        {/* Footer */}
        <div className="flex justify-end gap-3 pt-4 border-t border-border">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            onClick={handleMerge}
            disabled={
              busy ||
              bundles.length < 2 ||
              (targetMode === "existing" && (!sourceDeckId || !targetDeckId || sourceDeckId === targetDeckId)) ||
              (targetMode === "new" && (!deckAId || !deckBId || deckAId === deckBId || !newDeckName.trim()))
            }
          >
            <GitMerge size={15} />
            {busy ? t("bundles.merging") : t("bundles.mergeBtn")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
