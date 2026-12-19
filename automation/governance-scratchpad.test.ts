import assert from "node:assert/strict";
import test from "node:test";
import { PROPOSED_GOVERNANCE_DRAFTS } from "../src/lib/data/proposedGovernance.ts";
import {
  applyWorkingEdits,
  countScratchpadItems,
  EMPTY_SCRATCHPAD,
  formatScratchpadMarkdown,
  loadReviewedPolicies,
  loadScratchpadFromStorage,
  normalizeParagraphEditText,
  saveReviewedPolicies,
  saveScratchpadToStorage,
  type ScratchpadState,
} from "../src/lib/governance-scratchpad.ts";

test("applyWorkingEdits replaces targeted paragraph index and keeps others intact", () => {
  const base = "Paragraph one.\n\nParagraph two.\n\nParagraph three.";
  const updated = applyWorkingEdits(base, { 1: "Paragraph two revised." });
  assert.equal(
    updated,
    "Paragraph one.\n\nParagraph two revised.\n\nParagraph three.",
  );
});

test("countScratchpadItems aggregates edits and comments across policies", () => {
  const state: ScratchpadState = {
    edits: {
      collection: {
        baseVersion: "proposed",
        paragraphs: { 0: "Edited 0", 4: "Edited 4" },
        updatedAt: "2026-12-10T15:30:00Z",
      },
    },
    comments: {
      collection: [
        {
          id: "c1",
          policyId: "collection",
          versionKey: "proposed",
          paragraphIndex: 4,
          clauseLabel: "5. Return Check Charges.",
          text: "Should be 30 days, not 15 days.",
          createdAt: "2026-12-10T15:31:00Z",
        },
      ],
      adr: [
        {
          id: "c2",
          policyId: "adr",
          versionKey: "final",
          paragraphIndex: null,
          clauseLabel: "General",
          text: "Discuss Option A vs Option B.",
          createdAt: "2026-12-10T15:32:00Z",
        },
      ],
    },
  };

  const summary = countScratchpadItems(state);
  assert.equal(summary.totalEdits, 2);
  assert.equal(summary.totalComments, 2);
  assert.deepEqual(summary.policyIds.sort(), ["adr", "collection"]);
});

test("formatScratchpadMarkdown outputs structured memo or empty notice", () => {
  const emptyMsg = formatScratchpadMarkdown(
    EMPTY_SCRATCHPAD,
    PROPOSED_GOVERNANCE_DRAFTS,
    () => null,
    "resident@fallscreekranch.org",
  );
  assert.match(emptyMsg, /No local edits or comments recorded yet/);

  const state: ScratchpadState = {
    edits: {
      "adoption-of-policies": {
        baseVersion: "proposed",
        paragraphs: { 2: "3. Notice and Comment. Revised clause text." },
        updatedAt: "2026-12-10T15:30:00Z",
      },
    },
    comments: {
      "adoption-of-policies": [
        {
          id: "c1",
          policyId: "adoption-of-policies",
          versionKey: "proposed",
          paragraphIndex: 2,
          clauseLabel: "3. Notice and Comment.",
          text: "Add 30-day posting rule from 2015 resolution.",
          createdAt: "2026-12-10T15:31:00Z",
        },
      ],
    },
  };

  const markdown = formatScratchpadMarkdown(
    state,
    PROPOSED_GOVERNANCE_DRAFTS,
    () => "First para.\n\nSecond para.\n\n3. Notice and Comment. Original clause text.",
    "justin@fallscreekranch.org",
  );

  assert.match(markdown, /# FCR Proposed 2026 Governance Review Notes/);
  assert.match(markdown, /justin@fallscreekranch\.org/);
  assert.match(markdown, /## Adoption of Policies Policy/);
  assert.match(markdown, /Add 30-day posting rule from 2015 resolution\./);
  assert.match(markdown, /\*\*Base:\*\* 3\. Notice and Comment\. Original clause text\./);
  assert.match(markdown, /\*\*Suggested:\*\* 3\. Notice and Comment\. Revised clause text\./);
});

test("saveScratchpadToStorage and loadScratchpadFromStorage round-trip final edits and migrate legacy lean entries", () => {
  const store = new Map<string, string>();
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
  };

  try {
    const state: ScratchpadState = {
      edits: {
        collection: {
          baseVersion: "final",
          paragraphs: { 3: "(b) Water bills updated text." },
          updatedAt: "2026-12-16T10:00:00Z",
        },
      },
      comments: {
        collection: [
          {
            id: "final-note-1",
            policyId: "collection",
            versionKey: "final",
            paragraphIndex: 3,
            clauseLabel: "Water bills",
            text: "Matches variable monthly billing statement.",
            createdAt: "2026-12-16T10:01:00Z",
          },
        ],
      },
    };
    saveScratchpadToStorage(state, "test_key");
    const loaded = loadScratchpadFromStorage("test_key");
    assert.deepEqual(loaded, state);

    store.set(
      "legacy_lean_key",
      JSON.stringify({
        edits: {
          collection: {
            baseVersion: "lean",
            paragraphs: { 3: "(b) Water bills updated text." },
            updatedAt: "2026-12-16T10:00:00Z",
          },
        },
        comments: {
          collection: [
            {
              id: "final-note-1",
              policyId: "collection",
              versionKey: "lean",
              paragraphIndex: 3,
              clauseLabel: "Water bills",
              text: "Matches variable monthly billing statement.",
              createdAt: "2026-12-16T10:01:00Z",
            },
          ],
        },
      }),
    );
    const migrated = loadScratchpadFromStorage("legacy_lean_key");
    assert.deepEqual(migrated, state);
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});

test("normalizeParagraphEditText and applyWorkingEdits collapse blank lines to keep paragraph indices stable", () => {
  const editedInput = "  First line updated.\n\nSecond line in same paragraph.\n\n\nThird line.  ";
  assert.equal(
    normalizeParagraphEditText(editedInput),
    "First line updated.\nSecond line in same paragraph.\nThird line.",
  );

  const base = "Para zero.\n\nPara one.\n\nPara two.";
  const merged = applyWorkingEdits(base, { 1: editedInput });
  assert.deepEqual(merged.split(/\n{2,}/), [
    "Para zero.",
    "First line updated.\nSecond line in same paragraph.\nThird line.",
    "Para two.",
  ]);
});

test("saveReviewedPolicies and loadReviewedPolicies round-trip and deduplicate policy IDs", () => {
  const store = new Map<string, string>();
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
  };

  try {
    saveReviewedPolicies(["collection", "adr", "collection", "  "], "reviewed_test");
    assert.deepEqual(loadReviewedPolicies("reviewed_test"), ["collection", "adr"]);

    saveReviewedPolicies([], "reviewed_test");
    assert.deepEqual(loadReviewedPolicies("reviewed_test"), []);
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});
