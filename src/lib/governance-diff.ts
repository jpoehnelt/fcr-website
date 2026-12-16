export interface WordToken {
  type: "equal" | "add" | "remove";
  text: string;
}

export type DiffBlock =
  | { type: "equal"; text: string }
  | { type: "add"; text: string }
  | { type: "remove"; text: string }
  | {
      type: "modify";
      leftText: string;
      rightText: string;
      tokens: WordToken[];
    };

export interface DiffResult {
  blocks: DiffBlock[];
  addedWords: number;
  removedWords: number;
  changedBlocks: number;
  unchangedBlocks: number;
  identical: boolean;
}

const MAX_WORD_LCS_TOKENS = 1200;
const MAX_PARAGRAPH_LCS_COUNT = 250;

/**
 * Splits normalized document text into non-empty trimmed paragraphs.
 */
export function splitParagraphs(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0);
}

/**
 * Tokenizes a paragraph into alternating word/punctuation and whitespace tokens
 * so inline diffs preserve spacing cleanly.
 */
function tokenizeWords(text: string): string[] {
  return text.match(/\S+|\s+/g) ?? [];
}

function countNonWhitespaceWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

type LcsOp<T> = { type: "equal" | "add" | "remove"; value: T };

function computeLcsOps<T>(left: readonly T[], right: readonly T[]): LcsOp<T>[] {
  const m = left.length;
  const n = right.length;

  // Guard against quadratic memory/time on unusually large inputs.
  if (
    (left === right && m === n) ||
    m * n === 0
  ) {
    if (m === 0 && n === 0) return [];
    if (m === 0) return right.map((value) => ({ type: "add", value }));
    if (n === 0) return left.map((value) => ({ type: "remove", value }));
  }

  const dp = new Uint32Array((m + 1) * (n + 1));
  const width = n + 1;

  for (let i = m - 1; i >= 0; i--) {
    const rowOffset = i * width;
    const nextRowOffset = (i + 1) * width;
    for (let j = n - 1; j >= 0; j--) {
      if (left[i] === right[j]) {
        dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
      } else {
        const down = dp[nextRowOffset + j];
        const rightCell = dp[rowOffset + j + 1];
        dp[rowOffset + j] = down >= rightCell ? down : rightCell;
      }
    }
  }

  const ops: LcsOp<T>[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (left[i] === right[j]) {
      ops.push({ type: "equal", value: left[i] });
      i++;
      j++;
    } else if (dp[(i + 1) * width + j] >= dp[i * width + (j + 1)]) {
      ops.push({ type: "remove", value: left[i] });
      i++;
    } else {
      ops.push({ type: "add", value: right[j] });
      j++;
    }
  }
  while (i < m) {
    ops.push({ type: "remove", value: left[i] });
    i++;
  }
  while (j < n) {
    ops.push({ type: "add", value: right[j] });
    j++;
  }

  return ops;
}

/**
 * Merges consecutive identical-type tokens to keep DOM rendering compact.
 */
function mergeWordTokens(ops: LcsOp<string>[]): WordToken[] {
  const merged: WordToken[] = [];
  for (const op of ops) {
    const last = merged[merged.length - 1];
    if (last && last.type === op.type) {
      last.text += op.value;
    } else {
      merged.push({ type: op.type, text: op.value });
    }
  }
  return merged;
}

function diffParagraphPair(leftText: string, rightText: string): {
  tokens: WordToken[] | null;
  addedWords: number;
  removedWords: number;
} {
  const leftTokens = tokenizeWords(leftText);
  const rightTokens = tokenizeWords(rightText);

  if (
    leftTokens.length > MAX_WORD_LCS_TOKENS ||
    rightTokens.length > MAX_WORD_LCS_TOKENS
  ) {
    return {
      tokens: null,
      addedWords: countNonWhitespaceWords(rightText),
      removedWords: countNonWhitespaceWords(leftText),
    };
  }

  const ops = computeLcsOps(leftTokens, rightTokens);
  const tokens = mergeWordTokens(ops);

  let addedWords = 0;
  let removedWords = 0;
  for (const token of tokens) {
    if (token.type === "add") {
      addedWords += countNonWhitespaceWords(token.text);
    } else if (token.type === "remove") {
      removedWords += countNonWhitespaceWords(token.text);
    }
  }

  return { tokens, addedWords, removedWords };
}

/**
 * Computes a paragraph-and-word diff between two normalized policy documents.
 */
export function computeDocumentDiff(
  baseText: string,
  compareText: string,
): DiffResult {
  const leftParas = splitParagraphs(baseText);
  const rightParas = splitParagraphs(compareText);

  if (leftParas.length === 0 && rightParas.length === 0) {
    return {
      blocks: [],
      addedWords: 0,
      removedWords: 0,
      changedBlocks: 0,
      unchangedBlocks: 0,
      identical: true,
    };
  }

  // Fallback for very long documents beyond paragraph LCS limit.
  const paraOps: LcsOp<string>[] =
    leftParas.length > MAX_PARAGRAPH_LCS_COUNT ||
    rightParas.length > MAX_PARAGRAPH_LCS_COUNT
      ? [
          ...leftParas.map((value) => ({ type: "remove" as const, value })),
          ...rightParas.map((value) => ({ type: "add" as const, value })),
        ]
      : computeLcsOps(leftParas, rightParas);

  const blocks: DiffBlock[] = [];
  let addedWords = 0;
  let removedWords = 0;
  let changedBlocks = 0;
  let unchangedBlocks = 0;

  let idx = 0;
  while (idx < paraOps.length) {
    const op = paraOps[idx];
    if (op.type === "equal") {
      blocks.push({ type: "equal", text: op.value });
      unchangedBlocks++;
      idx++;
      continue;
    }

    // Collect contiguous remove + add hunk so matching paragraphs get word diffs.
    const removes: string[] = [];
    const adds: string[] = [];
    while (idx < paraOps.length && paraOps[idx].type !== "equal") {
      if (paraOps[idx].type === "remove") {
        removes.push(paraOps[idx].value);
      } else {
        adds.push(paraOps[idx].value);
      }
      idx++;
    }

    const pairedCount = Math.min(removes.length, adds.length);
    for (let k = 0; k < pairedCount; k++) {
      const leftText = removes[k];
      const rightText = adds[k];
      const wordDiff = diffParagraphPair(leftText, rightText);
      addedWords += wordDiff.addedWords;
      removedWords += wordDiff.removedWords;

      if (wordDiff.tokens) {
        blocks.push({
          type: "modify",
          leftText,
          rightText,
          tokens: wordDiff.tokens,
        });
        changedBlocks++;
      } else {
        blocks.push({ type: "remove", text: leftText });
        blocks.push({ type: "add", text: rightText });
        changedBlocks += 2;
      }
    }

    for (let k = pairedCount; k < removes.length; k++) {
      const text = removes[k];
      blocks.push({ type: "remove", text });
      removedWords += countNonWhitespaceWords(text);
      changedBlocks++;
    }

    for (let k = pairedCount; k < adds.length; k++) {
      const text = adds[k];
      blocks.push({ type: "add", text });
      addedWords += countNonWhitespaceWords(text);
      changedBlocks++;
    }
  }

  return {
    blocks,
    addedWords,
    removedWords,
    changedBlocks,
    unchangedBlocks,
    identical: changedBlocks === 0,
  };
}

export interface TextSegment {
  kind: "text" | "todo";
  text: string;
}

const TODO_MARKER_REGEX = /(\[TODO:[^\]]+\])/g;

/**
 * Splits text into plain text segments and inline `[TODO: ...]` decision markers.
 */
export function splitTodoSegments(text: string): TextSegment[] {
  const parts = text.split(TODO_MARKER_REGEX);
  const segments: TextSegment[] = [];
  for (const part of parts) {
    if (!part) continue;
    segments.push({
      kind: part.startsWith("[TODO:") && part.endsWith("]") ? "todo" : "text",
      text: part,
    });
  }
  return segments;
}

/**
 * Counts `[TODO: ...]` markers in a policy version string.
 */
export function countTodoMarkers(text: string): number {
  const matches = text.match(/\[TODO:[^\]]+\]/g);
  return matches ? matches.length : 0;
}

const LEADING_HEADING_REGEX =
  /^((?:SUBJECT|PURPOSE|AUTHORITY|EFFECTIVE DATE|DATE|RESOLUTION|PRESIDENT[’']S CERTIFICATION|ACCOUNTING POLICIES|BUDGETING POLICIES|FINANCIAL REPORTING POLICIES|Collection Philosophy|Purpose):|(?:Section\s+\d+(?:\.\d+)?(?:\s+[A-Z][A-Za-z0-9/’'&\-\s]{1,50}\.)?|\d{1,2}\.\s+[A-Z][A-Za-z0-9/()'’&\-\s]{1,55}\.|\([a-zA-Z0-9.]+\)|[a-h]\)))\s+([\s\S]*)$/;

/**
 * Separates a leading policy label or numbered clause title from its body text.
 */
export function splitLeadingHeading(text: string): {
  heading: string | null;
  body: string;
} {
  const match = text.match(LEADING_HEADING_REGEX);
  if (!match) {
    return { heading: null, body: text };
  }
  return {
    heading: match[1],
    body: match[2],
  };
}

/**
 * Classifies plain-text policy paragraphs (for legacy Markdown snapshots)
 * into outline indentation depth and optional bullet list items.
 */
export function classifyTextParagraph(text: string): {
  depth: number;
  bulletItems: string[] | null;
} {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length > 0 && lines.every((line) => /^[-*]\s+/.test(line))) {
    return {
      depth: 1,
      bulletItems: lines.map((line) => line.replace(/^[-*]\s+/, "")),
    };
  }

  const trimmed = text.trim();
  if (/^\([a-hj-z]\)\s+/.test(trimmed)) {
    return { depth: 1, bulletItems: null };
  }
  if (/^(?:\((?:\d+|i{1,3}|iv|v|vi{0,3}|ix|x)\)|[a-h]\))\s+/i.test(trimmed)) {
    return { depth: 2, bulletItems: null };
  }
  if (/^\([A-Z]\)\s+/.test(trimmed)) {
    return { depth: 3, bulletItems: null };
  }

  return { depth: 0, bulletItems: null };
}

export type CrsTextSegment =
  | { kind: "text"; text: string }
  | { kind: "crs"; text: string; section: string; href: string };

const CRS_CITATION_REGEX =
  /(?<![0-9.-])(?:C\.R\.S\.?\s+)?((?:38-33(?:\.3)?|7-1\d\d|24-71\.3)-\d+(?:\.\d+)?)(?![0-9]|\.\d)(?:\([0-9a-zA-Z.]+\)|\s\(\d[0-9a-zA-Z.]*\))*/g;

/**
 * Builds the canonical colorado.public.law URL for a C.R.S. section number.
 */
export function getCrsUrl(section: string): string {
  return `https://colorado.public.law/statutes/crs_${section}`;
}

/**
 * Splits text into plain text segments and linked Colorado Revised Statutes citations.
 */
export function splitCrsSegments(text: string): CrsTextSegment[] {
  if (!text) return [];
  const segments: CrsTextSegment[] = [];
  let cursor = 0;

  for (const match of text.matchAll(CRS_CITATION_REGEX)) {
    const start = match.index ?? 0;
    const fullMatch = match[0];
    const section = match[1];
    if (start > cursor) {
      segments.push({ kind: "text", text: text.slice(cursor, start) });
    }
    segments.push({
      kind: "crs",
      text: fullMatch,
      section,
      href: getCrsUrl(section),
    });
    cursor = start + fullMatch.length;
  }

  if (cursor < text.length) {
    segments.push({ kind: "text", text: text.slice(cursor) });
  }

  return segments;
}
