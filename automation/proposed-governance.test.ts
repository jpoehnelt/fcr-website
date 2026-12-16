import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  ADOPTION_TIMELINE_NOTES,
  EXISTING_DOCUMENT_NOTES,
  PROPOSED_GOVERNANCE_DRAFTS,
} from "../src/lib/data/proposedGovernance.ts";
import {
  renderStructuredPolicyToText,
  StructuredPolicyDocumentSchema,
} from "../src/lib/governance-policy-schema.ts";

const staticRoot = path.resolve("static");
const versionsRoot = path.resolve("src/lib/data/governance-versions");

test("proposed governance catalog covers all 14 drafts with unique ids and readiness/keyTerms", () => {
  assert.equal(PROPOSED_GOVERNANCE_DRAFTS.length, 14);
  const ids = new Set(PROPOSED_GOVERNANCE_DRAFTS.map((draft) => draft.id));
  assert.equal(ids.size, 14);

  const ccioaRequired = PROPOSED_GOVERNANCE_DRAFTS.filter(
    (draft) => draft.category === "ccioa-required",
  );
  assert.equal(ccioaRequired.length, 9);
  assert.ok(ADOPTION_TIMELINE_NOTES.length >= 2);

  for (const draft of PROPOSED_GOVERNANCE_DRAFTS) {
    assert.ok(draft.source.length > 0, `${draft.id} needs source`);
    assert.ok(draft.keyTerms.length >= 2, `${draft.id} should define keyTerms`);
    for (const term of draft.keyTerms) {
      assert.ok(
        typeof term.values.lean === "string" && term.values.lean.trim().length > 0,
        `${draft.id} keyTerm "${term.label}" needs a lean summary`,
      );
    }
  }
});

test("all referenced current policy and governing document uploads exist in static/", () => {
  for (const draft of PROPOSED_GOVERNANCE_DRAFTS) {
    if (draft.currentPolicyHref) {
      assert.ok(
        draft.currentPolicyHref.startsWith("/uploads/"),
        `${draft.id} href must start with /uploads/`,
      );
      const diskPath = path.join(staticRoot, draft.currentPolicyHref.slice(1));
      assert.ok(
        fs.existsSync(diskPath),
        `Missing static file for ${draft.id}: ${diskPath}`,
      );
    }
  }

  for (const doc of EXISTING_DOCUMENT_NOTES) {
    assert.ok(doc.href.startsWith("/uploads/"));
    const diskPath = path.join(staticRoot, doc.href.slice(1));
    assert.ok(fs.existsSync(diskPath), `Missing static file: ${diskPath}`);
  }
});

test("every policy version slot has clean normalized content, honest labels, and operational fixes", () => {
  const hardcodedSectionRegex =
    /(?:Bylaws\s+(?:Sections?|Appendix)|Protective\s+Covenants\s+Sections?|Covenant\s*#\d|Article\s+Tenth\s+of\s+the\s+Articles|Collection\s+Policy\s+Section\s+\d)/i;
  const extractionArtifactRegex =
    /(?:7-127203|decreased 2 by|request 3 of|Colorado 4 law|seventytwo|\bunit address\b|following: 7$|uncured\. 3$|Health: 5$|contact\. 11$|\?\s+Repayment)/m;

  for (const draft of PROPOSED_GOVERNANCE_DRAFTS) {
    assert.ok(
      draft.versions.length >= 3 && draft.versions.length <= 4,
      `${draft.id} should have 3 or 4 version slots`,
    );
    const originalVersion = draft.versions.find((v) => v.key === "original");
    const finalVersion = draft.versions.find((v) => v.key === "final");
    const leanVersion = draft.versions.find((v) => v.key === "lean");
    assert.equal(finalVersion?.label, "Board Working Draft (Full)");
    assert.equal(finalVersion?.shortLabel, "Working (Full)");
    assert.equal(leanVersion?.label, "Board Working Draft (Concise)");
    assert.equal(leanVersion?.shortLabel, "Working Draft");

    if (draft.currentPolicyHref) {
      assert.equal(
        originalVersion?.shortLabel,
        "Current",
        `${draft.id} should use honest Current shortLabel`,
      );
    }

    assert.equal(
      fs.existsSync(path.join(versionsRoot, draft.id, "lean.md")),
      false,
      `${draft.id}/lean.md should be removed after migration to lean.json`,
    );

    for (const version of draft.versions) {
      let content = "";
      if (version.key === "lean") {
        const jsonPath = path.join(versionsRoot, draft.id, "lean.json");
        assert.ok(fs.existsSync(jsonPath), `Missing version file: ${jsonPath}`);
        const doc = StructuredPolicyDocumentSchema.parse(
          JSON.parse(fs.readFileSync(jsonPath, "utf8")),
        );
        assert.equal(
          doc.effectiveDate,
          "February 1, 2027",
          `${draft.id}/lean.json must have February 1, 2027 effectiveDate`,
        );
        if (draft.id === "records-retention-structure") {
          assert.equal(doc.authority, undefined);
        } else {
          assert.equal(
            doc.authority,
            "The Protective Covenants, Articles of Incorporation, Bylaws of the Association, and applicable Colorado law.",
            `${draft.id}/lean.json must have broad AUTHORITY`,
          );
        }
        content = renderStructuredPolicyToText(doc);
        assert.equal(
          hardcodedSectionRegex.test(content),
          false,
          `${draft.id}/lean.json still contains hardcoded Bylaws/Covenants section reference`,
        );
      } else {
        const diskPath = path.join(versionsRoot, draft.id, `${version.key}.md`);
        assert.ok(fs.existsSync(diskPath), `Missing version file: ${diskPath}`);
        content = fs.readFileSync(diskPath, "utf8").trim();
      }

      assert.ok(
        content.length >= 50,
        `Version snapshot too short (${content.length} chars) for ${draft.id}/${version.key}`,
      );
      assert.equal(
        content.startsWith("Proposed governance document."),
        false,
        `${draft.id}/${version.key} still starts with synthetic cover note`,
      );
      assert.equal(
        content.startsWith("Proposed Final (Board-Reconciled"),
        false,
        `${draft.id}/${version.key} still starts with synthetic cover note`,
      );
      assert.notEqual(
        content.split(/\r?\n/, 1)[0].trim().toUpperCase(),
        "DRAFT",
        `${draft.id}/${version.key} still starts with standalone DRAFT heading`,
      );
      assert.equal(
        content.includes("\ufffd"),
        false,
        `${draft.id}/${version.key} contains replacement character U+FFFD`,
      );
      assert.equal(
        content.includes("¶"),
        false,
        `${draft.id}/${version.key} contains pilcrow character`,
      );

      if (version.key === "final" || version.key === "lean") {
        assert.equal(
          content.includes("§"),
          false,
          `${draft.id}/${version.key} contains section symbol`,
        );
        assert.equal(
          content.includes("[DATE]") ||
            content.includes("[30 days after written adoption notice"),
          false,
          `${draft.id}/${version.key} still contains placeholder effective date`,
        );
        assert.equal(
          extractionArtifactRegex.test(content),
          false,
          `${draft.id}/${version.key} contains Word-extraction artifact`,
        );
      }
    }
  }

  for (const id of ["collection", "sample-letter-and-resolutions"]) {
    const finalText = fs.readFileSync(path.join(versionsRoot, id, "final.md"), "utf8");
    const leanText = renderStructuredPolicyToText(
      StructuredPolicyDocumentSchema.parse(
        JSON.parse(fs.readFileSync(path.join(versionsRoot, id, "lean.json"), "utf8")),
      ),
    );
    for (const text of [finalText, leanText]) {
      assert.equal(/10th day of each month/i.test(text), false, `${id} still hardcodes 10th day`);
      assert.equal(/1st\/10th/i.test(text), false, `${id} still hardcodes 1st/10th`);
    }
  }

  const meetingsFinal = fs.readFileSync(
    path.join(versionsRoot, "conduct-of-meetings", "final.md"),
    "utf8",
  );
  const meetingsLean = renderStructuredPolicyToText(
    StructuredPolicyDocumentSchema.parse(
      JSON.parse(
        fs.readFileSync(path.join(versionsRoot, "conduct-of-meetings", "lean.json"), "utf8"),
      ),
    ),
  );
  for (const text of [meetingsFinal, meetingsLean]) {
    assert.equal(
      /sign up on the list|at the time of sign in|attendee sign-in/i.test(text),
      false,
      "conduct-of-meetings still references speaking sign-in sheet",
    );
  }

  const deduplicatedPolicies = [
    "conduct-of-meetings",
    "conflict-of-interests",
    "inspection-and-copying-of-records",
    "retention-and-destruction",
    "adr",
    "collection",
    "enforcement",
    "capital-reserve-fund-governance",
    "capital-reserve-fund-investment",
    "accounting-budgeting-financial-reporting",
  ];
  for (const id of deduplicatedPolicies) {
    const finalText = fs.readFileSync(path.join(versionsRoot, id, "final.md"), "utf8");
    const leanDoc = StructuredPolicyDocumentSchema.parse(
      JSON.parse(fs.readFileSync(path.join(versionsRoot, id, "lean.json"), "utf8")),
    );
    const leanText = renderStructuredPolicyToText(leanDoc);
    const finalWords = finalText.trim().split(/\s+/).length;
    const leanWords = leanText.trim().split(/\s+/).length;
    assert.ok(
      leanWords < finalWords,
      `${id}/lean.json (${leanWords} words) should be shorter than final.md (${finalWords} words)`,
    );
  }

  const serializedCatalog = JSON.stringify({
    PROPOSED_GOVERNANCE_DRAFTS,
    ADOPTION_TIMELINE_NOTES,
    EXISTING_DOCUMENT_NOTES,
  });
  assert.equal(serializedCatalog.includes("\ufffd"), false, "Catalog contains U+FFFD");
  assert.equal(serializedCatalog.includes("¶"), false, "Catalog contains pilcrow");
  assert.equal(serializedCatalog.includes("§"), false, "Catalog contains section symbol");
});
