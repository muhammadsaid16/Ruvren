import { describe, expect, it } from "vitest";
import { parseQuizletText } from "@/lib/importers/quizlet";
import { parseCsvTsvContent, parseMarkdownNoteContent } from "@/lib/importers/csv-md";
import { formatFsrsInterval } from "@/lib/fsrs";

describe("Quizlet & Delimited Text Parser", () => {
  it("parses tab-separated Quizlet lines correctly", () => {
    const text = `React\tA JavaScript library for building user interfaces\nNext.js\tThe React Framework for the Web`;
    const cards = parseQuizletText(text, { delimiter: "\t" });
    expect(cards).toHaveLength(2);
    expect(cards[0].front).toBe("React");
    expect(cards[0].back).toBe("A JavaScript library for building user interfaces");
    expect(cards[1].front).toBe("Next.js");
  });

  it("parses custom dash delimited lines", () => {
    const text = `State - Component data that changes over time\nProps - Properties passed to children`;
    const cards = parseQuizletText(text, { delimiter: "custom-dash" });
    expect(cards).toHaveLength(2);
    expect(cards[0].front).toBe("State");
    expect(cards[0].back).toBe("Component data that changes over time");
  });
});

describe("CSV / TSV & Markdown Importer", () => {
  it("auto-detects headers and parses CSV flashcards", () => {
    const csv = `Front,Back,Description\nVirtual DOM,Lightweight copy of real DOM,Used for diffing\nJSX,Syntax extension for JS,Compiles to React.createElement`;
    const cards = parseCsvTsvContent(csv, "cards.csv");
    expect(cards).toHaveLength(2);
    expect(cards[0].front).toBe("Virtual DOM");
    expect(cards[0].back).toBe("Lightweight copy of real DOM");
    expect(cards[0].description).toBe("Used for diffing");
  });

  it("parses Markdown content into structured note", () => {
    const md = `# React Server Components\n\nServer components run only on the server. #react #nextjs`;
    const note = parseMarkdownNoteContent(md, "rsc-notes.md");
    expect(note.title).toBe("React Server Components");
    expect(note.tags).toContain("react");
    expect(note.tags).toContain("nextjs");
  });
});

describe("FSRS Interval Formatter", () => {
  it("formats fractional days into human readable interval badges", () => {
    expect(formatFsrsInterval(0.007)).toBe("10m");
    expect(formatFsrsInterval(0.25)).toBe("6h");
    expect(formatFsrsInterval(1.5)).toBe("1.5d");
    expect(formatFsrsInterval(4)).toBe("4d");
    expect(formatFsrsInterval(9)).toBe("9d");
    expect(formatFsrsInterval(75)).toBe("2.5mo");
    expect(formatFsrsInterval(400)).toBe("1.1y");
  });
});

import { parseCardsFile, parseCardsFileWithMetadata } from "@/lib/parsers/cards";

describe("Universal Flashcards Parser (parseCardsFile)", () => {
  it("parses exported bundle JSON objects (with metadata)", () => {
    const json = JSON.stringify({
      name: "Biology 101",
      description: "Cellular structures",
      color: "#ff5722",
      cards: [
        { front: "Mitochondria", back: "Powerhouse of the cell", description: "ATP synthesis" },
        { front: "Ribosome", back: "Protein synthesis" },
      ],
    });
    const res = parseCardsFileWithMetadata(json);
    expect(res.name).toBe("Biology 101");
    expect(res.description).toBe("Cellular structures");
    expect(res.cards).toHaveLength(2);
    expect(res.cards[0].front).toBe("Mitochondria");
    expect(res.cards[0].back).toBe("Powerhouse of the cell");
    expect(res.cards[0].description).toBe("ATP synthesis");
  });

  it("handles UTF-8 BOM in JSON", () => {
    const rawWithBom = "\uFEFF" + JSON.stringify([
      { front: "Atom", back: "Basic unit of matter" },
    ]);
    const cards = parseCardsFile(rawWithBom);
    expect(cards).toHaveLength(1);
    expect(cards[0].front).toBe("Atom");
  });

  it("parses Key-Value dictionary maps", () => {
    const json = JSON.stringify({
      "What is H2O?": "Water",
      "What is NaCl?": "Sodium chloride (salt)",
    });
    const cards = parseCardsFile(json);
    expect(cards).toHaveLength(2);
    expect(cards[0].front).toBe("What is H2O?");
    expect(cards[0].back).toBe("Water");
  });

  it("parses Quizlet style terms JSON", () => {
    const json = JSON.stringify({
      terms: [
        { term: "Bonjour", definition: "Hello in French" },
        { term: "Merci", definition: "Thank you" },
      ],
    });
    const cards = parseCardsFile(json);
    expect(cards).toHaveLength(2);
    expect(cards[0].front).toBe("Bonjour");
    expect(cards[0].back).toBe("Hello in French");
  });

  it("parses Anki style notes JSON", () => {
    const json = JSON.stringify({
      notes: [
        { fields: ["Hola", "Hello", "Greeting"], tags: ["spanish", "vocab"] },
      ],
    });
    const cards = parseCardsFile(json);
    expect(cards).toHaveLength(1);
    expect(cards[0].front).toBe("Hola");
    expect(cards[0].back).toBe("Hello");
    expect(cards[0].description).toBe("Greeting");
    expect(cards[0].tags).toEqual(["spanish", "vocab"]);
  });

  it("parses Arabic headers and values in CSV", () => {
    const csv = `السؤال,الجواب,تلميح\nما هي عاصمة مصر؟,القاهرة,مدينة الألف مئذنة\nما هي عاصمة فرنسا؟,باريس,مدينة النور`;
    const cards = parseCardsFile(csv);
    expect(cards).toHaveLength(2);
    expect(cards[0].front).toBe("ما هي عاصمة مصر؟");
    expect(cards[0].back).toBe("القاهرة");
    expect(cards[0].description).toBe("مدينة الألف مئذنة");
  });

  it("parses Markdown bundle exports", () => {
    const md = `# Web Development\n> Basics of the web\n\n## 1. HTML\nHyperText Markup Language\n> Structure\n\n## 2. CSS\nCascading Style Sheets`;
    const res = parseCardsFileWithMetadata(md);
    expect(res.name).toBe("Web Development");
    expect(res.description).toBe("Basics of the web");
    expect(res.cards).toHaveLength(2);
    expect(res.cards[0].front).toBe("HTML");
    expect(res.cards[0].back).toBe("HyperText Markup Language");
    expect(res.cards[1].front).toBe("CSS");
  });

  it("parses Markdown Q&A format", () => {
    const md = `**Q:** What is JavaScript?\n**A:** A versatile programming language.\n\n**Q:** What is DOM?\n**A:** Document Object Model.`;
    const cards = parseCardsFile(md);
    expect(cards).toHaveLength(2);
    expect(cards[0].front).toBe("What is JavaScript?");
    expect(cards[0].back).toBe("A versatile programming language.");
  });

  it("parses multi-line CSV with quotes", () => {
    const csv = `"Multi-line\nFront","Line 1\nLine 2\nBack"\nSimple,Back`;
    const cards = parseCardsFile(csv);
    expect(cards).toHaveLength(2);
    expect(cards[0].front).toBe("Multi-line\nFront");
    expect(cards[0].back).toBe("Line 1\nLine 2\nBack");
  });
});

