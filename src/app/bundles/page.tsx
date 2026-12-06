"use client";

import { useState, useEffect, useCallback, useTransition } from "react";
import { useT } from "@/lib/i18n";
import { Plus, Trash2, Pencil, Layers, Link2, Upload, GitMerge } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Modal, Input, EmptyState, Skeleton } from "@/components/ui";
import { showUndo } from "@/components/undo-toast";
import { showToast } from "@/components/toast";
import { SubjectTopicMenu } from "@/components/subject-topic-menu";
import { exportBundle, getBundles, createBundle, updateBundle, deleteBundle, importCardsIntoBundle, getSubjects } from "@/app/actions";
import { encodeShareCompressed, parseSharedBundle, SHARE_URL_LIMIT } from "@/lib/share";
import { parseCardsFileWithMetadata } from "@/lib/parsers/cards";
import { BundleColorPicker } from "@/components/bundle-color-picker";
import { MergeDecksModal } from "@/components/merge-decks-modal";
import { themeAccent } from "@/lib/bundle-colors";
import { adaptAlpha, adaptColor } from "@/lib/adapt-color";
import { useAppStore } from "@/lib/store";
import { cardHoverHandlers } from "@/lib/interactions";
import { useLiveData } from "@/lib/use-live-data";
import { usePendingDeletes } from "@/hooks/usePendingDeletes";

type Bundle = Awaited<ReturnType<typeof getBundles>>[number];

export default function BundlesPage() {
  const t = useT();
  const router = useRouter();
  const [bundles, setBundles] = useState<Bundle[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);

  const [, startTransition] = useTransition();

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const theme = useAppStore((s: { theme: string }) => s.theme);
  const [newColor, setNewColor] = useState(() => themeAccent(typeof window !== "undefined" ? (document.documentElement.getAttribute("data-theme") as string) : "obsidian"));

  const handleOpenCreate = useCallback(() => {
    setNewColor(themeAccent(theme));
    setCreateOpen(true);
  }, [theme]);

  /** Tint for decks saved before colours were theme-derived. This used to be a
   *  hardcoded violet (#8083ff) that ignored the active theme entirely, so those
   *  decks stayed violet under Cyberpunk, Sandstone, Mono and every other theme. */
  const fallbackColor = themeAccent(theme);

  const [newSubjectId, setNewSubjectId] = useState("");
  const [newTopicId, setNewTopicId] = useState("");
  const [subjects, setSubjects] = useState<{ id: string; name: string; color: string }[]>([]);

  // Edit modal
  const [editBundle, setEditBundle] = useState<Bundle | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editColor, setEditColor] = useState(() => themeAccent(theme));
  const [editSubjectId, setEditSubjectId] = useState("");
  const [editTopicId, setEditTopicId] = useState("");

  // Delete
  const [deleteTarget, setDeleteTarget] = useState<Bundle | null>(null);
  const [shareBusy, setShareBusy] = useState<string | null>(null);

  // Merge modal
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeTarget, setMergeTarget] = useState<Bundle | null>(null);


  // Realtime: bundles + subjects re-fetch on ANY table change.
  // Pending deletes survive refresh — hide bundles whose delete is still within the 5s undo window.
  const { pending: pendingRef, persistPending } = usePendingDeletes("openstudy:pendingBundleDeletes");
  const live = useLiveData(() => Promise.all([getBundles(), getSubjects()]), []);
  const applyLive = useCallback((data: typeof live) => {
    if (!data) return;
    const [b, s] = data;
    setBundles(b.filter((x) => !pendingRef.has(x.id)));
    setSubjects(s);
    setLoaded(true);
  }, [pendingRef]);
  useEffect(() => {
    startTransition(() => {
      applyLive(live);
    });
  }, [live, applyLive, startTransition]);

  // If the user refreshed during the 5s undo window, the timer is gone —
  // commit the pending deletes now (undo is no longer possible after reload).
  useEffect(() => {
    if (pendingRef.size === 0) return;
    const ids = [...pendingRef];
    const toCommit = async () => {
      let failed = 0;
      for (const id of ids) {
        try {
          await deleteBundle(id);
        } catch (err) {
          // The optimistic UI already hid the deck, so swallowing this would
          // read as a successful delete until the next refresh brought it back.
          failed++;
          console.error("[decks] Could not delete deck", id, err);
        }
        pendingRef.delete(id);
      }
      persistPending(pendingRef);
      if (failed) showToast("Failed to delete deck — it will reappear on refresh", "danger");
    };
    // give the live query a tick to hide them, then commit
    const tm = setTimeout(toCommit, 600);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        handleOpenCreate();
      }
      if (e.key === "Escape") {
        setCreateOpen(false);
        setEditBundle(null);
        setDeleteTarget(null);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [handleOpenCreate]);

  const handleCreate = async () => {
    if (!newName.trim()) return;
    try {
      const bundle = await createBundle({ name: newName.trim(), description: newDesc.trim() || undefined, color: newColor, topicId: newTopicId || null });
      setBundles((prev) => [{ ...(bundle as unknown as Bundle), topic: (bundle as unknown as { topic?: unknown }).topic ?? null, _count: { flashcards: 0 } } as unknown as Bundle, ...prev]);
      setCreateOpen(false);
      setNewName("");
      setNewDesc("");
      setNewColor(themeAccent(useAppStore.getState().theme));
      setNewSubjectId("");
      setNewTopicId("");
    } catch (e) {
      console.error("Failed to create bundle:", e);
      showToast("Failed to create bundle. Check console for details.", "danger");
    }
  };

  const handleEdit = async () => {
    if (!editBundle || !editName.trim()) return;
    setLoading(true);
    try {
      await updateBundle(editBundle.id, {
        name: editName.trim(),
        description: editDesc.trim() || undefined,
        color: editColor,
        topicId: editTopicId || null,
        subjectId: editSubjectId || null,
      });
      const [freshB, freshS] = await Promise.all([getBundles(), getSubjects()]);
      setBundles((freshB as Bundle[]).filter((x) => !pendingRef.has(x.id)));
      setSubjects(freshS);
      setEditBundle(null);
      showToast("Deck updated", "success");
    } catch (e) {
      console.error("Failed to edit bundle:", e);
      showToast("Failed to edit deck", "danger");
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const snapshot = deleteTarget;
    setDeleteTarget(null); // close modal immediately
    // Keep pending deletes in localStorage so a refresh before the 5s commit keeps the bundle hidden
    pendingRef.add(snapshot.id);
    persistPending(pendingRef);
    setBundles((prev) => prev.filter((b) => b.id !== snapshot.id));
    showUndo({
      message: `Bundle "${snapshot.name}" deleted`,
      duration: 5000,
      undo: async () => {
        pendingRef.delete(snapshot.id);
        persistPending(pendingRef);
        const fresh = await getBundles();
        setBundles(fresh.filter((b) => !pendingRef.has(b.id)));
      },
      onCommit: async () => {
        try {
          await deleteBundle(snapshot.id);
        } catch (e) {
          console.error("Failed to delete bundle:", e);
        } finally {
          pendingRef.delete(snapshot.id);
          persistPending(pendingRef);
        }
      },
    });
  };

  return (
    <div className="page-gutter cq space-y-8 pb-28">
      {/* Header */}
      <div className="rounded-2xl border border-[#1e293b] bg-[#111827] p-5 md:p-6 shadow-lg">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-fg">{t("nav.learn")}</p>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white md:text-3xl lg:text-[34px] lg:leading-tight">{t("page.bundles")}</h1>
            <p className="mt-2 text-sm text-muted-fg">{t("page.bundles.subtitle")}</p>
          </div>
          {!(loaded && bundles.length === 0) && (
            <div className="flex flex-wrap gap-2">
              {bundles.length >= 2 && (
                <Button variant="secondary" onClick={() => { setMergeTarget(null); setMergeOpen(true); }}>
                  <GitMerge size={16} />
                  {t("bundles.mergeDecks")}
                </Button>
              )}
              <Button variant="secondary" onClick={() => document.getElementById("share-import")?.click()}>
                <Upload size={16} />
                {t("ui.import_share")}
              </Button>
              <Button onClick={handleOpenCreate}>
                <Plus size={16} />{t("fc.newBundle")}</Button>
            </div>
          )}
          <input
            id="share-import"
            type="file"
            accept=".json,.csv,.tsv,.txt,.md,.markdown,application/json,text/csv,text/plain"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                const text = await f.text();
                const meta = parseCardsFileWithMetadata(text);
                let cards = meta.cards;
                let deckName = meta.name;
                let deckDesc = meta.description;
                const deckColor = meta.color;

                if (cards.length === 0) {
                  try {
                    const shared = parseSharedBundle(JSON.parse(text));
                    deckName = shared.name;
                    deckDesc = shared.description ?? undefined;
                    cards = shared.cards.map((c) => ({
                      front: c.front,
                      back: c.back,
                      description: c.description ?? undefined,
                      tags: c.tags ?? undefined,
                      kind: c.kind ?? undefined,
                      choices: c.choices ?? undefined,
                    }));
                  } catch {}
                }

                if (cards.length === 0) {
                  showToast("No valid flashcards found in file (supports JSON, CSV, TSV, TXT, MD)", "danger");
                  return;
                }

                const safeName = deckName || f.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ") || "Imported Deck";
                const created = await createBundle({ name: safeName, description: deckDesc, color: deckColor });
                await importCardsIntoBundle(created.id, cards);
                showToast(`Imported ${cards.length} cards into "${safeName}"`, "success");
                router.push("/bundles/" + created.id + "/cards");
              } catch (err) {
                console.error("Import failed:", err);
                showToast("Import failed: unable to process file.", "danger");
              }
            }}
          />
        </div>
      </div>

      {/* Grid */}
      {!loaded ? (
        <div className="auto-grid">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
              <Skeleton className="h-12 w-12 mb-4" />
              <Skeleton className="h-5 w-32 mb-2" />
              <Skeleton className="h-3 w-48" />
            </div>
          ))}
        </div>
      ) : bundles.length === 0 ? (
        <EmptyState
          icon={<Layers size={48} />}
          title={t("bundles.emptyTitle")}
          description={t("bundles.emptyDesc")}
          action={
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => document.getElementById("share-import")?.click()}>
                <Upload size={16} />
                {t("ui.import_share")}
              </Button>
              <Button onClick={handleOpenCreate}>
                <Plus size={16} />
                {t("bundles.createBundle")}
              </Button>
            </div>
          }
        />
      ) : (
        <div className="auto-grid">
          {bundles.map((bundle) => {
            // Theme-adaptive element color: the stored hex stays in the DB,
            // the rendered tint follows the active theme (mono → gray,
            // light/paper → darkened). Hooks can't run inside .map, so adapt
            // imperatively off the subscribed theme value.
            const raw = bundle.color || fallbackColor;
            const tint = adaptColor(raw, theme);
            return (
            <Link
              key={bundle.id}
              href={`/bundles/${bundle.id}/cards`}
              {...cardHoverHandlers(12)}
              className="spotlight-card cq-card group relative flex h-72 w-full flex-col justify-between overflow-hidden rounded-2xl border border-[#1e293b] bg-[#111827] p-6 text-start transition-colors duration-200 hover:border-[#6366f1]/50 shadow-lg will-change-transform"
              style={{ backgroundImage: `radial-gradient(140% 120% at 0% 0%, ${adaptAlpha(raw, theme, "14")}, transparent 55%)` }}
            >

              {/* Header: icon + quick actions */}
              <div className="flex items-start justify-between">
                <div
                  className="flex h-11 w-11 items-center justify-center rounded-xl text-lg font-black transition-transform duration-200 group-hover:scale-110"
                  style={{
                    backgroundColor: `${tint}1f`,
                    color: tint,
                    boxShadow: `inset 0 0 0 1px ${tint}3d`,
                  }}
                >
                  {bundle.name.charAt(0)}
                </div>
                <div className="flex -me-2 gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 max-md:opacity-100" onClick={(e) => e.preventDefault()}>
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      if (shareBusy) return;
                      setShareBusy(bundle.id);
                      try {
                        const json = await exportBundle(bundle.id);
                        const data = JSON.parse(json) as { name: string; description?: string | null; cards: { front: string; back: string; description?: string | null; tags?: string[]; kind?: string; choices?: string[] }[] };
                        if (!data.cards.length) {
                          showToast(`"${bundle.name}" has no cards yet — add cards before sharing.`, "warning");
                          return;
                        }
                        const payload = { name: data.name, ...(data.description ? { description: data.description } : {}), cards: data.cards.map((c) => ({ front: c.front, back: c.back, ...(c.description ? { description: c.description } : {}), ...(c.kind && c.kind !== "basic" ? { kind: c.kind as "cloze" | "choice" } : {}), ...(c.choices?.length ? { choices: c.choices } : {}), ...(c.tags?.length ? { tags: c.tags } : {}) })) };
                        const hash = await encodeShareCompressed(payload as Parameters<typeof encodeShareCompressed>[0]);
                        if (hash.length > SHARE_URL_LIMIT) {
                          // Too big for a link — download file instead (same as ShareBundleButton fallback)
                          const blob = new Blob([JSON.stringify({ app: "studymax-share", version: 1, ...payload }, null, 2)], { type: "application/json" });
                          const a = document.createElement("a");
                          a.href = URL.createObjectURL(blob);
                          a.download = data.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".studymax-bundle.json";
                          a.click();
                          URL.revokeObjectURL(a.href);
                          showToast("Deck too big for a link — downloaded file instead. Send the file.", "warning");
                        } else {
                          const url = `${window.location.origin}/share#${hash}`;
                          await navigator.clipboard.writeText(url).catch(() => {
                            const ta = document.createElement("textarea");
                            ta.value = url;
                            document.body.appendChild(ta);
                            ta.select();
                            document.execCommand("copy");
                            ta.remove();
                          });
                          showToast("Share link copied — works on any device", "success");
                        }
                      } catch {
                        showToast("Could not build share link", "danger");
                      } finally {
                        setShareBusy(null);
                      }
                    }}
                    aria-label={t("common.copyLink")}
                    title={t("share.copyLinkDesc")}
                    className="flex items-center gap-1 rounded-full px-1.5 text-[11px] font-bold uppercase tracking-widest text-muted-fg hover:text-primary disabled:opacity-50"
                    disabled={shareBusy === bundle.id}
                  >
                    <Link2 size={13} />
                    {shareBusy === bundle.id ? "…" : t("ui.share")}
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      router.push(`/bundles/${bundle.id}/cards`);
                    }}
                    aria-label={t("bundles.manageCards")}
                    title={t("bundles.manageCards")}
                    className="flex items-center gap-1 rounded-full px-1.5 text-[11px] font-bold uppercase tracking-widest text-muted-fg hover:text-primary"
                  >
                    <Layers size={13} />{t("ui.manage")}</button>
                  {bundles.length >= 2 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        setMergeTarget(bundle);
                        setMergeOpen(true);
                      }}
                      aria-label={t("bundles.mergeDecks")}
                      title={t("bundles.mergeDecks")}
                      className="rounded-full p-2.5 text-muted-fg transition-colors hover:bg-primary-container/15 hover:text-primary"
                    >
                      <GitMerge size={14} />
                    </button>
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setEditBundle(bundle);
                      setEditName(bundle.name);
                      setEditDesc(bundle.description || "");
                      setEditColor(bundle.color);
                      setEditSubjectId(bundle.subjectId || "");
                      setEditTopicId(bundle.topicId || "");
                    }}
                    aria-label={t("bundles.editBundle")}
                    className="rounded-full p-2.5 text-muted-fg transition-colors hover:bg-primary-container/15 hover:text-primary"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setDeleteTarget(bundle);
                    }}
                    aria-label={t("bundles.deleteBundle")}
                    className="rounded-full p-2.5 text-muted-fg transition-colors hover:bg-danger/10 hover:text-danger"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              {/* Content */}
              <div className="mt-3 min-w-0">
                <h3 className="truncate text-xl font-bold text-fg transition-colors group-hover:text-primary">
                  {bundle.name}
                </h3>
                {/* Topic badge */}
                {(bundle as unknown as { topic?: { name: string; subject?: { name: string } | null } | null }).topic && (
                  <p className="mt-1 text-[10px] font-bold uppercase tracking-widest text-muted-fg">
                    {(bundle as unknown as { topic: { subject?: { name: string } | null; name: string } }).topic.subject?.name
                      ? `${(bundle as unknown as { topic: { subject: { name: string } | null; name: string } }).topic.subject!.name} › `
                      : ""}
                    {(bundle as unknown as { topic: { name: string } }).topic.name}
                  </p>
                )}
                {bundle.description && (
                  <p className="mt-1.5 line-clamp-2 text-sm text-muted-fg">
                    {bundle.description}
                  </p>
                )}
              </div>

              {/* Footer — always-visible actions */}
              <div className="flex items-center justify-between gap-2" onClick={(e) => e.preventDefault()}>
                <span
                  className="rounded-full px-2.5 py-1 font-mono text-xs"
                  style={{ backgroundColor: `${tint}14`, color: tint }}
                >
                  {bundle._count.flashcards} card{bundle._count.flashcards !== 1 ? "s" : ""}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      router.push(`/bundles/${bundle.id}/cards`);
                    }}
                    className="py-2 text-xs font-bold uppercase tracking-widest text-primary hover:underline"
                  >{t("ui.manage_cards")}</button>
                  {bundle._count.flashcards > 0 && (
                    <span className="text-xs font-bold uppercase tracking-widest text-muted-fg group-hover:underline">
                      Study →
                    </span>
                  )}
                </div>
              </div>
            </Link>
            );
          })}
        </div>
      )}

      {/* Create Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title={t("modal.newBundle")}>
        <div className="space-y-6">
          <Input label={t("bundles.bundleNameShort")} placeholder="e.g. IELTS vocabulary" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <Input label={t("ui.description_optional")} placeholder={t("modal.briefDesc")} value={newDesc} onChange={(e) => setNewDesc(e.target.value)} />
          <BundleColorPicker value={newColor} onChange={setNewColor} />
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">Subject & topic (optional)</label>
            <SubjectTopicMenu
              subjects={subjects}
              subjectId={newSubjectId}
              topicId={newTopicId}
              onSubjectChange={setNewSubjectId}
              onTopicChange={setNewTopicId}
              subjectOptional
            />
          </div>
          <div className="flex justify-end gap-4 pt-4">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>{t("common.cancel")}</Button>
            <Button onClick={handleCreate} disabled={loading || !newName.trim()}>
              {loading ? "Creating..." : t("common.create")}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Edit Modal */}
      <Modal open={!!editBundle} onClose={() => setEditBundle(null)} title={t("bundles.editBundle")}>
        {editBundle && (
          <div className="space-y-6">
            <Input label={t("bundles.bundleNameShort")} value={editName} onChange={(e) => setEditName(e.target.value)} />
            <Input label={t("ui.description_optional")} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
            <BundleColorPicker value={editColor} onChange={setEditColor} />
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">Subject & topic (optional)</label>
              <SubjectTopicMenu
                subjects={subjects}
                subjectId={editSubjectId}
                topicId={editTopicId}
                onSubjectChange={setEditSubjectId}
                onTopicChange={setEditTopicId}
                subjectOptional
              />
            </div>
            <div className="flex justify-end gap-4 pt-4">
              <Button variant="ghost" onClick={() => setEditBundle(null)}>{t("common.cancel")}</Button>
              <Button onClick={handleEdit} disabled={loading || !editName.trim()}>{t("common.save")}</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation */}
      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title={t("bundles.deleteBundle")}>
        {deleteTarget && (
          <div className="space-y-6">
            <p className="text-sm text-muted-fg">
              Delete &quot;{deleteTarget.name}&quot; and all its flashcards? This cannot be undone.
            </p>
            <div className="flex justify-end gap-4 pt-2">
              <Button variant="ghost" onClick={() => setDeleteTarget(null)}>{t("common.cancel")}</Button>
              <Button variant="danger" onClick={handleDelete} disabled={loading}>{t("common.delete")}</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Merge Decks Modal */}
      <MergeDecksModal
        open={mergeOpen}
        onClose={() => {
          setMergeOpen(false);
          setMergeTarget(null);
        }}
        initialDeckId={mergeTarget?.id}
        bundles={bundles}
        onMerged={async () => {
          const fresh = await getBundles();
          setBundles(fresh.filter((x) => !pendingRef.has(x.id)));
        }}
      />

    </div>
  );
}
