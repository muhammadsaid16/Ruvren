import { describe, it, expect } from "vitest";
import {
  cardKind,
  extractClozeAnswers,
  isCloze,
  maskCloze,
  unmaskCloze,
  speechCloze,
  parseClozeSpans,
  formatCardFront,
  shuffled,
  cleanChoices,
  cleanDistractors,
  getChoiceOptions,
  ensureChoiceAnswer,
} from "@/lib/card-kinds";

describe("card kinds", () => {
  it("treats missing/unknown kind as basic", () => {
    expect(cardKind({})).toBe("basic");
    expect(cardKind({ kind: null })).toBe("basic");
    expect(cardKind({ kind: "weird" })).toBe("basic");
    expect(cardKind({ kind: "cloze" })).toBe("cloze");
    expect(cardKind({ kind: "choice" })).toBe("choice");
  });

  it("extracts simple and Anki-style cloze answers", () => {
    expect(extractClozeAnswers("Paris is {{the capital}} of France")).toEqual([
      "the capital",
    ]);
    expect(extractClozeAnswers("{{c1::Paris}} fell in {{c2::1792::year}}")).toEqual([
      "Paris",
      "1792",
    ]);
    expect(extractClozeAnswers("no blanks here")).toEqual([]);
  });

  it("detects cloze fronts", () => {
    expect(isCloze("x {{y}}")).toBe(true);
    expect(isCloze("plain")).toBe(false);
  });

  it("masks spans, keeping hints", () => {
    expect(maskCloze("Paris is {{the capital}}")).toBe("Paris is ▯▯▯");
    expect(maskCloze("{{c1::1792::year}} was key")).toBe("▯▯▯ (year) was key");
  });

  it("unmasks spans cleanly", () => {
    expect(unmaskCloze("The heart {{block}} is nah.")).toBe("The heart block is nah.");
    expect(unmaskCloze("{{c1::Paris::city}} is {{c2::nice}}")).toBe("Paris is nice");
  });

  it("formats cloze for speech synthesis", () => {
    expect(speechCloze("The heart {{block}} is nah.")).toBe("The heart blank is nah.");
    expect(speechCloze("{{c1::1792::year}} was key")).toBe("blank, hint: year was key");
  });

  it("parses cloze spans for rich display", () => {
    expect(parseClozeSpans("The heart {{block}} is nah.")).toEqual([
      { text: "The heart ", isBlank: false },
      { text: "block", isBlank: true, hint: undefined },
      { text: " is nah.", isBlank: false },
    ]);
    expect(parseClozeSpans("{{c1::1792::year}} was key")).toEqual([
      { text: "1792", isBlank: true, hint: "year" },
      { text: " was key", isBlank: false },
    ]);
  });

  it("formats card front appropriately", () => {
    expect(formatCardFront({ front: "The heart {{block}} is nah.", kind: "cloze" })).toBe("The heart ▯▯▯ is nah.");
    expect(formatCardFront({ front: "The heart {{block}} is nah.", kind: "basic" })).toBe("The heart ▯▯▯ is nah.");
    expect(formatCardFront({ front: "Normal question", kind: "basic" })).toBe("Normal question");
  });

  it("shuffles without mutating", () => {
    const src = ["a", "b", "c", "d"];
    const out = shuffled(src);
    expect(out).toHaveLength(4);
    expect([...out].sort()).toEqual(["a", "b", "c", "d"]);
    expect(src).toEqual(["a", "b", "c", "d"]);
  });

  it("cleans choice lists", () => {
    expect(cleanChoices([" a ", "", "A", "b", "  "])).toEqual(["a", "b"]);
  });

  it("cleans distractors by dropping duplicates and excluding correct answer", () => {
    expect(cleanDistractors(["yes", "maybe", "idk", "No"], "No")).toEqual(["yes", "maybe", "idk"]);
    expect(cleanDistractors(["yes", "maybe", "NO", "idk"], "no")).toEqual(["yes", "maybe", "idk"]);
    expect(cleanDistractors(["a", "b", "a"])).toEqual(["a", "b"]);
  });

  it("gets full choice options including correct answer exactly once", () => {
    expect(getChoiceOptions("No", ["yes", "maybe", "idk"])).toEqual(["No", "yes", "maybe", "idk"]);
    expect(getChoiceOptions("No", ["No", "yes", "maybe"])).toEqual(["No", "yes", "maybe"]);
    expect(getChoiceOptions("No", null)).toEqual(["No"]);
  });

  it("ensures correct answer is present in choices list", () => {
    expect(ensureChoiceAnswer(["yes", "maybe", "idk"], "No")).toEqual(["yes", "maybe", "idk", "No"]);
    expect(ensureChoiceAnswer(["yes", "No", "maybe"], "no")).toEqual(["yes", "No", "maybe"]);
    expect(ensureChoiceAnswer(["yes", "maybe"], "")).toEqual(["yes", "maybe"]);
  });
});
