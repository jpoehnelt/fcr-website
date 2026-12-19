<script lang="ts">
  import BookUserIcon from "@lucide/svelte/icons/book-user";
  import CalendarCheckIcon from "@lucide/svelte/icons/calendar-check";
  import KeyRoundIcon from "@lucide/svelte/icons/key-round";
  import MapIcon from "@lucide/svelte/icons/map";
  import MegaphoneIcon from "@lucide/svelte/icons/megaphone";
  import type { Snippet } from "svelte";

  type MemberSection = "announcements" | "directory" | "gate" | "maps" | "tennis";

  interface Props {
    active: MemberSection;
    children: Snippet;
  }

  const { active, children }: Props = $props();
</script>

<nav class="member-sections" aria-label="Member area">
  <a href="/members/" aria-current={active === "announcements" ? "page" : undefined}>
    <MegaphoneIcon aria-hidden="true" />
    <span>
      <strong>Announcements</strong>
      <small>News from around the Ranch</small>
    </span>
  </a>
  <a href="/members/gate/" aria-current={active === "gate" ? "page" : undefined}>
    <KeyRoundIcon aria-hidden="true" />
    <span>
      <strong>Gate access</strong>
      <small>PIN, vehicles, and visitors</small>
    </span>
  </a>
  <a href="/members/directory/" aria-current={active === "directory" ? "page" : undefined}>
    <BookUserIcon aria-hidden="true" />
    <span>
      <strong>Directory</strong>
      <small>Find a Ranch neighbor</small>
    </span>
  </a>
  <a href="/members/maps/" aria-current={active === "maps" ? "page" : undefined}>
    <MapIcon aria-hidden="true" />
    <span>
      <strong>Maps</strong>
      <small>Explore FCR layers</small>
    </span>
  </a>
  <a href="/members/tennis/" aria-current={active === "tennis" ? "page" : undefined}>
    <CalendarCheckIcon aria-hidden="true" />
    <span>
      <strong>Tennis court</strong>
      <small>Reservations & availability</small>
    </span>
  </a>
</nav>

<div class="member-view">
  {@render children()}
</div>

<style>
  .member-sections {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 1px;
    margin-top: var(--space-4);
    border: 1px solid var(--fcr-aspen-line);
    background: var(--fcr-aspen-line);
  }
  .member-sections a {
    position: relative;
    display: flex;
    min-width: 0;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    background: color-mix(in srgb, var(--fcr-snow) 68%, var(--fcr-aspen));
    color: var(--fcr-charcoal-soft);
    text-decoration: none;
    transition:
      background-color 150ms var(--ease-out),
      color 150ms var(--ease-out);
  }
  /* Inset so neighbouring tabs cannot paint over the focus ring. */
  .member-sections a:focus-visible {
    z-index: 1;
    outline-offset: -3px;
    border-radius: 0;
  }
  .member-sections a::before {
    position: absolute;
    inset: -1px 0 auto;
    height: 3px;
    background: transparent;
    content: "";
  }
  .member-sections a:hover {
    background: var(--fcr-snow);
    color: var(--fcr-ponderosa);
  }
  .member-sections a[aria-current="page"] {
    background: var(--fcr-snow);
    color: var(--fcr-ponderosa);
  }
  .member-sections a[aria-current="page"]::before {
    background: var(--fcr-red-cliff);
  }
  .member-sections :global(svg) {
    width: var(--space-5);
    height: var(--space-5);
    flex: none;
    color: var(--fcr-creek-deep);
  }
  .member-sections span,
  .member-sections strong,
  .member-sections small {
    display: block;
  }
  .member-sections strong {
    font-family: var(--font-display);
    font-size: var(--text-lg);
    line-height: 1.1;
  }
  .member-sections small {
    margin-top: var(--space-1);
    color: var(--fcr-charcoal-soft);
    font-size: var(--text-xs);
  }
  .member-view {
    padding-top: var(--space-5);
  }
  /* Five across gets tight before the two-row layout takes over. */
  @media (max-width: 68rem) {
    .member-sections a {
      gap: var(--space-2);
      padding-inline: var(--space-3);
    }
    .member-sections strong { font-size: var(--text-md); }
  }
  @media (max-width: 50rem) {
    .member-sections {
      grid-template-columns: repeat(6, minmax(0, 1fr));
    }
    .member-sections a {
      grid-column: span 2;
    }
    .member-sections a:nth-last-child(-n + 2) {
      grid-column: span 3;
    }
  }
  @media (max-width: 36rem) {
    .member-sections a {
      align-items: center;
      flex-direction: column;
      gap: var(--space-1);
      padding: var(--space-3) var(--space-1);
      text-align: center;
    }
    .member-sections small { display: none; }
    .member-sections strong { font-size: var(--text-sm); }
  }
  /* Narrow phones: give the two longest labels half the row each. */
  @media (max-width: 23rem) {
    .member-sections a:nth-last-child(-n + 2) {
      grid-column: span 2;
    }
    .member-sections a:nth-child(-n + 2) {
      grid-column: span 3;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .member-sections a { transition: none; }
  }
</style>
