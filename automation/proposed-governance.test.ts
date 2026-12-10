import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  ADOPTION_TIMELINE_NOTES,
  EXISTING_DOCUMENT_NOTES,
  PROPOSED_GOVERNANCE_DRAFTS,
} from "../src/lib/data/proposedGovernance.ts";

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

test("every policy version slot has a clean normalized snapshot without synthetic cover notes", () => {
  for (const draft of PROPOSED_GOVERNANCE_DRAFTS) {
    assert.ok(
      draft.versions.length >= 2 && draft.versions.length <= 3,
      `${draft.id} should have 2 or 3 version slots`,
    );
    const hasOriginal = draft.versions.some((v) => v.key === "original");
    if (draft.currentPolicyHref) {
      assert.equal(
        hasOriginal,
        true,
        `${draft.id} has a currentPolicyHref and should include an original version slot`,
      );
    }
    for (const version of draft.versions) {
      const diskPath = path.join(versionsRoot, draft.id, `${version.key}.md`);
      assert.ok(fs.existsSync(diskPath), `Missing version file: ${diskPath}`);
      const content = fs.readFileSync(diskPath, "utf8").trim();
      assert.ok(
        content.length >= 50,
        `Version snapshot too short (${content.length} chars): ${diskPath}`,
      );
      assert.equal(
        content.startsWith("Proposed governance document."),
        false,
        `${diskPath} still starts with synthetic cover note`,
      );
      assert.equal(
        content.startsWith("Proposed Final (Board-Reconciled"),
        false,
        `${diskPath} still starts with synthetic cover note`,
      );
      assert.equal(
        content.includes("\ufffd"),
        false,
        `${diskPath} contains replacement character U+FFFD`,
      );
      assert.equal(
        content.includes("¶"),
        false,
        `${diskPath} contains pilcrow character`,
      );
      if (version.key === "final") {
        assert.equal(
          content.includes("§"),
          false,
          `${diskPath} contains section symbol`,
        );
      }
    }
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
