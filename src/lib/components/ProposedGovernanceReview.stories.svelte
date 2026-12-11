<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ProposedGovernanceReview from "./ProposedGovernanceReview.svelte";

  const { Story } = defineMeta({
    title: "Domain/ProposedGovernanceReview",
    component: ProposedGovernanceReview,
    tags: ["autodocs"],
    parameters: {
      layout: "fullscreen",
    },
    args: {
      email: "resident@fallscreekranch.org",
    },
  });
</script>

<Story name="Default" />
