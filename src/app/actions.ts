// ─────────────────────────────────────────────────────────────────
// actions.ts — barrel over the data layer.
//
// This was one 2,694-line module holding every domain at once, so every
// feature touched the same file. The implementation now lives in
// src/lib/data/<domain>.ts and this file only re-exports it, keeping
// the ~45 callers that import "@/app/actions" working unchanged.
// ─────────────────────────────────────────────────────────────────

export * from "@/lib/data/subjects";
export * from "@/lib/data/topics";
export * from "@/lib/data/notes";
export * from "@/lib/data/flashcards";
export * from "@/lib/data/sessions";
export * from "@/lib/data/stats";
export * from "@/lib/data/bundles";
export * from "@/lib/data/goals";
export * from "@/lib/data/transfer";
export * from "@/lib/data/studyos";
