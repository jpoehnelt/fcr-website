import assert from "node:assert/strict";
import test from "node:test";
import {
  computeDocumentDiff,
  countTodoMarkers,
  splitLeadingHeading,
  splitTodoSegments,
} from "../src/lib/governance-diff.ts";

test("identical documents produce zero changes and identical flag", () => {
  const text = "Section 1. Assessments are due August 1.\n\nSection 2. Water bills are due on the 10th.";
  const result = computeDocumentDiff(text, text);

  assert.equal(result.identical, true);
  assert.equal(result.addedWords, 0);
  assert.equal(result.removedWords, 0);
  assert.equal(result.changedBlocks, 0);
  assert.equal(result.unchangedBlocks, 2);
  assert.deepEqual(result.blocks, [
    { type: "equal", text: "Section 1. Assessments are due August 1." },
    { type: "equal", text: "Section 2. Water bills are due on the 10th." },
  ]);
});

test("single-word replacement within a paragraph produces a modify block with word tokens", () => {
  const left = "Any returned check is due within 15 days of the due date.";
  const right = "Any returned check is due within 30 days of the due date.";
  const result = computeDocumentDiff(left, right);

  assert.equal(result.identical, false);
  assert.equal(result.changedBlocks, 1);
  assert.equal(result.unchangedBlocks, 0);
  assert.equal(result.removedWords, 1);
  assert.equal(result.addedWords, 1);
  assert.equal(result.blocks[0].type, "modify");

  if (result.blocks[0].type === "modify") {
    const removed = result.blocks[0].tokens
      .filter((t) => t.type === "remove")
      .map((t) => t.text.trim())
      .filter(Boolean);
    const added = result.blocks[0].tokens
      .filter((t) => t.type === "add")
      .map((t) => t.text.trim())
      .filter(Boolean);
    assert.deepEqual(removed, ["15"]);
    assert.deepEqual(added, ["30"]);
  }
});

test("added, removed, and reordered paragraphs are tracked accurately", () => {
  const left = "Paragraph A stays.\n\nParagraph B removed.";
  const right = "Paragraph A stays.\n\nParagraph C added.\n\nParagraph D added.";
  const result = computeDocumentDiff(left, right);

  assert.equal(result.identical, false);
  assert.equal(result.unchangedBlocks, 1);
  assert.equal(result.blocks[0].type, "equal");
  assert.equal(result.blocks[1].type, "modify");
  assert.equal(result.blocks[2].type, "add");
});

test("empty inputs are handled cleanly", () => {
  const emptyBoth = computeDocumentDiff("", "  \n\n  ");
  assert.equal(emptyBoth.identical, true);
  assert.equal(emptyBoth.blocks.length, 0);

  const emptyLeft = computeDocumentDiff("", "New paragraph one.\n\nNew paragraph two.");
  assert.equal(emptyLeft.identical, false);
  assert.equal(emptyLeft.addedWords, 6);
  assert.equal(emptyLeft.removedWords, 0);
  assert.equal(emptyLeft.blocks.length, 2);

  const emptyRight = computeDocumentDiff("Old paragraph.", "");
  assert.equal(emptyRight.identical, false);
  assert.equal(emptyRight.removedWords, 2);
  assert.equal(emptyRight.addedWords, 0);
  assert.equal(emptyRight.blocks.length, 1);
});

test("splitTodoSegments and countTodoMarkers extract inline TODO markers", () => {
  const text =
    "Water bills are due on the 10th ([TODO: confirm $10 balance threshold]). Fee is [TODO: confirm $20 vs $25].";
  assert.equal(countTodoMarkers(text), 2);
  assert.deepEqual(splitTodoSegments(text), [
    { kind: "text", text: "Water bills are due on the 10th (" },
    { kind: "todo", text: "[TODO: confirm $10 balance threshold]" },
    { kind: "text", text: "). Fee is " },
    { kind: "todo", text: "[TODO: confirm $20 vs $25]" },
    { kind: "text", text: "." },
  ]);
  assert.equal(countTodoMarkers("No markers here."), 0);
});

test("splitLeadingHeading separates policy labels and numbered clauses", () => {
  assert.deepEqual(
    splitLeadingHeading("AUTHORITY: The Protective Covenants and Bylaws."),
    { heading: "AUTHORITY:", body: "The Protective Covenants and Bylaws." },
  );
  assert.deepEqual(
    splitLeadingHeading("3. Notice and Comment. Proposed text must be sent."),
    { heading: "3. Notice and Comment.", body: "Proposed text must be sent." },
  );
  assert.deepEqual(splitLeadingHeading("Plain paragraph without prefix."), {
    heading: null,
    body: "Plain paragraph without prefix.",
  });
});
