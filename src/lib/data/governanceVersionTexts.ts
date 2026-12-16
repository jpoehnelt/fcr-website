import {
  renderStructuredPolicyToText,
  StructuredPolicyDocumentSchema,
  type StructuredPolicyDocument,
} from "../governance-policy-schema.js";
import type { VersionSlotKey } from "./proposedGovernance.js";

const versionModules = import.meta.glob<string>("./governance-versions/**/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
});

const structuredFinalModules = import.meta.glob<unknown>(
  "./governance-versions/**/final.json",
  {
    import: "default",
    eager: true,
  },
);

const parsedStructuredPolicies = new Map<string, StructuredPolicyDocument>();

for (const [key, rawDoc] of Object.entries(structuredFinalModules)) {
  const match = key.match(/^\.\/governance-versions\/([^/]+)\/final\.json$/);
  if (!match) continue;
  parsedStructuredPolicies.set(
    match[1],
    StructuredPolicyDocumentSchema.parse(rawDoc),
  );
}

/**
 * Looks up the parsed structured JSON document for the Board working draft.
 */
export function getStructuredPolicy(
  policyId: string,
): StructuredPolicyDocument | null {
  return parsedStructuredPolicies.get(policyId) ?? null;
}

/**
 * Looks up the normalized text snapshot for a given policy ID and version slot.
 */
export function getPolicyVersionText(
  policyId: string,
  version: VersionSlotKey,
): string | null {
  if (version === "final") {
    const doc = getStructuredPolicy(policyId);
    return doc ? renderStructuredPolicyToText(doc) : null;
  }
  const key = `./governance-versions/${policyId}/${version}.md`;
  return versionModules[key] ?? null;
}
