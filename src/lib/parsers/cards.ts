// ─── Universal Flashcards Importer & Parser ───────────────────────────
// Parses flashcards from ANY file format:
// 1. JSON:
//    - Exported bundle objects: { name, description, color, cards: [...] }
//    - Direct array of cards: [ { front, back }, ... ]
//    - Question / Answer or Term / Definition JSON: [ { question, answer }, ... ]
//    - Quizlet JSON exports: { terms: [ { term, definition }, ... ] }
//    - Anki JSON exports: { notes: [ { fields: [front, back, ...], tags: [...] } ] }
//    - Key-Value dictionary maps: { "Term": "Definition" }
//    - Single card objects: { front: "...", back: "..." }
//    - Wrapped in Markdown code fences (```json ... ```)
//    - With UTF-8 Byte Order Mark (\uFEFF)
// 2. CSV / TSV / Delimited:
//    - RFC 4180 compliant with multi-line fields inside double quotes
//    - Auto-delimiter detection: Tab (\t), Comma (,), Semicolon (;), Pipe (|)
//    - Header-aware in English & Arabic (front/back, question/answer, term/definition, الوجه/الظهر, سؤال/جواب)
//    - Headerless fallback: Col 0 = Front, Col 1 = Back, Col 2 = Hint/Desc, Col 3+ = Tags
// 3. Markdown:
//    - Heading-based (## Front \n Back \n > hint) as exported by exportBundleMarkdown
//    - Q&A blocks (**Q:** Front \n **A:** Back or س: ... \n ج: ...)
//    - Flashcard list items (- Front :: Back or - Front - Back)

export interface ParsedCard {
  front: string;
  back: string;
  tags?: string[];
  description?: string;
  frontDescription?: string;
  backDescription?: string;
  kind?: "basic" | "cloze" | "choice";
  choices?: string[];
}

export interface ParsedCardsMetadataResult {
  name?: string;
  description?: string;
  color?: string;
  cards: ParsedCard[];
}

// ─── Header Matching Dictionaries ────────────────────────────────────

const FRONT_HEADERS = new Set([
  "front", "question", "q", "term", "prompt", "word", "concept", "title", "problem",
  "الوجه", "سؤال", "السؤال", "المصطلح", "الكلمة", "المفهوم",
]);

const BACK_HEADERS = new Set([
  "back", "answer", "a", "definition", "def", "response", "meaning", "explanation", "content", "solution",
  "الظهر", "جواب", "الجواب", "التعريف", "المعنى", "إجابة", "الإجابة", "الشرح",
]);

const DESCRIPTION_HEADERS = new Set([
  "description", "desc", "hint", "note", "notes", "extra",
  "الوصف", "ملاحظة", "ملاحظات", "تلميح",
]);

const FRONT_DESC_HEADERS = new Set([
  "frontdescription", "front_description", "frontdesc", "front_desc",
  "frontnote", "front_note", "fronthint", "front_hint",
  "front description", "front desc", "front note", "front hint",
  "وصف_الوجه", "تلميح_الوجه", "تلميح_السؤال",
]);

const BACK_DESC_HEADERS = new Set([
  "backdescription", "back_description", "backdesc", "back_desc",
  "backnote", "back_note", "backhint", "back_hint",
  "back description", "back desc", "back note", "back hint",
  "وصف_الظهر", "تلميح_الظهر", "تلميح_الجواب",
]);

const KIND_HEADERS = new Set([
  "kind", "type", "cardtype", "card_type", "النوع",
]);

const CHOICES_HEADERS = new Set([
  "choices", "options", "distractors", "wrong", "الخيارات", "خيارات",
]);

const TAG_HEADERS = new Set([
  "tags", "tag", "categories", "category", "labels", "وسوم", "وسم", "تصنيف",
]);

function parseKindCell(v: unknown): "basic" | "cloze" | "choice" | undefined {
  const t = String(v ?? "").trim().toLowerCase();
  if (!t) return undefined;
  if (t === "cloze" || t === "c" || t === "فراغات") return "cloze";
  if (t === "choice" || t === "mcq" || t === "multiple choice" || t === "multiple-choice" || t === "اختيار") return "choice";
  if (t === "basic" || t === "b" || t === "standard" || t === "بسيط") return "basic";
  return undefined;
}

function parseChoicesCell(v: unknown): string[] | undefined {
  if (Array.isArray(v)) {
    const list = v.map((x) => String(x).trim()).filter(Boolean);
    return list.length ? list : undefined;
  }
  const t = String(v ?? "").trim();
  if (!t) return undefined;
  const parts = t.includes("|") ? t.split("|") : t.includes(";") ? t.split(";") : t.split("\n");
  const out = parts.map((p) => p.trim()).filter(Boolean);
  return out.length ? out : undefined;
}

// ─── Normalizer for Card Objects ──────────────────────────────────────

export function normalizeCardObject(raw: unknown): ParsedCard | null {
  if (!raw || typeof raw !== "object") return null;

  // Case 1: Array of 2+ strings e.g. ["front", "back", "tag1 tag2"]
  if (Array.isArray(raw)) {
    if (raw.length >= 2) {
      const f = String(raw[0] ?? "").trim();
      const b = String(raw[1] ?? "").trim();
      if (!f || !b) return null;
      const desc = raw.length > 2 && raw[2] !== null && raw[2] !== undefined ? String(raw[2]).trim() || undefined : undefined;
      const tagStr = raw.length > 3 ? String(raw[3] ?? "").trim() : undefined;
      const tags = tagStr ? tagStr.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean) : undefined;
      return {
        front: f,
        back: b,
        ...(desc ? { description: desc } : {}),
        ...(tags && tags.length ? { tags } : {}),
      };
    }
    return null;
  }

  const o = raw as Record<string, unknown>;

  // Case 2: Anki JSON note format with "fields" array
  if (Array.isArray(o.fields) && o.fields.length >= 2) {
    const f = String(o.fields[0] ?? "").trim();
    const b = String(o.fields[1] ?? "").trim();
    if (f && b) {
      const desc = o.fields.length > 2 && o.fields[2] ? String(o.fields[2]).trim() || undefined : undefined;
      let tags: string[] | undefined;
      if (Array.isArray(o.tags)) {
        tags = o.tags.map(String).map((t) => t.trim()).filter(Boolean);
      } else if (typeof o.tags === "string" && o.tags.trim()) {
        tags = o.tags.split(/[,;\s]+/).map((t) => t.trim()).filter(Boolean);
      }
      return {
        front: f,
        back: b,
        ...(desc ? { description: desc } : {}),
        ...(tags && tags.length ? { tags } : {}),
      };
    }
  }

  // Case 3: Standard object mapping (case-insensitive lookup helper)
  const getField = (...keys: string[]): unknown => {
    for (const k of keys) {
      if (o[k] !== undefined && o[k] !== null) return o[k];
      const foundKey = Object.keys(o).find((ok) => ok.toLowerCase() === k.toLowerCase());
      if (foundKey && o[foundKey] !== undefined && o[foundKey] !== null) return o[foundKey];
    }
    return undefined;
  };

  const rawFront = getField(
    "front", "question", "q", "term", "prompt", "word", "concept", "title", "problem",
    "سؤال", "السؤال", "الوجه", "المصطلح", "الكلمة"
  );

  const rawBack = getField(
    "back", "answer", "a", "definition", "def", "response", "meaning", "explanation", "content", "solution",
    "جواب", "الجواب", "الظهر", "التعريف", "المعنى", "إجابة", "الإجابة"
  );

  const front = String(rawFront ?? "").trim();
  const back = String(rawBack ?? "").trim();
  if (!front || !back) return null;

  // Tags
  const tagVal = getField("tags", "tag", "categories", "category", "labels", "وسوم", "وسم");
  let tags: string[] | undefined;
  if (typeof tagVal === "string" && tagVal.trim()) {
    tags = tagVal.split(/[,;]+/).map((t) => t.trim()).filter(Boolean);
  } else if (Array.isArray(tagVal)) {
    tags = tagVal.map(String).map((t) => t.trim()).filter(Boolean);
  }

  // Front & Back Descriptions
  const rawFrontDesc = getField(
    "frontDescription", "front_description", "frontDesc", "front_desc", "front description", "وصف_الوجه"
  );
  const frontDescription = rawFrontDesc !== undefined ? String(rawFrontDesc).trim() || undefined : undefined;

  const rawBackDesc = getField(
    "backDescription", "back_description", "backDesc", "back_desc", "back description", "وصف_الظهر"
  );
  const backDescription = rawBackDesc !== undefined ? String(rawBackDesc).trim() || undefined : undefined;

  const rawDesc = getField(
    "description", "desc", "hint", "note", "notes", "extra", "الوصف", "ملاحظة", "تلميح"
  );
  const description = rawDesc !== undefined ? String(rawDesc).trim() || undefined : undefined;

  // Kind & Choices
  const rawKind = getField("kind", "type", "cardType", "card_type", "النوع");
  const kind = typeof rawKind === "string" ? parseKindCell(rawKind) : undefined;

  const rawChoices = getField("choices", "options", "distractors", "wrong", "الخيارات");
  const choices = parseChoicesCell(rawChoices);

  // Vocab-chunk format (curriculum-designer prompt): English definition,
  // example sentence, and grammatical category as first-class fields.
  // "meaning" doubles as a back-side alias, so only keep it separate when
  // the back didn't already come from it.
  const backCameFromMeaning =
    typeof rawBack === "string" &&
    String(o["meaning"] ?? o["Meaning"] ?? "").trim() !== "" &&
    back === String(o["meaning"] ?? o["Meaning"]).trim();
  const rawMeaning = getField("meaning", "definition", "gloss", "المعنى");
  const meaning =
    !backCameFromMeaning && typeof rawMeaning === "string" && rawMeaning.trim()
      ? rawMeaning.trim()
      : undefined;

  const rawExample = getField("example", "exampleSentence", "sentence", "usage", "مثال");
  const example =
    typeof rawExample === "string" && rawExample.trim() ? rawExample.trim() : undefined;

  // "type" doubles as a kind alias ("type": "cloze"), so only treat it as a
  // grammatical category when it doesn't parse as a card kind.
  const rawType = getField("type", "category", "grammar", "pos", "partOfSpeech");
  const type =
    typeof rawType === "string" && rawType.trim() && parseKindCell(rawType) === undefined
      ? rawType.trim()
      : undefined;

  return {
    front,
    back,
    ...(tags?.length ? { tags } : {}),
    ...(frontDescription ? { frontDescription } : {}),
    ...(backDescription ? { backDescription } : {}),
    ...(description ? { description } : {}),
    ...(meaning ? { meaning } : {}),
    ...(example ? { example } : {}),
    ...(type ? { type } : {}),
    ...(kind && kind !== "basic" ? { kind } : {}),
    ...(choices?.length ? { choices } : {}),
  };
}

// ─── JSON Parser ─────────────────────────────────────────────────────

function tryParseJson(cleanText: string): ParsedCardsMetadataResult | null {
  try {
    const val = JSON.parse(cleanText);
    if (!val) return null;

    // 1. Direct Array: [ {...}, {...} ]
    if (Array.isArray(val)) {
      const cards = val.map(normalizeCardObject).filter(Boolean) as ParsedCard[];
      return cards.length ? { cards } : null;
    }

    // 2. Object with cards list or nested bundle
    if (typeof val === "object") {
      const o = val as Record<string, unknown>;

      // Check known array property names
      const arrayKey = [
        "cards", "flashcards", "deck", "items", "data", "questions", "terms", "notes",
        "studiableItem", "studiableItems", "بطاقات", "أسئلة"
      ].find((k) => Array.isArray(o[k]));

      let targetArray: unknown[] | undefined = arrayKey ? (o[arrayKey] as unknown[]) : undefined;
      let deckObj: Record<string, unknown> | undefined;

      // Check nested deck object: { deck: { cards: [...] } }
      if (!targetArray && o.deck && typeof o.deck === "object" && !Array.isArray(o.deck)) {
        deckObj = o.deck as Record<string, unknown>;
        if (Array.isArray(deckObj.cards)) targetArray = deckObj.cards;
        else if (Array.isArray(deckObj.flashcards)) targetArray = deckObj.flashcards;
      }

      if (targetArray) {
        const cards = targetArray.map(normalizeCardObject).filter(Boolean) as ParsedCard[];
        if (cards.length > 0) {
          const name = String(o.name ?? o.title ?? o.bundleName ?? o.deckName ?? deckObj?.name ?? "").trim() || undefined;
          const description = String(o.description ?? o.desc ?? deckObj?.description ?? "").trim() || undefined;
          const color = String(o.color ?? deckObj?.color ?? "").trim() || undefined;
          return { name, description, color, cards };
        }
      }

      // Check if it's a single card object: { front: "...", back: "..." }
      const single = normalizeCardObject(o);
      if (single) {
        return { cards: [single] };
      }

      // Check if it's a Key-Value dictionary map: { "Term": "Definition", ... }
      const entries = Object.entries(o);
      if (entries.length > 0) {
        const kvCards: ParsedCard[] = [];
        for (const [k, v] of entries) {
          if (typeof v === "string" || typeof v === "number") {
            const front = k.trim();
            const back = String(v).trim();
            if (front && back) {
              kvCards.push({ front, back });
            }
          }
        }
        if (kvCards.length > 0) {
          return { cards: kvCards };
        }
      }
    }
  } catch {
    // Not JSON
  }
  return null;
}

// ─── Markdown Cards Parser ───────────────────────────────────────────

function tryParseMarkdownCards(text: string): ParsedCardsMetadataResult | null {
  const lines = text.split(/\r?\n/);
  let name: string | undefined;
  let description: string | undefined;

  // Format 1: Heading-based cards (## Front \n Back \n > hint), as in exportBundleMarkdown
  const headingCards: ParsedCard[] = [];
  let currentFront = "";
  let currentBackLines: string[] = [];
  let currentFrontDesc: string | undefined;
  let currentBackDesc: string | undefined;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmedLine = line.trim();

    // Bundle title: # Title
    if (trimmedLine.startsWith("# ") && !name) {
      name = trimmedLine.slice(2).trim();
      continue;
    }

    // Card header: ## Front or ### Front
    const hMatch = trimmedLine.match(/^#{2,3}\s+(?:\d+[\.\)]\s*)?(.+)$/);
    if (hMatch) {
      if (currentFront && currentBackLines.join("\n").trim()) {
        headingCards.push({
          front: currentFront,
          back: currentBackLines.join("\n").trim(),
          ...(currentFrontDesc ? { frontDescription: currentFrontDesc } : {}),
          ...(currentBackDesc ? { backDescription: currentBackDesc } : {}),
        });
      }
      currentFront = hMatch[1].trim();
      currentBackLines = [];
      currentFrontDesc = undefined;
      currentBackDesc = undefined;
      continue;
    }

    if (currentFront) {
      if (trimmedLine.startsWith("> ")) {
        const quote = trimmedLine.slice(2).trim();
        if (currentBackLines.length === 0 && !currentFrontDesc) {
          currentFrontDesc = quote;
        } else {
          currentBackDesc = quote;
        }
      } else {
        currentBackLines.push(line);
      }
    } else if (trimmedLine.startsWith("> ") && !description) {
      description = trimmedLine.slice(2).trim();
    }
  }

  if (currentFront && currentBackLines.join("\n").trim()) {
    headingCards.push({
      front: currentFront,
      back: currentBackLines.join("\n").trim(),
      ...(currentFrontDesc ? { frontDescription: currentFrontDesc } : {}),
      ...(currentBackDesc ? { backDescription: currentBackDesc } : {}),
    });
  }

  if (headingCards.length > 0) {
    return { name, description, cards: headingCards };
  }

  // Format 2: Q&A blocks (Q: Question \n A: Answer or **Q:** Question \n **A:** Answer)
  const qaCards: ParsedCard[] = [];
  let qText = "";
  let aLines: string[] = [];

  for (const line of lines) {
    const trimmedLine = line.trim();
    const qMatch = trimmedLine.match(/^(?:\*{0,2}(?:Q|Question|س|السؤال)[:：]?\*{0,2}[:：]?\s*)(.+)$/i);
    const aMatch = trimmedLine.match(/^(?:\*{0,2}(?:A|Answer|ج|الجواب|الإجابة)[:：]?\*{0,2}[:：]?\s*)(.+)$/i);

    if (qMatch) {
      if (qText && aLines.length) {
        qaCards.push({ front: qText, back: aLines.join("\n").trim() });
      }
      qText = qMatch[1].replace(/^\*+|\*+$/g, "").trim();
      aLines = [];
    } else if (aMatch && qText) {
      aLines.push(aMatch[1].replace(/^\*+|\*+$/g, "").trim());
    } else if (aLines.length > 0) {
      aLines.push(trimmedLine);
    }
  }
  if (qText && aLines.length) {
    qaCards.push({ front: qText, back: aLines.join("\n").trim() });
  }

  if (qaCards.length > 0) {
    return { name, description, cards: qaCards };
  }

  // Format 3: List items (- Front :: Back or - Front - Back)
  const listCards: ParsedCard[] = [];
  for (const line of lines) {
    const trimmedLine = line.replace(/^[\s*\-•>]+\s*/, "").trim();
    if (!trimmedLine) continue;

    let sep = "";
    if (trimmedLine.includes("::")) sep = "::";
    else if (trimmedLine.includes(" : ") || trimmedLine.includes(" :  ")) sep = " : ";
    else if (trimmedLine.includes(" - ") || trimmedLine.includes(" -- ")) sep = trimmedLine.includes(" -- ") ? " -- " : " - ";

    if (sep) {
      const parts = trimmedLine.split(sep);
      if (parts.length >= 2) {
        const f = parts[0].trim();
        const b = parts.slice(1).join(sep).trim();
        if (f && b) {
          listCards.push({ front: f, back: b });
        }
      }
    }
  }

  if (listCards.length >= 2) {
    return { name, description, cards: listCards };
  }

  return null;
}

// ─── Delimited (CSV / TSV) RFC-4180 Parser ───────────────────────────

function parseDelimitedRows(text: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  // Delimiter autodetection
  let tabCount = 0;
  let commaCount = 0;
  let semiCount = 0;
  let pipeCount = 0;
  let tempInQuotes = false;

  const sampleLimit = Math.min(text.length, 4096);
  for (let i = 0; i < sampleLimit; i++) {
    const ch = text[i];
    if (ch === '"') tempInQuotes = !tempInQuotes;
    else if (!tempInQuotes) {
      if (ch === "\t") tabCount++;
      else if (ch === ",") commaCount++;
      else if (ch === ";") semiCount++;
      else if (ch === "|") pipeCount++;
    }
  }

  let delimiter = ",";
  if (tabCount > commaCount && tabCount > semiCount && tabCount > pipeCount) delimiter = "\t";
  else if (semiCount > commaCount && semiCount > pipeCount) delimiter = ";";
  else if (pipeCount > commaCount) delimiter = "|";

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentCell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        currentRow.push(currentCell.trim());
        currentCell = "";
      } else if (ch === "\r") {
        // ignore CR
      } else if (ch === "\n") {
        currentRow.push(currentCell.trim());
        currentCell = "";
        if (currentRow.some((c) => c.length > 0)) {
          rows.push(currentRow);
        }
        currentRow = [];
      } else {
        currentCell += ch;
      }
    }
  }
  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((c) => c.length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

function processCsvRows(rows: string[][]): ParsedCard[] {
  if (rows.length === 0) return [];

  const firstRow = rows[0];
  if (firstRow.length < 2) return [];

  const cleanHeader = (s: string) => s.toLowerCase().replace(/[\s_]+/g, "");

  const h0 = cleanHeader(firstRow[0]);
  const h1 = cleanHeader(firstRow[1]);

  const isHeaderRow =
    (FRONT_HEADERS.has(h0) && BACK_HEADERS.has(h1)) ||
    (h0 === "q" && h1 === "a") ||
    (h0 === "front" && h1 === "back") ||
    (h0 === "question" && h1 === "answer") ||
    (h0 === "term" && h1 === "definition") ||
    (h0 === "سؤال" && h1 === "جواب") ||
    (h0 === "الوجه" && h1 === "الظهر");

  let descCol: number | undefined;
  let frontDescCol: number | undefined;
  let backDescCol: number | undefined;
  let kindCol: number | undefined;
  let choicesCol: number | undefined;
  let tagCols: number[] | undefined;
  let startIdx = 0;

  if (isHeaderRow) {
    startIdx = 1;
    tagCols = [];
    for (let i = 2; i < firstRow.length; i++) {
      const raw = firstRow[i].trim();
      const norm = cleanHeader(raw);
      if (FRONT_DESC_HEADERS.has(norm)) {
        if (frontDescCol === undefined) frontDescCol = i;
      } else if (BACK_DESC_HEADERS.has(norm)) {
        if (backDescCol === undefined) backDescCol = i;
      } else if (DESCRIPTION_HEADERS.has(norm)) {
        if (descCol === undefined) descCol = i;
      } else if (KIND_HEADERS.has(norm)) {
        if (kindCol === undefined) kindCol = i;
      } else if (CHOICES_HEADERS.has(norm)) {
        if (choicesCol === undefined) choicesCol = i;
      } else if (TAG_HEADERS.has(norm)) {
        tagCols.push(i);
      } else {
        // Any other trailing header treated as tags
        tagCols.push(i);
      }
    }
  }

  const result: ParsedCard[] = [];

  for (let r = startIdx; r < rows.length; r++) {
    const cells = rows[r];
    if (cells.length < 2) continue;

    const front = cells[0].trim();
    const back = cells[1].trim();
    if (!front || !back) continue;

    // Check if subsequent row looks like duplicate header (e.g. concatenated CSVs)
    if (r > 0 && !tagCols && cleanHeader(front) === "front" && cleanHeader(back) === "back") {
      continue;
    }

    let tags: string[] | undefined;
    let description: string | undefined;
    let frontDescription: string | undefined;
    let backDescription: string | undefined;
    let kind: "basic" | "cloze" | "choice" | undefined;
    let choices: string[] | undefined;

    if (tagCols) {
      if (frontDescCol !== undefined && frontDescCol < cells.length) {
        const d = cells[frontDescCol].trim();
        if (d) frontDescription = d;
      }
      if (backDescCol !== undefined && backDescCol < cells.length) {
        const d = cells[backDescCol].trim();
        if (d) backDescription = d;
      }
      if (descCol !== undefined && descCol < cells.length) {
        const d = cells[descCol].trim();
        if (d) description = d;
      }
      if (kindCol !== undefined && kindCol < cells.length) {
        kind = parseKindCell(cells[kindCol]);
      }
      if (choicesCol !== undefined && choicesCol < cells.length) {
        choices = parseChoicesCell(cells[choicesCol]);
      }
      const tagCells = tagCols.filter((i) => i < cells.length).map((i) => cells[i]);
      if (tagCells.length) {
        tags = tagCells
          .flatMap((c) => (c.includes(",") ? c.split(",") : c.split(/[,;\s]+/)))
          .map((t) => t.trim())
          .filter(Boolean);
      }
    } else if (cells.length > 2) {
      // Headerless: col 2 is description if col 3 exists, or tags
      if (cells.length > 3) {
        description = cells[2].trim() || undefined;
        tags = cells
          .slice(3)
          .flatMap((c) => c.split(/[,;\s]+/))
          .map((t) => t.trim())
          .filter(Boolean);
      } else {
        // 3 columns: check if col 2 looks like a tag (comma/space separated short strings) or description
        const c2 = cells[2].trim();
        if (c2) {
          if (c2.includes(",") || c2.includes(" ")) {
            tags = c2.split(/[,;\s]+/).map((t) => t.trim()).filter(Boolean);
          } else {
            description = c2;
          }
        }
      }
    }

    result.push({
      front,
      back,
      ...(tags?.length ? { tags } : {}),
      ...(frontDescription ? { frontDescription } : {}),
      ...(backDescription ? { backDescription } : {}),
      ...(description ? { description } : {}),
      ...(kind && kind !== "basic" ? { kind } : {}),
      ...(choices?.length ? { choices } : {}),
    });
  }

  return result;
}

// ─── Main Exported Parsers ───────────────────────────────────────────

export function parseCardsFileWithMetadata(raw: string): ParsedCardsMetadataResult {
  if (!raw) return { cards: [] };

  // 1. Strip UTF-8 Byte Order Mark (BOM)
  let cleaned = raw.replace(/^\uFEFF/, "").trim();
  if (!cleaned) return { cards: [] };

  // 2. Strip Markdown code fences (e.g. ```json ... ```)
  const fenceMatch = cleaned.match(/^```(?:[a-zA-Z0-9_-]+)?\s*([\s\S]*?)\s*```$/);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  } else {
    cleaned = cleaned.replace(/^```(?:[a-zA-Z0-9_-]+)?\s*/i, "").replace(/\s*```$/i, "").trim();
  }
  if (!cleaned) return { cards: [] };

  // 3. Try JSON (handles bundle objects, arrays, Quizlet, Anki, key-value maps)
  if (cleaned.startsWith("{") || cleaned.startsWith("[")) {
    const jsonRes = tryParseJson(cleaned);
    if (jsonRes && jsonRes.cards.length > 0) {
      return jsonRes;
    }
  }

  // Also try JSON if not starting with { / [ due to comments/whitespace
  const jsonFallback = tryParseJson(cleaned);
  if (jsonFallback && jsonFallback.cards.length > 0) {
    return jsonFallback;
  }

  // 4. Try Markdown flashcards
  const mdRes = tryParseMarkdownCards(cleaned);
  if (mdRes && mdRes.cards.length > 0) {
    return mdRes;
  }

  // 5. Try Delimited (CSV, TSV, Semicolon, Pipe)
  const rows = parseDelimitedRows(cleaned);
  const csvCards = processCsvRows(rows);
  if (csvCards.length > 0) {
    return { cards: csvCards };
  }

  return { cards: [] };
}

export function parseCardsFile(raw: string): ParsedCard[] {
  return parseCardsFileWithMetadata(raw).cards;
}
