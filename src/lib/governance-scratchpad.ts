import type {
  ProposedGovernanceDraft,
  VersionSlotKey,
} from "./data/proposedGovernance.ts";
import { splitLeadingHeading, splitParagraphs } from "./governance-diff.ts";

export const DEFAULT_SCRATCHPAD_STORAGE_KEY = "fcr_governance_scratchpad_v1";
export const DEFAULT_REVIEWED_STORAGE_KEY = "fcr_governance_reviewed_v1";

export interface ClauseComment {
  id: string;
  policyId: string;
  versionKey: VersionSlotKey;
  paragraphIndex: number | null;
  clauseLabel: string;
  text: string;
  createdAt: string;
}

export interface PolicyWorkingEdit {
  baseVersion: VersionSlotKey;
  paragraphs: Record<number, string>;
  updatedAt: string;
}

export interface ScratchpadState {
  edits: Record<string, PolicyWorkingEdit>;
  comments: Record<string, ClauseComment[]>;
}

export const EMPTY_SCRATCHPAD: ScratchpadState = {
  edits: {},
  comments: {},
};

/**
 * Collapses blank lines inside a single-paragraph edit so paragraph boundaries
 * and saved indices remain stable across renders.
 */
export function normalizeParagraphEditText(text: string): string {
  return text.trim().replace(/\r?\n\s*\n+/g, "\n");
}

/**
 * Applies per-paragraph overrides to a base policy text to produce a working draft.
 */
export function applyWorkingEdits(
  baseText: string,
  overrides: Record<number, string>,
): string {
  const paragraphs = splitParagraphs(baseText);
  const next = paragraphs.map((paragraph, index) => {
    if (Object.prototype.hasOwnProperty.call(overrides, index)) {
      return normalizeParagraphEditText(overrides[index]);
    }
    return paragraph;
  });
  return next.filter((paragraph) => paragraph.length > 0).join("\n\n");
}

/**
 * Counts total local clause edits, comments, and distinct touched policy IDs.
 */
export function countScratchpadItems(state: ScratchpadState): {
  totalEdits: number;
  totalComments: number;
  policyIds: string[];
} {
  const touched = new Set<string>();
  let totalEdits = 0;
  let totalComments = 0;

  for (const [policyId, edit] of Object.entries(state.edits)) {
    const count = Object.keys(edit.paragraphs).length;
    if (count > 0) {
      totalEdits += count;
      touched.add(policyId);
    }
  }

  for (const [policyId, list] of Object.entries(state.comments)) {
    if (list.length > 0) {
      totalComments += list.length;
      touched.add(policyId);
    }
  }

  return {
    totalEdits,
    totalComments,
    policyIds: Array.from(touched),
  };
}

/**
 * Formats all local edits and comments into a copy-pasteable Markdown review memo.
 */
export function formatScratchpadMarkdown(
  state: ScratchpadState,
  drafts: readonly ProposedGovernanceDraft[],
  getBaseText: (policyId: string, version: VersionSlotKey) => string | null,
  authorEmail: string,
): string {
  const summary = countScratchpadItems(state);
  if (summary.totalEdits === 0 && summary.totalComments === 0) {
    return "No local edits or comments recorded yet.";
  }

  const lines: string[] = [
    "# FCR Proposed 2026 Governance Review Notes",
    "",
    `- **Reviewer:** ${authorEmail || "Board / Member Reviewer"}`,
    `- **Summary:** ${summary.totalEdits} suggested clause edit(s), ${summary.totalComments} comment(s) across ${summary.policyIds.length} document(s)`,
    "",
  ];

  for (const draft of drafts) {
    const edit = state.edits[draft.id];
    const editEntries = edit
      ? Object.entries(edit.paragraphs)
          .map(([idx, val]) => [Number(idx), val] as const)
          .sort((a, b) => a[0] - b[0])
      : [];
    const comments = state.comments[draft.id] ?? [];

    if (editEntries.length === 0 && comments.length === 0) continue;

    lines.push(`## ${draft.title}`);
    lines.push("");

    if (comments.length > 0) {
      lines.push("### Comments");
      for (const comment of comments) {
        const versionMeta = draft.versions.find(
          (v) => v.key === comment.versionKey,
        );
        const versionLabel = versionMeta?.shortLabel ?? comment.versionKey;
        const target =
          comment.paragraphIndex !== null
            ? `${comment.clauseLabel} (paragraph ${comment.paragraphIndex + 1}, ${versionLabel})`
            : `General (${versionLabel})`;
        lines.push(`- **${target}:** ${comment.text}`);
      }
      lines.push("");
    }

    if (editEntries.length > 0 && edit) {
      const baseText = getBaseText(draft.id, edit.baseVersion) ?? "";
      const baseParagraphs = splitParagraphs(baseText);
      const baseMeta = draft.versions.find((v) => v.key === edit.baseVersion);
      const baseLabel = baseMeta?.label ?? edit.baseVersion;

      lines.push(`### Suggested Edits (based on ${baseLabel})`);
      for (const [paragraphIndex, updatedText] of editEntries) {
        const originalText = baseParagraphs[paragraphIndex] ?? "";
        const heading =
          splitLeadingHeading(originalText).heading ??
          `Paragraph ${paragraphIndex + 1}`;
        lines.push(`- **${heading} (paragraph ${paragraphIndex + 1})**`);
        lines.push(`  - **Base:** ${originalText}`);
        lines.push(`  - **Suggested:** ${updatedText}`);
      }
      lines.push("");
    }
  }

  return lines.join("\n").trim() + "\n";
}

function normalizeVersionSlotKey(value: unknown): VersionSlotKey | null {
  if (value === "lean") return "final";
  if (value === "original" || value === "proposed" || value === "final") {
    return value;
  }
  return null;
}

/**
 * Loads scratchpad state safely from browser localStorage.
 */
export function loadScratchpadFromStorage(
  storageKey: string = DEFAULT_SCRATCHPAD_STORAGE_KEY,
): ScratchpadState {
  if (typeof window === "undefined") return EMPTY_SCRATCHPAD;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return EMPTY_SCRATCHPAD;
    const parsed = JSON.parse(raw) as Partial<ScratchpadState>;
    if (!parsed || typeof parsed !== "object") return EMPTY_SCRATCHPAD;

    const edits: Record<string, PolicyWorkingEdit> = {};
    if (parsed.edits && typeof parsed.edits === "object") {
      for (const [policyId, item] of Object.entries(parsed.edits)) {
        const baseVersion = item ? normalizeVersionSlotKey(item.baseVersion) : null;
        if (
          item &&
          typeof item === "object" &&
          baseVersion &&
          item.paragraphs &&
          typeof item.paragraphs === "object"
        ) {
          const cleanParagraphs: Record<number, string> = {};
          for (const [k, v] of Object.entries(item.paragraphs)) {
            const idx = Number(k);
            if (Number.isInteger(idx) && idx >= 0 && typeof v === "string") {
              cleanParagraphs[idx] = v;
            }
          }
          if (Object.keys(cleanParagraphs).length > 0) {
            edits[policyId] = {
              baseVersion,
              paragraphs: cleanParagraphs,
              updatedAt:
                typeof item.updatedAt === "string"
                  ? item.updatedAt
                  : new Date().toISOString(),
            };
          }
        }
      }
    }

    const comments: Record<string, ClauseComment[]> = {};
    if (parsed.comments && typeof parsed.comments === "object") {
      for (const [policyId, list] of Object.entries(parsed.comments)) {
        if (!Array.isArray(list)) continue;
        const cleanList: ClauseComment[] = [];
        for (const c of list) {
          const normalizedVersion = c ? normalizeVersionSlotKey(c.versionKey) : null;
          if (
            c &&
            typeof c === "object" &&
            typeof c.id === "string" &&
            typeof c.policyId === "string" &&
            normalizedVersion &&
            (c.paragraphIndex === null ||
              (typeof c.paragraphIndex === "number" &&
                Number.isInteger(c.paragraphIndex))) &&
            typeof c.clauseLabel === "string" &&
            typeof c.text === "string" &&
            typeof c.createdAt === "string"
          ) {
            cleanList.push({
              ...c,
              versionKey: normalizedVersion,
            });
          }
        }
        if (cleanList.length > 0) {
          comments[policyId] = cleanList;
        }
      }
    }

    return { edits, comments };
  } catch {
    return EMPTY_SCRATCHPAD;
  }
}

/**
 * Persists scratchpad state safely to browser localStorage.
 */
export function saveScratchpadToStorage(
  state: ScratchpadState,
  storageKey: string = DEFAULT_SCRATCHPAD_STORAGE_KEY,
): void {
  if (typeof window === "undefined") return;
  try {
    const summary = countScratchpadItems(state);
    if (summary.totalEdits === 0 && summary.totalComments === 0) {
      window.localStorage.removeItem(storageKey);
      return;
    }
    window.localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // Ignore quota or private-browsing storage errors gracefully.
  }
}

/**
 * Loads the list of policy IDs the reviewer marked as reviewed in this browser.
 */
export function loadReviewedPolicies(
  storageKey: string = DEFAULT_REVIEWED_STORAGE_KEY,
): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const item of parsed) {
      if (typeof item === "string") {
        const trimmed = item.trim();
        if (trimmed && !seen.has(trimmed)) {
          seen.add(trimmed);
          ids.push(trimmed);
        }
      }
    }
    return ids;
  } catch {
    return [];
  }
}

/**
 * Persists reviewed policy IDs safely to browser localStorage.
 */
export function saveReviewedPolicies(
  ids: readonly string[],
  storageKey: string = DEFAULT_REVIEWED_STORAGE_KEY,
): void {
  if (typeof window === "undefined") return;
  try {
    const unique = Array.from(
      new Set(ids.map((id) => id.trim()).filter((id) => id.length > 0)),
    );
    if (unique.length === 0) {
      window.localStorage.removeItem(storageKey);
      return;
    }
    window.localStorage.setItem(storageKey, JSON.stringify(unique));
  } catch {
    // Ignore quota or private-browsing storage errors gracefully.
  }
}
