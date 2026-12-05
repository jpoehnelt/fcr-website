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
  <MemberPageHeader email={data.email} title="Ranch maps" lede="Explore the map layers available to Ranch members." />

  <MemberSectionTabs active="maps">
    {#if data.publication.state === "available" || data.qgisLayers.length}
      <MemberMap
        layers={data.publication.state === "available" ? data.publication.layers : []}
        qgisLayers={data.qgisLayers}
      />
    {:else}
      <p class="p-4 border border-border bg-card text-muted-foreground">
        {data.publication.state === "unpublished"
          ? "No map layers have been published for members yet."
          : "Ranch maps are temporarily unavailable."}
      </p>
    {/if}
  </MemberSectionTabs>
</div>
