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

const structuredLeanModules = import.meta.glob<unknown>(
  "./governance-versions/**/lean.json",
  {
    import: "default",
    eager: true,
  },
);

const parsedStructuredPolicies = new Map<string, StructuredPolicyDocument>();

for (const [key, rawDoc] of Object.entries(structuredLeanModules)) {
  const match = key.match(/^\.\/governance-versions\/([^/]+)\/lean\.json$/);
  if (!match) continue;
  parsedStructuredPolicies.set(
    match[1],
    StructuredPolicyDocumentSchema.parse(rawDoc),
  );
}

/**
 * Looks up the parsed structured JSON document for the concise Board working draft.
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
  if (version === "lean") {
    const doc = getStructuredPolicy(policyId);
    return doc ? renderStructuredPolicyToText(doc) : null;
  }
  const key = `./governance-versions/${policyId}/${version}.md`;
  return versionModules[key] ?? null;
}
