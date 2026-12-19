<script lang="ts">
  import { page } from "$app/state";
  import { Button } from "$lib/components/ui/button/index.js";

  let notFound = $derived(page.status === 404);
  let heading = $derived(notFound ? "Page not found" : "Something went wrong");
</script>

<svelte:head>
  <title>{heading} · Falls Creek Ranch</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<section class="border-b border-aspen-line bg-snow px-4 py-16 md:px-6 md:py-24">
  <div class="mx-auto max-w-[46rem]">
    <p class="mb-3 text-[0.72rem] font-semibold tracking-[0.16em] text-red-cliff uppercase tabular-nums">
      Error {page.status}
    </p>
    <h1 class="text-[clamp(2.65rem,6vw,4.5rem)] leading-none tracking-[-0.03em] text-balance">
      {heading}
    </h1>
    <p class="mt-5 max-w-[52ch] text-lg leading-normal text-charcoal-soft">
      {#if notFound}
        The page you were looking for has moved or no longer exists.
      {:else}
        {page.error?.message ?? "An unexpected error occurred."}
      {/if}
    </p>
    <div class="mt-8 flex flex-wrap gap-3">
      <Button href="/" size="lg" class="h-11 px-4">Back to the home page</Button>
      <Button href="/contact-us/" variant="outline" size="lg" class="h-11 bg-transparent px-4 text-ponderosa hover:bg-aspen">
        Contact us
      </Button>
    </div>
  </div>
</section>
