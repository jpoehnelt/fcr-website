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
    assert.equal(
      /Draft|\(2026\)|Governance Policy:|Board and Member Access Only/i.test(draft.title),
      false,
      `${draft.id} title contains draft/year clutter: ${draft.title}`,
    );
    assert.ok(draft.keyTerms.length >= 2, `${draft.id} should define keyTerms`);
    for (const term of draft.keyTerms) {
      assert.ok(
        typeof term.values.final === "string" && term.values.final.trim().length > 0,
        `${draft.id} keyTerm "${term.label}" needs a final summary`,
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

test("every policy has a single structured final.json working draft with clean text and operational fixes", () => {
  const hardcodedSectionRegex =
    /(?:Bylaws\s+(?:Sections?|Appendix)|Protective\s+Covenants\s+Sections?|Covenant\s*#\d|Article\s+Tenth\s+of\s+the\s+Articles|Collection\s+Policy\s+Section\s+\d)/i;
  const extractionArtifactRegex =
    /(?:7-127203|decreased 2 by|request 3 of|Colorado 4 law|seventytwo|\bunit address\b|following: 7$|uncured\. 3$|Health: 5$|contact\. 11$|\?\s+Repayment)/m;

  for (const draft of PROPOSED_GOVERNANCE_DRAFTS) {
    assert.ok(
      draft.versions.length >= 2 && draft.versions.length <= 3,
      `${draft.id} should have 2 or 3 version slots`,
    );
    const originalVersion = draft.versions.find((v) => v.key === "original");
    const finalVersion = draft.versions.find((v) => v.key === "final");
    const leanSlot = draft.versions.find((v) => (v.key as string) === "lean");
    assert.equal(leanSlot, undefined, `${draft.id} should not expose a separate lean slot`);
    assert.equal(finalVersion?.label, "Board Working Draft");
    assert.equal(finalVersion?.shortLabel, "Working Draft");

    if (draft.currentPolicyHref) {
      assert.equal(
        originalVersion?.shortLabel,
        "Current",
        `${draft.id} should use honest Current shortLabel`,
      );
    }

    for (const removedFile of ["lean.md", "lean.json", "final.md"]) {
      assert.equal(
        fs.existsSync(path.join(versionsRoot, draft.id, removedFile)),
        false,
        `${draft.id}/${removedFile} should not exist after consolidating onto final.json`,
      );
    }

    for (const version of draft.versions) {
      let content = "";
      if (version.key === "final") {
        const jsonPath = path.join(versionsRoot, draft.id, "final.json");
        assert.ok(fs.existsSync(jsonPath), `Missing version file: ${jsonPath}`);
        const doc = StructuredPolicyDocumentSchema.parse(
          JSON.parse(fs.readFileSync(jsonPath, "utf8")),
        );
        assert.equal(
          /INTERNAL BOARD|Mary Ann/i.test(doc.title),
          false,
          `${draft.id}/final.json title contains internal/author clutter: ${doc.title}`,
        );
        assert.equal(
          doc.effectiveDate,
          "February 1, 2027",
          `${draft.id}/final.json must have February 1, 2027 effectiveDate`,
        );
        if (draft.id === "records-retention-structure") {
          assert.equal(doc.authority, undefined);
        } else {
          assert.equal(
            doc.authority,
            "The Protective Covenants, Articles of Incorporation, Bylaws of the Association, and applicable Colorado law.",
            `${draft.id}/final.json must have broad AUTHORITY`,
          );
        }
        content = renderStructuredPolicyToText(doc);
        assert.equal(
          hardcodedSectionRegex.test(content),
          false,
          `${draft.id}/final.json still contains hardcoded Bylaws/Covenants section reference`,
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

      if (version.key === "final") {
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
    const finalText = renderStructuredPolicyToText(
      StructuredPolicyDocumentSchema.parse(
        JSON.parse(fs.readFileSync(path.join(versionsRoot, id, "final.json"), "utf8")),
      ),
    );
    assert.equal(/10th day of each month/i.test(finalText), false, `${id} still hardcodes 10th day`);
    assert.equal(/1st\/10th/i.test(finalText), false, `${id} still hardcodes 1st/10th`);
  }

  const readFinalText = (id: string) =>
    renderStructuredPolicyToText(
      StructuredPolicyDocumentSchema.parse(
        JSON.parse(fs.readFileSync(path.join(versionsRoot, id, "final.json"), "utf8")),
      ),
    );

  const adoptionFinal = readFinalText("adoption-of-policies");
  assert.equal(/Policy Book/i.test(adoptionFinal), false, "adoption-of-policies still references Policy Book");
  assert.ok(adoptionFinal.includes("Association's website"));

  const collectionFinal = readFinalText("collection");
  for (const required of [
    "7 business days",
    "equity",
    "auction",
    "previously entered into a repayment plan",
    "38-33.3-316.3",
  ]) {
    assert.ok(collectionFinal.includes(required), `collection/final.json missing "${required}"`);
  }

  const enforcementFinal = readFinalText("enforcement");
  assert.ok(enforcementFinal.includes("jointly and severally"));
  assert.ok(enforcementFinal.includes("7 days"));

  const meetingsFinal = readFinalText("conduct-of-meetings");
  assert.equal(
    /sign up on the list|at the time of sign in|attendee sign-in/i.test(meetingsFinal),
    false,
    "conduct-of-meetings still references speaking sign-in sheet",
  );
  assert.ok(meetingsFinal.includes("opposing views"));
  assert.ok(meetingsFinal.includes("hybrid"));

  const conflictFinal = readFinalText("conflict-of-interests");
  assert.ok(conflictFinal.includes("annually"));

  const accountingFinal = readFinalText("accounting-budgeting-financial-reporting");
  assert.equal(
    accountingFinal.includes("@durangocpas.com"),
    false,
    "accounting-budgeting-financial-reporting still includes vendor email PII",
  );

  const retentionFinal = readFinalText("retention-and-destruction");
  assert.ok(retentionFinal.includes("C.R.S. 7-136-106"));

  const serializedCatalog = JSON.stringify({
    PROPOSED_GOVERNANCE_DRAFTS,
    ADOPTION_TIMELINE_NOTES,
    EXISTING_DOCUMENT_NOTES,
  });
  assert.equal(serializedCatalog.includes("\ufffd"), false, "Catalog contains U+FFFD");
  assert.equal(serializedCatalog.includes("¶"), false, "Catalog contains pilcrow");
  assert.equal(serializedCatalog.includes("§"), false, "Catalog contains section symbol");
});

test("fines, fees, interest, and reserve amounts are coherent across policies and catalog", () => {
  const readFinalText = (id: string) =>
    renderStructuredPolicyToText(
      StructuredPolicyDocumentSchema.parse(
        JSON.parse(fs.readFileSync(path.join(versionsRoot, id, "final.json"), "utf8")),
      ),
    );

  const collection = readFinalText("collection");
  for (const phrase of [
    "8% per annum",
    "$20.00",
    "$25.00",
    "ongoing assessments and water bills",
  ]) {
    assert.ok(collection.includes(phrase), `collection/final.json missing "${phrase}"`);
  }
  const assessmentIdx = collection.indexOf("unpaid assessments owed");
  const finesIdx = collection.indexOf("unpaid fines");
  assert.ok(assessmentIdx !== -1 && finesIdx !== -1 && assessmentIdx < finesIdx);

  const enforcement = readFinalText("enforcement");
  for (const phrase of [
    "$50.00 every other day",
    "$500.00",
    "$200.00",
    "$300.00",
    "Collection Policy",
    "may not serve as the sole basis for lien foreclosure",
  ]) {
    assert.ok(enforcement.includes(phrase), `enforcement/final.json missing "${phrase}"`);
  }

  const sampleTemplates = readFinalText("sample-letter-and-resolutions");
  for (const phrase of [
    "$25.00",
    "18-Month",
    "30 days",
    "15 days",
    "7 business days",
    "auction",
    "voting suspension",
    "Owner-Chosen 18-Month Schedule",
  ]) {
    assert.ok(
      sampleTemplates.includes(phrase),
      `sample-letter-and-resolutions/final.json missing "${phrase}"`,
    );
  }

  const adr = readFinalText("adr");
  assert.ok(adr.includes("authorized Association charge"));
  assert.equal(adr.includes("collected as an assessment"), false);

  const accounting = readFinalText("accounting-budgeting-financial-reporting");
  assert.ok(accounting.includes("$5,000"));
  assert.ok(accounting.includes("100% of monthly base fees"));

  const reserveGovernance = readFinalText("capital-reserve-fund-governance");
  assert.ok(reserveGovernance.includes("100% of monthly water base service fees"));
  assert.ok(reserveGovernance.includes("minimum capitalization threshold"));
  for (const hardcoded of ["$121,200", "$150,000", "$100,000"]) {
    assert.equal(
      reserveGovernance.includes(hardcoded),
      false,
      `capital-reserve-fund-governance/final.json should not hardcode ${hardcoded}`,
    );
  }

  const reserveInvestment = readFinalText("capital-reserve-fund-investment");
  assert.ok(reserveInvestment.includes("50% of each separate reserve fund"));
  assert.equal(reserveInvestment.includes("$150,000"), false);

  const staleCatalogFigures = ["$150,000", "$150k", "$100,000", "$100k", "$121,200", "$100/mo/lot"];
  for (const id of [
    "capital-reserve-fund-investment",
    "capital-reserve-fund-governance",
    "accounting-budgeting-financial-reporting",
  ]) {
    const draft = PROPOSED_GOVERNANCE_DRAFTS.find((entry) => entry.id === id);
    assert.ok(draft, `Missing draft ${id}`);
    const finalText = [
      draft.summary,
      ...draft.keyTerms.map((term) => term.values.final ?? ""),
    ].join("\n");
    for (const stale of staleCatalogFigures) {
      assert.equal(
        finalText.includes(stale),
        false,
        `${id} catalog summary/final keyTerms still contains removed figure "${stale}"`,
      );
    }
  }
});
