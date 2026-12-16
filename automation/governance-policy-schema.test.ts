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
  renderStructuredPolicyToText,
  StructuredPolicyDocumentSchema,
} from "../src/lib/governance-policy-schema.ts";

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
  }
});
