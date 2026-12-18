import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { PROPOSED_GOVERNANCE_DRAFTS } from "../src/lib/data/proposedGovernance.ts";
import {
  classifyTextParagraph,
  splitParagraphs,
} from "../src/lib/governance-diff.ts";
import {
  flattenStructuredPolicy,
  formatClauseMarker,
  PolicyClauseNoteSchema,
  renderStructuredPolicyToText,
  StructuredPolicyDocumentSchema,
} from "../src/lib/governance-policy-schema.ts";

const staticRoot = path.resolve("static");
const versionsRoot = path.resolve("src/lib/data/governance-versions");

test("formatClauseMarker formats all list styles deterministically", () => {
  assert.equal(formatClauseMarker("decimal", 0), "1.");
  assert.equal(formatClauseMarker("decimal", 9), "10.");
  assert.equal(formatClauseMarker("lower-alpha", 0), "(a)");
  assert.equal(formatClauseMarker("lower-alpha", 2), "(c)");
  assert.equal(formatClauseMarker("paren-decimal", 1), "(2)");
  assert.equal(formatClauseMarker("upper-alpha", 0), "(A)");
  assert.equal(formatClauseMarker("bullet", 0), "-");
  assert.equal(formatClauseMarker("none", 0), null);
});

test("classifyTextParagraph detects outline depth and bullet blocks", () => {
  assert.deepEqual(classifyTextParagraph("1. Scope. General rule."), {
    depth: 0,
    bulletItems: null,
  });
  assert.deepEqual(classifyTextParagraph("(b) Water bills are due monthly."), {
    depth: 1,
    bulletItems: null,
  });
  assert.deepEqual(classifyTextParagraph("(2) Written ballots count."), {
    depth: 2,
    bulletItems: null,
  });
  assert.deepEqual(classifyTextParagraph("(C) Chair recognition."), {
    depth: 3,
    bulletItems: null,
  });
  assert.deepEqual(
    classifyTextParagraph("- Warning Letter: 10 days\n- Initial Letter: 30 days"),
    {
      depth: 1,
      bulletItems: ["Warning Letter: 10 days", "Initial Letter: 30 days"],
    },
  );
});

test("all 14 final.json documents validate, have unique clauseIds, and flatten 1:1 with splitParagraphs", () => {
  for (const draft of PROPOSED_GOVERNANCE_DRAFTS) {
    const jsonPath = path.join(versionsRoot, draft.id, "final.json");
    assert.ok(fs.existsSync(jsonPath), `Missing final.json for ${draft.id}`);
    const parsed = StructuredPolicyDocumentSchema.parse(
      JSON.parse(fs.readFileSync(jsonPath, "utf8")),
    );
    assert.equal(parsed.id, draft.id);

    const blocks = flattenStructuredPolicy(parsed);
    assert.ok(blocks.length >= 5, `${draft.id} produced too few blocks`);

    const clauseIds = new Set(blocks.map((block) => block.clauseId));
    assert.equal(
      clauseIds.size,
      blocks.length,
      `${draft.id}/final.json has duplicate clauseId values`,
    );

    const plainText = renderStructuredPolicyToText(parsed);
    const reparsedParagraphs = splitParagraphs(plainText);
    assert.deepEqual(
      reparsedParagraphs,
      blocks.map((block) => block.plainText),
      `${draft.id}/final.json flattened blocks do not match splitParagraphs(renderStructuredPolicyToText)`,
    );

    for (const block of blocks) {
      for (const note of block.notes) {
        assert.equal(
          plainText.includes(note.body),
          false,
          `${draft.id}/final.json leaked reference note body into adoptable plainText`,
        );
        for (const link of note.links ?? []) {
          if (link.href.startsWith("/uploads/")) {
            const diskPath = path.join(staticRoot, link.href.slice(1));
            assert.ok(
              fs.existsSync(diskPath),
              `Missing static upload linked in ${draft.id} note: ${diskPath}`,
            );
          }
        }
      }
    }
  }
});

test("PolicyClauseNoteSchema validates safe links and preserves notes only on RenderedPolicyBlock", () => {
  const validNote = PolicyClauseNoteSchema.parse({
    title: "Statutory basis",
    body: "Sample reference note.",
    excerpt: "Sample excerpt.",
    citations: ["C.R.S. 38-33.3-209.5"],
    links: [{ label: "Bylaws (PDF)", href: "/uploads/example.pdf" }],
  });
  assert.equal(validNote.title, "Statutory basis");

  assert.throws(() =>
    PolicyClauseNoteSchema.parse({
      body: "Unsafe link.",
      links: [{ label: "Bad", href: "javascript:alert(1)" }],
    }),
  );

  const sampleDoc = StructuredPolicyDocumentSchema.parse({
    id: "sample-policy",
    title: "SAMPLE POLICY",
    effectiveDate: "February 1, 2027",
    sections: [
      {
        id: "clause-one",
        heading: "Clause One.",
        text: "Adoptable policy text.",
        notes: [validNote],
      },
    ],
  });

  const blocks = flattenStructuredPolicy(sampleDoc);
  const clauseBlock = blocks.find((b) => b.clauseId === "clause-one");
  assert.equal(clauseBlock?.notes.length, 1);
  assert.equal(clauseBlock?.notes[0].body, "Sample reference note.");
  assert.equal(renderStructuredPolicyToText(sampleDoc).includes("Sample reference note."), false);
});
