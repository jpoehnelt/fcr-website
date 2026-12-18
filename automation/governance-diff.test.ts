import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  computeDocumentDiff,
  computeParagraphSimilarity,
  countTodoMarkers,
  getCrsUrl,
  splitCrsSegments,
  splitLeadingHeading,
  splitTodoSegments,
} from "../src/lib/governance-diff.ts";
import {
  renderStructuredPolicyToText,
  StructuredPolicyDocumentSchema,
} from "../src/lib/governance-policy-schema.ts";

test("identical documents produce zero changes and identical flag", () => {
  const text = "Section 1. Assessments are due August 1.\n\nSection 2. Water bills are due on the 10th.";
  const result = computeDocumentDiff(text, text);

  assert.equal(result.identical, true);
  assert.equal(result.addedWords, 0);
  assert.equal(result.removedWords, 0);
  assert.equal(result.changedBlocks, 0);
  assert.equal(result.unchangedBlocks, 2);
  assert.deepEqual(result.blocks, [
    {
      type: "equal",
      text: "Section 1. Assessments are due August 1.",
      leftIndex: 0,
      rightIndex: 0,
    },
    {
      type: "equal",
      text: "Section 2. Water bills are due on the 10th.",
      leftIndex: 1,
      rightIndex: 1,
    },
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

test("unrelated removed and added paragraphs stay separate while revised paragraphs pair as modify", () => {
  const left =
    "Paragraph A stays.\n\nParagraph B removed.\n\n1. Repayment Plan. Owners may cure over six months.";
  const right =
    "Paragraph A stays.\n\nBrand new introductory sentence.\n\nParagraph C added.\n\n1. Repayment Plan. Owners may cure over eighteen months.";
  const result = computeDocumentDiff(left, right);

  assert.equal(result.identical, false);
  assert.equal(result.unchangedBlocks, 1);
  assert.equal(result.blocks[0].type, "equal");

  const removed = result.blocks.filter((b) => b.type === "remove");
  const added = result.blocks.filter((b) => b.type === "add");
  const modified = result.blocks.filter((b) => b.type === "modify");

  assert.equal(removed.length, 1);
  assert.equal(added.length, 2);
  assert.equal(modified.length, 1);
  if (modified[0]?.type === "modify") {
    assert.match(modified[0].leftText, /six months/);
    assert.match(modified[0].rightText, /eighteen months/);
  }
});

test("computeParagraphSimilarity distinguishes metadata labels, shared clauses, and unrelated text", () => {
  assert.ok(
    computeParagraphSimilarity(
      "AUTHORITY: The Declaration and Bylaws.",
      "AUTHORITY: The Protective Covenants and Bylaws.",
    ) >= 0.85,
  );
  assert.ok(
    computeParagraphSimilarity(
      "EFFECTIVE DATE: October 1, 2025",
      "EFFECTIVE DATE: February 1, 2027",
    ) >= 0.85,
  );
  assert.equal(
    computeParagraphSimilarity(
      "SUBJECT: Collection of unpaid assessments.",
      "EFFECTIVE DATE: February 1, 2027",
    ),
    0,
  );
  assert.equal(
    computeParagraphSimilarity(
      "PURPOSE: Uniform collection procedure.",
      "AUTHORITY: Protective Covenants and Bylaws.",
    ),
    0,
  );
  assert.ok(
    computeParagraphSimilarity(
      "7. Repayment Plan. Owners may enter an 18-month repayment plan.",
      "4. 18-Month Repayment Plan. The Association shall offer an 18-month written repayment plan.",
    ) >= 0.28,
  );
});

test("computeDocumentDiff aligns real Collection Policy Altitude draft against Board Working Draft", () => {
  const baseDir = path.resolve("src/lib/data/governance-versions/collection");
  const altitudeText = fs.readFileSync(path.join(baseDir, "proposed.md"), "utf8");
  const finalDoc = StructuredPolicyDocumentSchema.parse(
    JSON.parse(fs.readFileSync(path.join(baseDir, "final.json"), "utf8")),
  );
  const workingText = renderStructuredPolicyToText(finalDoc);

  const result = computeDocumentDiff(altitudeText, workingText);

  const subjectBlock = result.blocks.find(
    (b) => b.type === "remove" && b.text.startsWith("SUBJECT:"),
  );
  const purposeBlock = result.blocks.find(
    (b) => b.type === "remove" && b.text.startsWith("PURPOSE:"),
  );
  assert.ok(subjectBlock, "SUBJECT: should emit as remove rather than cross-pairing");
  assert.ok(purposeBlock, "PURPOSE: should emit as remove rather than cross-pairing");

  const modifyBlocks = result.blocks.filter(
    (b): b is Extract<(typeof result.blocks)[number], { type: "modify" }> =>
      b.type === "modify",
  );

  assert.ok(
    modifyBlocks.some(
      (b) =>
        b.leftText.startsWith("AUTHORITY:") &&
        b.rightText.startsWith("AUTHORITY:"),
    ),
    "AUTHORITY: should align with AUTHORITY:",
  );
  assert.ok(
    modifyBlocks.some(
      (b) =>
        b.leftText.startsWith("EFFECTIVE DATE:") &&
        b.rightText.startsWith("EFFECTIVE DATE:"),
    ),
    "EFFECTIVE DATE: should align with EFFECTIVE DATE:",
  );
  assert.ok(
    modifyBlocks.some(
      (b) =>
        b.leftText.includes("7. Repayment Plan.") &&
        b.rightText.includes("4. 18-Month Repayment Plan."),
    ),
    "7. Repayment Plan. should align with 4. 18-Month Repayment Plan.",
  );
  assert.ok(
    modifyBlocks.some(
      (b) =>
        b.leftText.includes("9. Application of Payments.") &&
        b.rightText.includes("5. Application of Payments."),
    ),
    "9. Application of Payments. should align with 5. Application of Payments.",
  );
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

test("splitCrsSegments links C.R.S. sections and ignores non-statute numbers", () => {
  assert.equal(getCrsUrl("38-33.3-209.5"), "https://colorado.public.law/statutes/crs_38-33.3-209.5");

  assert.deepEqual(
    splitCrsSegments("C.R.S. 38-33.3-209.5(1)(b)(I) and 38-33.3-308, 7-127-203."),
    [
      {
        kind: "crs",
        text: "C.R.S. 38-33.3-209.5(1)(b)(I)",
        section: "38-33.3-209.5",
        href: "https://colorado.public.law/statutes/crs_38-33.3-209.5",
      },
      { kind: "text", text: " and " },
      {
        kind: "crs",
        text: "38-33.3-308",
        section: "38-33.3-308",
        href: "https://colorado.public.law/statutes/crs_38-33.3-308",
      },
      { kind: "text", text: ", " },
      {
        kind: "crs",
        text: "7-127-203",
        section: "7-127-203",
        href: "https://colorado.public.law/statutes/crs_7-127-203",
      },
      { kind: "text", text: "." },
    ],
  );

  assert.deepEqual(
    splitCrsSegments(
      "section 7-136-106, C.R.S., section 24-71.3-105, C.R.S., C.R.S. 13-21-109, and section 38-33-110 (7)",
    ).filter((s) => s.kind === "crs"),
    [
      {
        kind: "crs",
        text: "7-136-106",
        section: "7-136-106",
        href: "https://colorado.public.law/statutes/crs_7-136-106",
      },
      {
        kind: "crs",
        text: "24-71.3-105",
        section: "24-71.3-105",
        href: "https://colorado.public.law/statutes/crs_24-71.3-105",
      },
      {
        kind: "crs",
        text: "C.R.S. 13-21-109",
        section: "13-21-109",
        href: "https://colorado.public.law/statutes/crs_13-21-109",
      },
      {
        kind: "crs",
        text: "38-33-110 (7)",
        section: "38-33-110",
        href: "https://colorado.public.law/statutes/crs_38-33-110",
      },
    ],
  );

  const nonStatutes = "FY 22-2324-25, phone (970) 247-0506, date 2/18/26, typo 18-33.3-303.";
  assert.deepEqual(splitCrsSegments(nonStatutes), [
    { kind: "text", text: nonStatutes },
  ]);
});

test("aligns 2:1 condensed merges and 1:2 splits without false removals", () => {
  const mergeDiff = computeDocumentDiff(
    [
      "(c) No Director shall solicit or accept gifts, gratuities, favors, or loans from prospective vendors seeking contractual relations.",
      "(d) No Director shall accept a gift or favor made with the intent of influencing an official action.",
    ].join("\n\n"),
    "(c) refuse gifts, gratuities, favors, or loans intended to influence official action or offered by actual or prospective vendors;",
  );

  assert.equal(mergeDiff.blocks.length, 1);
  assert.equal(mergeDiff.blocks[0].type, "modify");
  assert.ok(mergeDiff.blocks[0].leftText.includes("(c)"));
  assert.ok(mergeDiff.blocks[0].leftText.includes("(d)"));

  const splitDiff = computeDocumentDiff(
    "(c) refuse gifts, gratuities, favors, or loans intended to influence official action or offered by actual or prospective vendors;",
    [
      "(c) No Director shall solicit or accept gifts, gratuities, favors, or loans from prospective vendors seeking contractual relations.",
      "(d) No Director shall accept a gift or favor made with the intent of influencing an official action.",
    ].join("\n\n"),
  );

  assert.equal(splitDiff.blocks.length, 1);
  assert.equal(splitDiff.blocks[0].type, "modify");
  assert.ok(splitDiff.blocks[0].rightText.includes("(c)"));
  assert.ok(splitDiff.blocks[0].rightText.includes("(d)"));
});

test("conflict-of-interests diff aligns Code of Ethics clauses and merges (c)+(d) into (c)", () => {
  const dir = path.resolve("src/lib/data/governance-versions/conflict-of-interests");
  const proposedText = fs.readFileSync(path.join(dir, "proposed.md"), "utf8");
  const finalDoc = StructuredPolicyDocumentSchema.parse(
    JSON.parse(fs.readFileSync(path.join(dir, "final.json"), "utf8")),
  );
  const diff = computeDocumentDiff(proposedText, renderStructuredPolicyToText(finalDoc));

  const modifyBlocks = diff.blocks.filter(
    (b): b is Extract<(typeof diff.blocks)[number], { type: "modify" }> =>
      b.type === "modify",
  );

  assert.ok(
    modifyBlocks.some(
      (b) =>
        b.leftText.startsWith("7. Code of Ethics.") &&
        b.rightText.startsWith("3. Director Code of Ethics."),
    ),
    "7. Code of Ethics. should align with 3. Director Code of Ethics.",
  );

  assert.ok(
    modifyBlocks.some(
      (b) =>
        b.leftText.includes("(c) No Director shall solicit or accept") &&
        b.leftText.includes("(d) No Director shall accept a gift or favor") &&
        b.rightText.startsWith("(c) refuse gifts, gratuities, favors, or loans"),
    ),
    "Altitude (c) and (d) should merge onto Working Draft (c)",
  );

  const ethicsLabels = ["(a)", "(b)", "(c)", "(d)", "(e)", "(f)", "(g)", "(h)", "(i)"];
  for (const label of ethicsLabels) {
    assert.ok(
      modifyBlocks.some((b) => b.rightText.startsWith(`${label} `)),
      `Working Draft ${label} should align as modify instead of add`,
    );
  }

  const ethicsRemovals = diff.blocks.filter(
    (b) =>
      b.type === "remove" &&
      /^\([a-k]\)\s+/i.test(b.text) &&
      !/disclose|conflict/i.test(b.text),
  );
  assert.equal(ethicsRemovals.length, 1);
  assert.ok(
    ethicsRemovals[0].text.startsWith("(f) No Director shall willingly misrepresent"),
  );
});

test("diff blocks preserve source and target paragraph indices across edits, merges, and splits", () => {
  const left = [
    "Intro unchanged.",
    "Removed notice.",
    "(c) No Director shall solicit or accept gifts, gratuities, favors, or loans from prospective vendors seeking contractual relations.",
    "(d) No Director shall accept a gift or favor made with the intent of influencing an official action.",
    "Single clause split into two parts covering reserve funding and annual review schedule.",
  ].join("\n\n");

  const right = [
    "Intro unchanged.",
    "Inserted purpose block.",
    "(c) refuse gifts, gratuities, favors, or loans intended to influence official action or offered by actual or prospective vendors;",
    "Single clause split into two parts covering reserve funding.",
    "Single clause split into two parts covering annual review schedule.",
  ].join("\n\n");

  const result = computeDocumentDiff(left, right);
  const equal = result.blocks.find((b) => b.type === "equal");
  assert.ok(equal && equal.type === "equal");
  assert.equal(equal.leftIndex, 0);
  assert.equal(equal.rightIndex, 0);

  const removed = result.blocks.find((b) => b.type === "remove");
  assert.ok(removed && removed.type === "remove");
  assert.equal(removed.leftIndex, 1);

  const added = result.blocks.find((b) => b.type === "add");
  assert.ok(added && added.type === "add");
  assert.equal(added.rightIndex, 1);

  const merged = result.blocks.find(
    (b) => b.type === "modify" && b.leftCount === 2,
  );
  assert.ok(merged && merged.type === "modify");
  assert.equal(merged.leftIndex, 2);
  assert.equal(merged.rightIndex, 2);
  assert.equal(merged.rightCount, 1);

  const split = result.blocks.find(
    (b) => b.type === "modify" && b.rightCount === 2,
  );
  assert.ok(split && split.type === "modify");
  assert.equal(split.leftIndex, 4);
  assert.equal(split.leftCount, 1);
  assert.equal(split.rightIndex, 3);
});
