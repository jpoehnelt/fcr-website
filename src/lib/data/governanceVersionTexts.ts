import type { VersionSlotKey } from "./proposedGovernance.js";

const versionModules = import.meta.glob<string>("./governance-versions/**/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
});

/**
 * Looks up the normalized text snapshot for a given policy ID and version slot.
 */
export function getPolicyVersionText(
  policyId: string,
  version: VersionSlotKey,
): string | null {
  const key = `./governance-versions/${policyId}/${version}.md`;
  return versionModules[key] ?? null;
}
