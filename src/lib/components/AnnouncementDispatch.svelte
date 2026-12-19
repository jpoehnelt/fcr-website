<script lang="ts">
  import {
    formatAnnouncementDate,
    getAnnouncementAnchorId,
    type AnnouncementSummary,
  } from "$lib/announcements";

  interface Props {
    announcements: AnnouncementSummary[];
    unavailable: boolean;
  }

  const { announcements, unavailable }: Props = $props();
  const visibleAnnouncements = $derived(announcements.slice(0, 4));
</script>

<section class="dispatch" aria-labelledby="announcement-heading">
  <div class="dispatch-inner">
    <header>
      <p>Member bulletin</p>
      <h2 id="announcement-heading">From the Ranch</h2>
    </header>

    {#if visibleAnnouncements.length > 0}
      <ol class="announcements" aria-label="Announcements">
        {#each visibleAnnouncements as announcement (announcement.messageId)}
          <li>
            <time datetime={announcement.date}>{formatAnnouncementDate(announcement.date)}</time>
            <a
              href={`/login/?next=${encodeURIComponent(`/members/?tab=announcements#${getAnnouncementAnchorId(announcement.messageId)}`)}`}
            >
              <h3>{announcement.subject}</h3>
              <span class="arrow" aria-hidden="true">→</span>
            </a>
          </li>
        {/each}
      </ol>
    {:else if unavailable}
      <p class="status">Announcements are temporarily unavailable. Please check again soon.</p>
    {:else}
      <p class="status">There are no announcements right now.</p>
    {/if}
  </div>
</section>

<style>
  .dispatch {
    position: relative;
    overflow: hidden;
    color: var(--fcr-snow);
    background: var(--fcr-pine-deep);
  }

  .dispatch::after {
    position: absolute;
    inset: -7rem -5rem auto auto;
    width: 18rem;
    height: 18rem;
    border: 2.75rem solid color-mix(in srgb, var(--fcr-creek) 30%, transparent);
    border-radius: 50%;
    content: "";
    pointer-events: none;
  }

  .dispatch-inner {
    position: relative;
    z-index: 1;
    display: grid;
    max-width: var(--container);
    margin: 0 auto;
    padding: var(--space-6) var(--space-5);
    grid-template-columns: minmax(10rem, 0.32fr) minmax(0, 1fr);
    gap: var(--space-6);
  }

  header {
    padding-top: var(--space-2);
    border-top: 3px solid var(--fcr-meadow);
  }

  header p {
    margin: var(--space-3) 0 var(--space-2);
    color: var(--fcr-meadow-soft);
    font-size: var(--text-xs);
    font-weight: 600;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  header h2 {
    max-width: 8ch;
    margin: 0;
    color: var(--fcr-snow);
    font-size: var(--text-2xl);
  }

  time {
    display: block;
    color: var(--fcr-meadow-soft);
    font-size: var(--text-xs);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .announcements {
    margin: 0;
    padding: 0;
    border-top: 1px solid color-mix(in srgb, var(--fcr-snow) 24%, transparent);
    list-style: none;
  }

  .announcements li {
    display: grid;
    padding: var(--space-1) 0;
    grid-template-columns: minmax(7.5rem, 0.25fr) 1fr;
    align-items: center;
    gap: var(--space-4);
    border-bottom: 1px solid color-mix(in srgb, var(--fcr-snow) 16%, transparent);
  }

  .announcements a {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    padding: var(--space-3) 0;
    color: var(--fcr-snow);
    text-decoration: none;
  }

  .announcements h3 {
    margin: 0;
    color: inherit;
    font-size: var(--text-lg);
    text-wrap: balance;
  }

  .arrow {
    flex: 0 0 auto;
    color: var(--fcr-meadow);
    transition: transform 150ms var(--ease-out);
  }

  .announcements a:hover .arrow { transform: translateX(var(--space-1)); }
  .announcements a:hover h3 {
    text-decoration: underline;
    text-decoration-color: var(--fcr-meadow);
    text-decoration-thickness: 1px;
    text-underline-offset: 0.2em;
  }
  .dispatch :global(:focus-visible) { outline-color: var(--fcr-snow); }
  .announcements li:last-child { border-bottom: 0; }
  .status { align-self: center; margin: 0; color: var(--fcr-meadow-soft); }

  @media (max-width: 900px) {
    .dispatch::after {
      inset: -4.5rem -3.5rem auto auto;
      width: 9rem;
      height: 9rem;
      border-width: 1.5rem;
    }
  }

  @media (max-width: 760px) {
    .dispatch-inner {
      grid-template-columns: 1fr;
      gap: var(--space-4);
    }

    header h2 { max-width: none; }
    .announcements { grid-column: 1; }
  }

  @media (max-width: 620px) {
    .dispatch-inner { padding-inline: var(--space-4); }
  }

  @media (max-width: 420px) {
    .announcements li { padding: var(--space-4) 0 var(--space-1); grid-template-columns: 1fr; gap: var(--space-1); }
    .announcements a { padding: var(--space-1) 0 var(--space-3); }
  }
</style>
