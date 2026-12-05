<script lang="ts">
  import MemberPageHeader from "$lib/components/MemberPageHeader.svelte";
  import MemberSectionTabs from "$lib/components/MemberSectionTabs.svelte";
  import MemberMap from "$lib/components/member-maps/MemberMap.svelte";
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
    <MemberMap qgisLayers={data.qgisLayers} />
  </MemberSectionTabs>
</div>
