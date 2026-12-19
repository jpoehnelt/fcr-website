<script lang="ts">
  import MemberPageHeader from "$lib/components/MemberPageHeader.svelte";
  import MemberSectionTabs from "$lib/components/MemberSectionTabs.svelte";
  import MemberMap from "$lib/components/member-maps/MemberMap.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import ConstructionIcon from "@lucide/svelte/icons/construction";
  import type { PageData } from "./$types";

  let { data }: { data: PageData } = $props();
</script>

<svelte:head>
  <title>Ranch Maps — Falls Creek Ranch</title>
  <meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="member-launchpad">
  <MemberPageHeader email={data.email} title="Ranch maps" lede="Aerial photos, property lines, elevation, and public land around the Ranch. Pinch, or hold Ctrl or ⌘ and scroll, to zoom." />

  <MemberSectionTabs active="maps">
    <Alert.Root class="mb-4">
      <ConstructionIcon class="size-4" />
      <Alert.Title>Under construction</Alert.Title>
      <Alert.Description>
        This map is still being built. Layers, trail lines, and styling may change, and some data may be incomplete or
        inaccurate. Don't rely on it for property boundaries or navigation.
      </Alert.Description>
    </Alert.Root>
    <MemberMap />
  </MemberSectionTabs>
</div>

<style>
  .member-launchpad {
    width: min(calc(100% - (var(--space-5) * 2)), var(--container));
    margin: 0 auto;
    padding: var(--space-6) 0 var(--space-8);
  }

  @media (max-width: 32rem) {
    .member-launchpad {
      width: min(calc(100% - (var(--space-4) * 2)), var(--container));
      padding-top: var(--space-4);
    }
  }
</style>
