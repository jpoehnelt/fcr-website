<script lang="ts">
  import ProposedGovernanceReview from "$lib/components/ProposedGovernanceReview.svelte";
  import type { PageData } from "./$types";

  const { data }: { data: PageData } = $props();
</script>

<svelte:head>
  <title>Proposed 2026 Governance Policies — Falls Creek Ranch</title>
  <meta
    name="description"
    content="Member review guide for proposed 2026 governance policy updates under Board review."
  />
</svelte:head>

<ProposedGovernanceReview email={data.email} />
