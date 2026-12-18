export interface WordToken {
  type: "equal" | "add" | "remove";
  text: string;
}

export type DiffBlock =
  | { type: "equal"; text: string; leftIndex: number; rightIndex: number }
  | { type: "add"; text: string; rightIndex: number }
  | { type: "remove"; text: string; leftIndex: number }
  | {
      type: "modify";
      leftText: string;
      rightText: string;
      tokens: WordToken[];
      leftIndex: number;
      rightIndex: number;
      leftCount: number;
      rightCount: number;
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
const MAX_HUNK_DP_CELLS = 65_000;
const PARAGRAPH_MATCH_THRESHOLD = 0.28;
const MAX_PARAGRAPH_MERGE_GROUP = 4;
const MERGE_COMPONENT_MIN_SIM = 0.18;
const MERGE_COVERAGE_GAIN_MIN = 0.08;
const MERGE_SIM_DROP_TOLERANCE = 0.04;
const MERGE_CONTINUATION_BONUS = 0.03;

const METADATA_LABEL_REGEX =
  /^(SUBJECT|PURPOSE|AUTHORITY|EFFECTIVE DATE|DATE|RESOLUTION):\s*([\s\S]*)$/i;

const CONTENT_STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "that",
  "this",
  "with",
  "from",
  "are",
  "not",
  "any",
  "all",
  "but",
  "per",
  "into",
  "more",
  "less",
  "than",
  "when",
  "what",
  "who",
  "whom",
  "whose",
  "where",
  "here",
  "there",
  "been",
  "being",
  "have",
  "has",
  "had",
  "will",
  "would",
  "could",
  "should",
  "other",
  "such",
  "which",
  "under",
  "upon",
  "shall",
  "may",
  "must",
  "its",
  "their",
  "our",
  "your",
  "his",
  "her",
  "they",
  "them",
  "she",
  "you",
  "can",
  "also",
  "only",
  "each",
  "both",
  "one",
  "two",
  "three",
  "association",
  "owner",
  "owners",
  "lot",
  "lots",
  "unit",
  "units",
  "policy",
  "policies",
  "falls",
  "creek",
  "ranch",
]);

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
  equalWords: number;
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
      equalWords: 0,
    };
  }

  const ops = computeLcsOps(leftTokens, rightTokens);
  const tokens = mergeWordTokens(ops);

  let addedWords = 0;
  let removedWords = 0;
  let equalWords = 0;
  for (const token of tokens) {
    if (token.type === "add") {
      addedWords += countNonWhitespaceWords(token.text);
    } else if (token.type === "remove") {
      removedWords += countNonWhitespaceWords(token.text);
    } else {
      equalWords += countNonWhitespaceWords(token.text);
    }
  }

  return { tokens, addedWords, removedWords, equalWords };
}

function stemToken(token: string): string {
  if (token.length <= 4 || /^\d+$/.test(token)) return token;
  let s = token;
  if (s.endsWith("ies") && s.length > 5) {
    s = `${s.slice(0, -3)}y`;
  } else if (s.length > 5 && /(?:ches|shes|xes|zes|ses)$/.test(s)) {
    s = s.slice(0, -2);
  } else if (
    s.endsWith("s") &&
    !s.endsWith("ss") &&
    !s.endsWith("us") &&
    !s.endsWith("is")
  ) {
    s = s.slice(0, -1);
  }

  if (s.endsWith("ment") && s.length > 7) {
    s = s.slice(0, -4);
  } else if (s.endsWith("ly") && s.length > 5) {
    s = s.slice(0, -2);
  }

  if (s.endsWith("ing") && s.length > 6) {
    s = s.slice(0, -3);
  } else if (s.endsWith("ed") && s.length > 5) {
    s = s.slice(0, -2);
  } else if (s.endsWith("en") && s.length > 6) {
    s = s.slice(0, -2);
  }

  if (s.endsWith("e") && s.length > 5) {
    s = s.slice(0, -1);
  }

  return s;
}

function extractContentTokens(text: string): string[] {
  const raw = text.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [];
  return raw
    .filter((token) => !CONTENT_STOPWORDS.has(token))
    .map(stemToken);
}

function computeTargetCoverage(source: string, target: string): number {
  const sourceTokens = new Set(extractContentTokens(source));
  const targetTokens = new Set(extractContentTokens(target));
  if (sourceTokens.size === 0 || targetTokens.size === 0) return 0;
  return setIntersectionCount(sourceTokens, targetTokens) / targetTokens.size;
}

function setIntersectionCount(left: ReadonlySet<string>, right: ReadonlySet<string>): number {
  let count = 0;
  const [smaller, larger] = left.size <= right.size ? [left, right] : [right, left];
  for (const item of smaller) {
    if (larger.has(item)) count++;
  }
  return count;
}

function computeContentSimilarity(left: string, right: string): number {
  const leftTokens = extractContentTokens(left);
  const rightTokens = extractContentTokens(right);
  if (leftTokens.length === 0 || rightTokens.length === 0) {
    return left.trim().toLowerCase() === right.trim().toLowerCase() && left.trim().length > 0
      ? 1
      : 0;
  }

  const leftSet = new Set(leftTokens);
  const rightSet = new Set(rightTokens);
  const intersection = setIntersectionCount(leftSet, rightSet);
  const dice = (2 * intersection) / (leftSet.size + rightSet.size);

  const minSize = Math.min(leftSet.size, rightSet.size);
  const overlap =
    (intersection / minSize) * (minSize < 3 ? minSize / 3 : 1);

  let bigramDice = 0;
  if (leftTokens.length >= 2 && rightTokens.length >= 2) {
    const leftBigrams = new Set<string>();
    for (let i = 0; i < leftTokens.length - 1; i++) {
      leftBigrams.add(`${leftTokens[i]}\t${leftTokens[i + 1]}`);
    }
    const rightBigrams = new Set<string>();
    for (let i = 0; i < rightTokens.length - 1; i++) {
      rightBigrams.add(`${rightTokens[i]}\t${rightTokens[i + 1]}`);
    }
    const bigramIntersection = setIntersectionCount(leftBigrams, rightBigrams);
    bigramDice =
      (2 * bigramIntersection) / (leftBigrams.size + rightBigrams.size);
  }

  let headingBonus = 0;
  const leftHeading = splitLeadingHeading(left).heading;
  const rightHeading = splitLeadingHeading(right).heading;
  if (leftHeading && rightHeading) {
    const lhSet = new Set(extractContentTokens(leftHeading));
    const rhSet = new Set(extractContentTokens(rightHeading));
    if (lhSet.size > 0 && rhSet.size > 0) {
      const headingOverlap =
        setIntersectionCount(lhSet, rhSet) / Math.min(lhSet.size, rhSet.size);
      headingBonus = 0.25 * headingOverlap;
    }
  }

  const base = 0.4 * dice + 0.35 * overlap + 0.25 * bigramDice;
  return Math.min(1, base + headingBonus);
}

function isMetadataParagraph(text: string): boolean {
  return METADATA_LABEL_REGEX.test(text.trim());
}

/**
 * Computes a normalized [0, 1] similarity score between two paragraphs so
 * changed clauses align with their actual counterparts instead of by position.
 */
export function computeParagraphSimilarity(left: string, right: string): number {
  const leftMeta = left.trim().match(METADATA_LABEL_REGEX);
  const rightMeta = right.trim().match(METADATA_LABEL_REGEX);

  if (leftMeta || rightMeta) {
    if (!leftMeta || !rightMeta) return 0;
    if (leftMeta[1].toUpperCase() !== rightMeta[1].toUpperCase()) return 0;
    return Math.min(
      1,
      Math.max(0.85, computeContentSimilarity(leftMeta[2], rightMeta[2])),
    );
  }

  return computeContentSimilarity(left, right);
}

type HunkOp =
  | { type: "remove"; leftText: string; leftIndex: number }
  | { type: "add"; rightText: string; rightIndex: number }
  | {
      type: "pair";
      leftText: string;
      rightText: string;
      similarity: number;
      leftIndex: number;
      rightIndex: number;
      leftCount: number;
      rightCount: number;
    };

/**
 * Finds a monotonic sequence alignment between removed and added paragraphs
 * inside a diff hunk using Needleman-Wunsch dynamic programming, including
 * bounded k:1 merges and 1:k splits when consecutive paragraphs combine into
 * or expand from one condensed clause.
 */
function alignParagraphHunk(
  removes: readonly string[],
  adds: readonly string[],
): HunkOp[] {
  const rLen = removes.length;
  const aLen = adds.length;

  if (rLen === 0) {
    return adds.map((rightText, rightIndex) => ({
      type: "add",
      rightText,
      rightIndex,
    }));
  }
  if (aLen === 0) {
    return removes.map((leftText, leftIndex) => ({
      type: "remove",
      leftText,
      leftIndex,
    }));
  }

  if (rLen * aLen > MAX_HUNK_DP_CELLS) {
    return [
      ...removes.map((leftText, leftIndex) => ({
        type: "remove" as const,
        leftText,
        leftIndex,
      })),
      ...adds.map((rightText, rightIndex) => ({
        type: "add" as const,
        rightText,
        rightIndex,
      })),
    ];
  }

  const width = aLen + 1;
  const dp = new Float64Array((rLen + 1) * width);
  const moveI = new Uint8Array((rLen + 1) * width);
  const moveJ = new Uint8Array((rLen + 1) * width);
  const sims = new Float64Array(rLen * aLen);
  const leftIsMeta = removes.map(isMetadataParagraph);
  const rightIsMeta = adds.map(isMetadataParagraph);

  for (let i = rLen - 1; i >= 0; i--) {
    const rowOffset = i * width;
    const nextRowOffset = (i + 1) * width;
    for (let j = aLen - 1; j >= 0; j--) {
      const sim = computeParagraphSimilarity(removes[i], adds[j]);
      sims[i * aLen + j] = sim;

      const skipRemove = dp[nextRowOffset + j];
      const skipAdd = dp[rowOffset + j + 1];
      let best = skipRemove >= skipAdd ? skipRemove : skipAdd;
      let bestDi = skipRemove >= skipAdd ? 1 : 0;
      let bestDj = skipRemove >= skipAdd ? 0 : 1;

      if (sim >= PARAGRAPH_MATCH_THRESHOLD) {
        const pairScore =
          dp[nextRowOffset + j + 1] + (sim - PARAGRAPH_MATCH_THRESHOLD + 0.05);
        if (pairScore > best) {
          best = pairScore;
          bestDi = 1;
          bestDj = 1;
        }
      }

      if (!leftIsMeta[i] && !rightIsMeta[j] && sim >= MERGE_COMPONENT_MIN_SIM) {
        let maxMergeSim = sim;
        let prevMergeCoverage = computeTargetCoverage(removes[i], adds[j]);
        let mergedLeft = removes[i];
        const maxMergeK = Math.min(MAX_PARAGRAPH_MERGE_GROUP, rLen - i);
        for (let k = 2; k <= maxMergeK; k++) {
          const nextIdx = i + k - 1;
          const nextSim = sims[nextIdx * aLen + j];
          if (leftIsMeta[nextIdx] || nextSim < MERGE_COMPONENT_MIN_SIM) break;
          if (nextSim > maxMergeSim) maxMergeSim = nextSim;
          mergedLeft = `${mergedLeft}\n\n${removes[nextIdx]}`;
          const nextCoverage = computeTargetCoverage(mergedLeft, adds[j]);
          if (nextCoverage < prevMergeCoverage + MERGE_COVERAGE_GAIN_MIN) {
            prevMergeCoverage = nextCoverage;
            continue;
          }
          prevMergeCoverage = nextCoverage;
          const mergedSim = computeParagraphSimilarity(mergedLeft, adds[j]);
          if (
            mergedSim >= PARAGRAPH_MATCH_THRESHOLD &&
            mergedSim >= maxMergeSim - MERGE_SIM_DROP_TOLERANCE
          ) {
            const mergeScore =
              dp[(i + k) * width + (j + 1)] +
              (mergedSim - PARAGRAPH_MATCH_THRESHOLD + 0.05) +
              MERGE_CONTINUATION_BONUS * (k - 1);
            if (mergeScore > best) {
              best = mergeScore;
              bestDi = k;
              bestDj = 1;
            }
          }
        }

        let maxSplitSim = sim;
        let prevSplitCoverage = computeTargetCoverage(adds[j], removes[i]);
        let mergedRight = adds[j];
        const maxSplitK = Math.min(MAX_PARAGRAPH_MERGE_GROUP, aLen - j);
        for (let k = 2; k <= maxSplitK; k++) {
          const nextIdx = j + k - 1;
          const nextSim = sims[i * aLen + nextIdx];
          if (rightIsMeta[nextIdx] || nextSim < MERGE_COMPONENT_MIN_SIM) break;
          if (nextSim > maxSplitSim) maxSplitSim = nextSim;
          mergedRight = `${mergedRight}\n\n${adds[nextIdx]}`;
          const nextCoverage = computeTargetCoverage(mergedRight, removes[i]);
          if (nextCoverage < prevSplitCoverage + MERGE_COVERAGE_GAIN_MIN) {
            prevSplitCoverage = nextCoverage;
            continue;
          }
          prevSplitCoverage = nextCoverage;
          const mergedSim = computeParagraphSimilarity(removes[i], mergedRight);
          if (
            mergedSim >= PARAGRAPH_MATCH_THRESHOLD &&
            mergedSim >= maxSplitSim - MERGE_SIM_DROP_TOLERANCE
          ) {
            const splitScore =
              dp[(i + 1) * width + (j + k)] +
              (mergedSim - PARAGRAPH_MATCH_THRESHOLD + 0.05) +
              MERGE_CONTINUATION_BONUS * (k - 1);
            if (splitScore > best) {
              best = splitScore;
              bestDi = 1;
              bestDj = k;
            }
          }
        }
      }

      const cell = rowOffset + j;
      dp[cell] = best;
      moveI[cell] = bestDi;
      moveJ[cell] = bestDj;
    }
  }

  const ops: HunkOp[] = [];
  let i = 0;
  let j = 0;
  while (i < rLen && j < aLen) {
    const cell = i * width + j;
    const di = moveI[cell];
    const dj = moveJ[cell];

    if (di >= 1 && dj >= 1) {
      const leftText =
        di === 1 ? removes[i] : removes.slice(i, i + di).join("\n\n");
      const rightText =
        dj === 1 ? adds[j] : adds.slice(j, j + dj).join("\n\n");
      const similarity =
        di === 1 && dj === 1
          ? sims[i * aLen + j]
          : computeParagraphSimilarity(leftText, rightText);
      ops.push({
        type: "pair",
        leftText,
        rightText,
        similarity,
        leftIndex: i,
        rightIndex: j,
        leftCount: di,
        rightCount: dj,
      });
      i += di;
      j += dj;
    } else if (di === 1) {
      ops.push({ type: "remove", leftText: removes[i], leftIndex: i });
      i++;
    } else {
      ops.push({ type: "add", rightText: adds[j], rightIndex: j });
      j++;
    }
  }

  while (i < rLen) {
    ops.push({ type: "remove", leftText: removes[i], leftIndex: i });
    i++;
  }
  while (j < aLen) {
    ops.push({ type: "add", rightText: adds[j], rightIndex: j });
    j++;
  }

  return ops;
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
  let leftCursor = 0;
  let rightCursor = 0;
  while (idx < paraOps.length) {
    const op = paraOps[idx];
    if (op.type === "equal") {
      blocks.push({
        type: "equal",
        text: op.value,
        leftIndex: leftCursor,
        rightIndex: rightCursor,
      });
      leftCursor++;
      rightCursor++;
      unchangedBlocks++;
      idx++;
      continue;
    }

    // Collect contiguous remove + add hunk so matching paragraphs get word diffs.
    const hunkLeftStart = leftCursor;
    const hunkRightStart = rightCursor;
    const removes: string[] = [];
    const adds: string[] = [];
    while (idx < paraOps.length && paraOps[idx].type !== "equal") {
      if (paraOps[idx].type === "remove") {
        removes.push(paraOps[idx].value);
        leftCursor++;
      } else {
        adds.push(paraOps[idx].value);
        rightCursor++;
      }
      idx++;
    }

    const alignedOps = alignParagraphHunk(removes, adds);
    for (const aligned of alignedOps) {
      if (aligned.type === "remove") {
        blocks.push({
          type: "remove",
          text: aligned.leftText,
          leftIndex: hunkLeftStart + aligned.leftIndex,
        });
        removedWords += countNonWhitespaceWords(aligned.leftText);
        changedBlocks++;
      } else if (aligned.type === "add") {
        blocks.push({
          type: "add",
          text: aligned.rightText,
          rightIndex: hunkRightStart + aligned.rightIndex,
        });
        addedWords += countNonWhitespaceWords(aligned.rightText);
        changedBlocks++;
      } else {
        const wordDiff = diffParagraphPair(aligned.leftText, aligned.rightText);
        if (
          wordDiff.tokens &&
          (wordDiff.equalWords >= 2 || aligned.similarity >= 0.35)
        ) {
          addedWords += wordDiff.addedWords;
          removedWords += wordDiff.removedWords;
          blocks.push({
            type: "modify",
            leftText: aligned.leftText,
            rightText: aligned.rightText,
            tokens: wordDiff.tokens,
            leftIndex: hunkLeftStart + aligned.leftIndex,
            rightIndex: hunkRightStart + aligned.rightIndex,
            leftCount: aligned.leftCount,
            rightCount: aligned.rightCount,
          });
          changedBlocks++;
        } else {
          for (let offset = 0; offset < aligned.leftCount; offset++) {
            const text = removes[aligned.leftIndex + offset];
            blocks.push({
              type: "remove",
              text,
              leftIndex: hunkLeftStart + aligned.leftIndex + offset,
            });
            removedWords += countNonWhitespaceWords(text);
            changedBlocks++;
          }
          for (let offset = 0; offset < aligned.rightCount; offset++) {
            const text = adds[aligned.rightIndex + offset];
            blocks.push({
              type: "add",
              text,
              rightIndex: hunkRightStart + aligned.rightIndex + offset,
            });
            addedWords += countNonWhitespaceWords(text);
            changedBlocks++;
          }
        }
      }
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
  /(?<![0-9.-])(?:C\.R\.S\.?\s+)?((?:38-33(?:\.3)?|7-1\d\d|24-71\.3|13-2[12])-\d+(?:\.\d+)?)(?![0-9]|\.\d)(?:\([0-9a-zA-Z.]+\)|\s\(\d[0-9a-zA-Z.]*\))*/g;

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
