<script lang="ts">
  import { enhance } from "$app/forms";
  import { goto } from "$app/navigation";
  import MemberPageHeader from "$lib/components/MemberPageHeader.svelte";
  import MemberSectionTabs from "$lib/components/MemberSectionTabs.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import {
    addMinutesToTime,
    formatDateDisplay,
    formatDateLongDisplay,
    formatTimeDisplay,
    formatTimeRange,
    type SlotDuration,
  } from "$lib/tennis.ts";
  import AlertCircleIcon from "@lucide/svelte/icons/alert-circle";
  import CalendarCheckIcon from "@lucide/svelte/icons/calendar-check";
  import CalendarIcon from "@lucide/svelte/icons/calendar";
  import CheckCircle2Icon from "@lucide/svelte/icons/check-circle-2";
  import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
  import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
  import ClockIcon from "@lucide/svelte/icons/clock";
  import InfoIcon from "@lucide/svelte/icons/info";
  import Loader2Icon from "@lucide/svelte/icons/loader-2";
  import Trash2Icon from "@lucide/svelte/icons/trash-2";
  import UserIcon from "@lucide/svelte/icons/user";
  import type { ActionData, PageData } from "./$types";

  let { data, form }: { data: PageData; form: ActionData } = $props();

  const isConfigured = $derived(data.dashboard.configured);
  const cfg = $derived(data.dashboard.configured ? data.dashboard : null);

  let selectedDuration = $state<SlotDuration>(60);
  let selectedStartTime = $state<string>("");
  let residentName = $state("");
  let isSubmitting = $state(false);
  let cancellingId = $state<string | null>(null);

  $effect(() => {
    if (data.dashboard.residentName && !residentName) {
      residentName = data.dashboard.residentName;
    }
  });

  // Available start times for the selected duration
  const availableTimes = $derived.by(() => {
    if (!cfg) return [];
    if (selectedDuration === 30) return cfg.availableStartTimes30;
    if (selectedDuration === 90) return cfg.availableStartTimes90;
    return cfg.availableStartTimes60;
  });

  // Keep selected start time valid
  $effect(() => {
    if (availableTimes.length > 0 && (!selectedStartTime || !availableTimes.includes(selectedStartTime))) {
      selectedStartTime = availableTimes[0];
    }
  });

  // Calculate projected end time
  const projectedEndTime = $derived(
    selectedStartTime ? addMinutesToTime(selectedStartTime, selectedDuration) : "",
  );

  function handleDateChange(newDate: string) {
    if (!cfg) return;
    if (newDate < cfg.todayDate || newDate > cfg.maxDate) return;
    goto(`?date=${newDate}`, { keepFocus: true, noScroll: true });
  }

  function shiftDay(days: number) {
    if (!cfg) return;
    const [y, m, d] = cfg.selectedDate.split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
    const target = date.toISOString().slice(0, 10);
    handleDateChange(target);
  }

  function pickSlot(timeStr: string) {
    if (availableTimes.includes(timeStr)) {
      selectedStartTime = timeStr;
    } else if (cfg?.availableStartTimes30.includes(timeStr)) {
      selectedDuration = 30;
      selectedStartTime = timeStr;
    }
    const formEl = document.getElementById("booking-card");
    if (formEl) {
      formEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }
</script>

<svelte:head>
  <title>Tennis & Pickleball Court — Falls Creek Ranch</title>
  <meta
    name="description"
    content="Reserve court time and check daily schedule for the Falls Creek Ranch tennis and pickleball court."
  />
</svelte:head>

<div class="member-launchpad">
  <MemberPageHeader
    email={data.email}
    title="Tennis & Pickleball Court"
    lede="Reserve court time or check daily availability."
  />

  <MemberSectionTabs active="tennis">
    <div class="tennis-container">
      {#if form?.bannerError}
        <Alert.Root variant="destructive" class="mb-4">
          <AlertCircleIcon class="size-4" aria-hidden="true" />
          <Alert.Title>Reservation Notice</Alert.Title>
          <Alert.Description>{form.bannerError}</Alert.Description>
        </Alert.Root>
      {/if}

      {#if form?.successMessage}
        <Alert.Root role="status" class="mb-4 border-meadow bg-meadow-soft/40 text-ponderosa">
          <CheckCircle2Icon class="size-4 text-ponderosa" aria-hidden="true" />
          <Alert.Title>Success</Alert.Title>
          <Alert.Description>{form.successMessage}</Alert.Description>
        </Alert.Root>
      {/if}

      {#if !isConfigured}
        <!-- Unconfigured or Service Error state -->
        <Card.Root class="border border-dashed border-aspen-line bg-snow">
          <Card.Header>
            <Card.Title class="flex items-center gap-2 font-display text-xl text-ponderosa">
              <CalendarCheckIcon class="size-5 shrink-0 text-creek-deep" aria-hidden="true" />
              Court Reservations System Status
            </Card.Title>
            <Card.Description>
              {#if !data.dashboard.configured && data.dashboard.serviceError}
                The reservation system is connected to Google Calendar, but encountered an error contacting Google.
              {:else}
                The tennis court reservation system is ready in code, but needs a connected Google Calendar backend to store bookings.
              {/if}
            </Card.Description>
          </Card.Header>
          <Card.Content class="space-y-4 text-sm text-charcoal-soft">
            {#if !data.dashboard.configured && data.dashboard.serviceError}
              <div class="rounded-md border border-destructive/40 bg-destructive/5 p-4 font-mono text-xs text-cliff-deep [overflow-wrap:anywhere]">
                <strong>Error detail:</strong> {data.dashboard.serviceError}
              </div>
            {/if}
            <p>
              Please verify the following configuration items:
            </p>
            <ol class="list-decimal space-y-2 pl-5 [overflow-wrap:anywhere]">
              <li>
                <strong>Calendar Sharing:</strong> In Google Calendar Settings &rarr; <em>Share with specific people or groups</em>, ensure the calendar is shared with the website service account <code>{(!data.dashboard.configured && data.dashboard.serviceAccount) || "GOOGLE_SERVICE_ACCOUNT_EMAIL"}</code> with permission <strong>"Make changes to events"</strong>.
              </li>
              <li>
                <strong>Enable Google Calendar API:</strong> In the Google Cloud Console for the project that owns the service account, make sure the <strong>Google Calendar API</strong> (<code>calendar-json.googleapis.com</code>) is enabled.
              </li>
              <li>
                <strong>Calendar ID:</strong> Confirm the calendar ID is <code>{(!data.dashboard.configured && data.dashboard.calendarId) || "GOOGLE_TENNIS_CALENDAR_ID"}</code>.
              </li>
            </ol>
            <p class="text-xs text-charcoal-soft">
              For assistance, contact <a href="mailto:website@fallscreekranch.org" class="underline">website@fallscreekranch.org</a>.
            </p>
          </Card.Content>
        </Card.Root>
      {:else if cfg}
        <!-- Court Guidelines banner -->
        <aside class="court-rules-strip" aria-label="Court guidelines">
          <div class="rules-summary">
            <div class="rules-badge">
              <InfoIcon class="size-4 text-creek-deep" aria-hidden="true" />
              <span>Court Rules</span>
            </div>
            <p>
              Slots available in <strong>30, 60, or 90 minute</strong> blocks up to <strong>30 days in advance</strong>.
              Walk-on play is permitted when unreserved (1 hour limit if others are waiting). Non-marking shoes only.
            </p>
          </div>
          <a
            href="/uploads/2022/03/Falls-Creek-Ranch-Tennis-and-Pickleball-Court.pdf"
            target="_blank"
            rel="noopener noreferrer"
            class="rules-link"
          >
            Full Court Guidelines (PDF) &rarr;
          </a>
        </aside>

        <!-- User's Upcoming Reservations -->
        {#if cfg.userReservations.length > 0}
          <section class="user-reservations-section" aria-labelledby="my-reservations-heading">
            <h2 id="my-reservations-heading" class="section-title">
              <CalendarCheckIcon class="size-5 text-ponderosa" aria-hidden="true" />
              My Upcoming Reservations
            </h2>
            <div class="user-reservations-grid">
              {#each cfg.userReservations as res (res.id)}
                <div class="user-reservation-card">
                  <div class="res-info">
                    <span class="res-date">{formatDateDisplay(res.start.slice(0, 10))}</span>
                    <span class="res-time">{formatTimeRange(res.start, res.end)}</span>
                    <span class="res-name">{res.name}</span>
                  </div>
                  <form
                    method="POST"
                    action="?/cancel"
                    use:enhance={() => {
                      cancellingId = res.id;
                      return async ({ update }) => {
                        cancellingId = null;
                        await update();
                      };
                    }}
                    onsubmit={(e) => {
                      if (!confirm(`Cancel court reservation for ${res.name} on ${formatDateDisplay(res.start.slice(0, 10))}?`)) {
                        e.preventDefault();
                      }
                    }}
                  >
                    <input type="hidden" name="eventId" value={res.id} />
                    <Button
                      type="submit"
                      variant="outline"
                      class="cancel-button"
                      disabled={cancellingId === res.id}
                      aria-busy={cancellingId === res.id}
                    >
                      {#if cancellingId === res.id}
                        <Loader2Icon class="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                      {:else}
                        <Trash2Icon class="size-3.5" aria-hidden="true" />
                      {/if}
                      Cancel
                    </Button>
                  </form>
                </div>
              {/each}
            </div>
          </section>
        {/if}

        <!-- Date selector bar -->
        <div class="date-bar">
          <div class="day-nav-group">
            <button
              type="button"
              class="day-nav-btn"
              disabled={cfg.selectedDate <= cfg.todayDate}
              onclick={() => shiftDay(-1)}
              aria-label="Previous day"
            >
              <ChevronLeftIcon class="size-4" aria-hidden="true" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              class="day-nav-btn day-today-btn"
              class:active={cfg.selectedDate === cfg.todayDate}
              aria-current={cfg.selectedDate === cfg.todayDate ? "date" : undefined}
              onclick={() => handleDateChange(cfg.todayDate)}
            >
              Today
            </button>
            <button
              type="button"
              class="day-nav-btn"
              disabled={cfg.selectedDate >= cfg.maxDate}
              onclick={() => shiftDay(1)}
              aria-label="Next day"
            >
              <span>Next</span>
              <ChevronRightIcon class="size-4" aria-hidden="true" />
            </button>
          </div>

          <div class="date-picker-wrapper">
            <CalendarIcon class="pointer-events-none absolute left-3 size-4 text-creek-deep" aria-hidden="true" />
            <input
              type="date"
              class="date-picker-input"
              value={cfg.selectedDate}
              min={cfg.todayDate}
              max={cfg.maxDate}
              onchange={(e) => handleDateChange(e.currentTarget.value)}
              aria-label="Select date"
            />
          </div>
        </div>

        <div class="schedule-layout">
          <!-- Daily Timeline -->
          <div class="timeline-column">
            <div class="timeline-header">
              <h2>{formatDateLongDisplay(cfg.selectedDate)}</h2>
              <span class="slot-count">
                {cfg.dayReservations.length} {cfg.dayReservations.length === 1 ? 'reservation' : 'reservations'}
              </span>
            </div>

            <div class="timeline-list" role="list">
              {#each cfg.timeline as slot (slot.timeStr)}
                <div
                  role="listitem"
                  class="timeline-slot"
                  class:reserved={slot.reserved}
                  class:is-past={slot.isPast}
                  class:is-mine={slot.reservation?.isOwner}
                >
                  <div class="slot-time">
                    <span class="start-time">{slot.timeFormatted}</span>
                    <span class="end-time">to {slot.endTimeFormatted}</span>
                  </div>

                  <div class="slot-body">
                    {#if slot.reserved && slot.reservation}
                      <div class="reserved-badge">
                        <span class="font-medium text-ponderosa">{slot.reservation.name}</span>
                        {#if slot.reservation.isOwner}
                          <span class="owner-pill">Your booking</span>
                        {/if}
                      </div>
                    {:else if slot.isPast}
                      <span class="past-label">Passed</span>
                    {:else}
                      <div class="available-badge">
                        <span class="available-text">Available</span>
                        <button
                          type="button"
                          class="quick-book-btn"
                          aria-label={`Book this time: ${slot.timeFormatted}`}
                          onclick={() => pickSlot(slot.timeStr)}
                        >
                          Book this time
                        </button>
                      </div>
                    {/if}
                  </div>
                </div>
              {/each}
            </div>
          </div>

          <!-- Booking Form Card -->
          <div class="booking-column">
            <Card.Root id="booking-card" class="booking-card sticky top-20 scroll-mt-20 shadow-sm">
              <Card.Header>
                <Card.Title class="flex items-center gap-2 font-display text-xl text-ponderosa">
                  <CalendarCheckIcon class="size-5 shrink-0 text-creek-deep" aria-hidden="true" />
                  Reserve Court Time
                </Card.Title>
                <Card.Description>
                  Schedule court time for {formatDateDisplay(cfg.selectedDate)}.
                </Card.Description>
              </Card.Header>

              <Card.Content>
                {#if availableTimes.length === 0}
                  <div class="rounded-md border border-meadow bg-meadow-soft/40 p-4 text-sm text-charcoal">
                    <p class="font-semibold text-ponderosa">No available slots</p>
                    <p class="mt-1 text-xs text-charcoal-soft">
                      There are no remaining {selectedDuration}-minute slots available on this date. Try selecting a shorter duration or a different date.
                    </p>
                  </div>
                {:else}
                  <form
                    method="POST"
                    action="?/reserve"
                    use:enhance={() => {
                      isSubmitting = true;
                      return async ({ update }) => {
                        isSubmitting = false;
                        await update();
                      };
                    }}
                    class="space-y-4"
                  >
                    <input type="hidden" name="date" value={cfg.selectedDate} />

                    <!-- Name Field -->
                    <div class="space-y-1.5">
                      <Label for="booking-name" class="flex items-center gap-1.5 text-sm font-semibold text-charcoal">
                        <UserIcon class="size-3.5 text-creek-deep" aria-hidden="true" />
                        Resident Name
                      </Label>
                      <Input
                        id="booking-name"
                        name="name"
                        type="text"
                        bind:value={residentName}
                        required
                        placeholder="e.g. Jane Doe"
                        class="h-11 bg-snow text-base md:h-10 md:text-sm"
                      />
                      <p class="text-xs text-charcoal-soft">
                        Shown to neighbors on the daily schedule.
                      </p>
                    </div>

                    <!-- Duration Radio Buttons -->
                    <div class="space-y-1.5">
                      <Label class="flex items-center gap-1.5 text-sm font-semibold text-charcoal">
                        <ClockIcon class="size-3.5 text-creek-deep" aria-hidden="true" />
                        Duration
                      </Label>
                      <div class="duration-selector" role="radiogroup" aria-label="Duration">
                        <label class="duration-option" class:active={selectedDuration === 30}>
                          <input
                            type="radio"
                            name="duration"
                            value={30}
                            checked={selectedDuration === 30}
                            onchange={() => (selectedDuration = 30)}
                          />
                          <span>30 min</span>
                        </label>
                        <label class="duration-option" class:active={selectedDuration === 60}>
                          <input
                            type="radio"
                            name="duration"
                            value={60}
                            checked={selectedDuration === 60}
                            onchange={() => (selectedDuration = 60)}
                          />
                          <span>60 min (1 hr)</span>
                        </label>
                        <label class="duration-option" class:active={selectedDuration === 90}>
                          <input
                            type="radio"
                            name="duration"
                            value={90}
                            checked={selectedDuration === 90}
                            onchange={() => (selectedDuration = 90)}
                          />
                          <span>90 min (1.5 hr)</span>
                        </label>
                      </div>
                    </div>

                    <!-- Start Time Dropdown -->
                    <div class="space-y-1.5">
                      <Label for="booking-time" class="flex items-center gap-1.5 text-sm font-semibold text-charcoal">
                        <ClockIcon class="size-3.5 text-creek-deep" aria-hidden="true" />
                        Start Time
                      </Label>
                      <select
                        id="booking-time"
                        name="startTime"
                        bind:value={selectedStartTime}
                        class="time-select-input"
                        required
                      >
                        {#each availableTimes as time}
                          <option value={time}>
                            {formatTimeDisplay(time)} &ndash; {formatTimeDisplay(addMinutesToTime(time, selectedDuration))}
                          </option>
                        {/each}
                      </select>
                    </div>

                    <!-- Booking Summary Box -->
                    {#if selectedStartTime && projectedEndTime}
                      <div class="summary-box">
                        <p class="summary-label">Reservation details</p>
                        <p class="summary-value">
                          {formatDateDisplay(cfg.selectedDate)}
                        </p>
                        <p class="summary-sub">
                          {formatTimeDisplay(selectedStartTime)} &ndash; {formatTimeDisplay(projectedEndTime)} ({selectedDuration} mins)
                        </p>
                      </div>
                    {/if}

                    <Button
                      type="submit"
                      class="h-11 w-full bg-ponderosa text-white hover:bg-pine-deep md:h-10"
                      disabled={isSubmitting || !residentName.trim() || !selectedStartTime}
                    >
                      {#if isSubmitting}
                        <Loader2Icon class="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        Confirming...
                      {:else}
                        Reserve Court Time
                      {/if}
                    </Button>
                  </form>
                {/if}
              </Card.Content>
            </Card.Root>
          </div>
        </div>
      {/if}
    </div>
  </MemberSectionTabs>
</div>

<style>
  /* Same page container as the other member views. */
  .member-launchpad {
    width: min(calc(100% - (var(--space-5) * 2)), var(--container));
    margin: 0 auto;
    padding: var(--space-6) 0 var(--space-8);
  }

  .tennis-container {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .court-rules-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-4);
    padding: var(--space-3) var(--space-4);
    background: color-mix(in srgb, var(--fcr-aspen) 40%, var(--fcr-snow));
    border: 1px solid var(--fcr-aspen-line);
    border-radius: var(--radius-md);
  }

  .rules-summary {
    display: flex;
    flex: 1 1 30rem;
    min-width: 0;
    align-items: baseline;
    gap: var(--space-3);
    font-size: var(--text-sm);
    line-height: 1.5;
    color: var(--fcr-charcoal);
  }

  .rules-summary p {
    margin: 0;
    max-width: 62rem;
  }

  .rules-badge {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    gap: var(--space-1);
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    font-size: var(--text-xs);
    line-height: 1.75;
    color: var(--fcr-ponderosa);
    flex-shrink: 0;
  }

  .rules-link {
    display: inline-flex;
    align-items: center;
    min-height: 2rem;
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--fcr-ponderosa);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .rules-link:hover {
    color: var(--fcr-creek-deep);
  }

  /* User Upcoming Reservations */
  .user-reservations-section {
    padding: var(--space-4);
    background: var(--fcr-snow);
    border: 1px solid var(--fcr-aspen-line);
    border-radius: var(--radius-md);
  }

  .section-title {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-family: var(--font-display);
    font-size: var(--text-lg);
    font-weight: 600;
    color: var(--fcr-ponderosa);
    margin: 0 0 var(--space-3);
  }

  .user-reservations-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(18rem, 100%), 1fr));
    gap: var(--space-3);
  }

  .user-reservation-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3);
    background: var(--fcr-snow);
    border: 1px solid var(--fcr-aspen-line);
    border-left: 4px solid var(--fcr-creek-deep);
    border-radius: var(--radius-sm);
  }

  .res-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .res-date {
    font-size: var(--text-xs);
    font-weight: 700;
    color: var(--fcr-ponderosa);
  }

  .res-time {
    font-size: var(--text-sm);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--fcr-charcoal);
  }

  .res-name {
    font-size: var(--text-xs);
    overflow-wrap: anywhere;
    color: var(--fcr-charcoal-soft);
  }

  /* Destructive outline, matching the gate page's "Revoke access". */
  :global(.cancel-button) {
    flex: none;
    border-color: var(--fcr-red-cliff);
    color: var(--fcr-red-cliff);
  }

  :global(.cancel-button:hover) {
    border-color: var(--fcr-cliff-deep);
    background: color-mix(in srgb, var(--fcr-red-cliff) 10%, var(--fcr-snow));
    color: var(--fcr-cliff-deep);
  }

  /* Date selector */
  .date-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    background: var(--fcr-snow);
    border: 1px solid var(--fcr-aspen-line);
    border-radius: var(--radius-md);
  }

  .day-nav-group {
    display: flex;
    align-items: stretch;
    gap: 1px;
    background: var(--fcr-aspen-line);
    border: 1px solid var(--fcr-aspen-line);
    border-radius: var(--radius-sm);
  }

  .day-nav-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-1);
    min-height: 2.5rem;
    padding: var(--space-2) var(--space-3);
    background: var(--fcr-snow);
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--fcr-charcoal);
    cursor: pointer;
    border: none;
    transition:
      background-color 0.15s ease,
      color 0.15s ease;
  }

  .day-nav-btn:hover:not(:disabled) {
    background: var(--fcr-aspen);
    color: var(--fcr-ponderosa);
  }

  /* The group no longer clips its children, so round the outer corners. */
  .day-nav-btn:first-child {
    border-radius: calc(var(--radius-sm) - 1px) 0 0 calc(var(--radius-sm) - 1px);
  }

  .day-nav-btn:last-child {
    border-radius: 0 calc(var(--radius-sm) - 1px) calc(var(--radius-sm) - 1px) 0;
  }

  .day-nav-btn:focus-visible {
    position: relative;
    z-index: 1;
  }

  .day-nav-btn:disabled {
    background: var(--fcr-aspen);
    color: var(--fcr-charcoal-soft);
    cursor: not-allowed;
  }

  .day-nav-btn:disabled :global(svg) {
    opacity: 0.5;
  }

  .day-today-btn.active,
  .day-today-btn.active:hover {
    background: var(--fcr-ponderosa);
    color: var(--fcr-snow);
  }

  .date-picker-wrapper {
    position: relative;
    display: inline-flex;
    align-items: center;
  }

  .date-picker-input {
    min-height: 2.5rem;
    padding: var(--space-2) var(--space-3) var(--space-2) 2.25rem;
    font-size: var(--text-sm);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--fcr-charcoal);
    border: 1px solid var(--fcr-aspen-line);
    border-radius: var(--radius-sm);
    background: var(--fcr-snow);
  }

  /* Schedule layout */
  .schedule-layout {
    display: grid;
    grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
    gap: var(--space-5);
    align-items: start;
  }

  /* Timeline */
  .timeline-column {
    background: var(--fcr-snow);
    border: 1px solid var(--fcr-aspen-line);
    border-radius: var(--radius-md);
    overflow: hidden;
  }

  .timeline-header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-1) var(--space-3);
    padding: var(--space-3) var(--space-4);
    background: color-mix(in srgb, var(--fcr-aspen) 30%, var(--fcr-snow));
    border-bottom: 1px solid var(--fcr-aspen-line);
  }

  .timeline-header h2 {
    font-family: var(--font-display);
    font-size: var(--text-lg);
    font-weight: 600;
    color: var(--fcr-ponderosa);
    margin: 0;
  }

  .slot-count {
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
    color: var(--fcr-charcoal-soft);
  }

  .timeline-list {
    display: flex;
    flex-direction: column;
  }

  .timeline-slot {
    display: flex;
    align-items: center;
    min-height: 3.5rem;
    padding: var(--space-2) var(--space-4);
    gap: var(--space-4);
    border-bottom: 1px solid var(--fcr-aspen-line);
    border-left: 3px solid transparent;
  }

  .timeline-slot:last-child {
    border-bottom: none;
  }

  /* Past slots recede through colour rather than opacity so the text
     stays above AA contrast. */
  .timeline-slot.is-past {
    background: color-mix(in srgb, var(--fcr-aspen) 45%, var(--fcr-snow));
  }

  .timeline-slot.is-past .start-time {
    font-weight: 600;
    color: var(--fcr-charcoal-soft);
  }

  .timeline-slot.reserved {
    background: color-mix(in srgb, var(--fcr-red-cliff) 8%, var(--fcr-snow));
  }

  .timeline-slot.is-mine {
    background: color-mix(in srgb, var(--fcr-creek) 14%, var(--fcr-snow));
    border-left-color: var(--fcr-creek-deep);
  }

  .slot-time {
    display: flex;
    flex-direction: column;
    min-width: 5.5rem;
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
  }

  .start-time {
    font-size: var(--text-sm);
    font-weight: 700;
    color: var(--fcr-charcoal);
  }

  .end-time {
    font-size: var(--text-xs);
    color: var(--fcr-charcoal-soft);
  }

  .slot-body {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .reserved-badge {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-2);
    min-width: 0;
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
  }

  .owner-pill {
    display: inline-block;
    padding: 2px var(--space-2);
    font-size: 0.6875rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    white-space: nowrap;
    background: var(--fcr-creek-deep);
    color: var(--fcr-snow);
    border-radius: 9999px;
  }

  .past-label {
    font-size: var(--text-xs);
    color: var(--fcr-charcoal-soft);
    font-style: italic;
  }

  .available-badge {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    width: 100%;
  }

  .available-text {
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--fcr-ponderosa);
  }

  .quick-book-btn {
    min-height: 2.25rem;
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--fcr-ponderosa);
    background: var(--fcr-snow);
    border: 1px solid var(--fcr-aspen-line);
    border-radius: var(--radius-sm);
    padding: var(--space-1) var(--space-3);
    cursor: pointer;
    white-space: nowrap;
    transition:
      background-color 0.15s ease,
      border-color 0.15s ease;
  }

  .quick-book-btn:hover {
    background: var(--fcr-aspen);
    border-color: var(--fcr-ponderosa);
  }

  /* Booking Card */
  .duration-selector {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 2px;
    background: var(--fcr-aspen-line);
    padding: 2px;
    border-radius: var(--radius-sm);
  }

  .duration-option {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 2.5rem;
    padding: var(--space-2) 4px;
    font-size: var(--text-xs);
    font-weight: 600;
    line-height: 1.2;
    color: var(--fcr-charcoal);
    background: var(--fcr-snow);
    border-radius: calc(var(--radius-sm) - 2px);
    cursor: pointer;
    text-align: center;
    transition:
      background-color 0.15s ease,
      color 0.15s ease;
  }

  .duration-option:hover:not(.active) {
    background: var(--fcr-aspen);
    color: var(--fcr-ponderosa);
  }

  .duration-option input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  /* The radio itself is visually hidden, so show keyboard focus on its label. */
  .duration-option:has(input:focus-visible) {
    z-index: 1;
    outline: 2px solid var(--fcr-creek-deep);
    outline-offset: 2px;
  }

  .duration-option.active {
    background: var(--fcr-ponderosa);
    color: var(--fcr-snow);
  }

  .time-select-input {
    width: 100%;
    min-height: 2.5rem;
    padding: var(--space-2) var(--space-3);
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
    background: var(--fcr-snow);
    border: 1px solid var(--fcr-aspen-line);
    border-radius: var(--radius-sm);
    color: var(--fcr-charcoal);
  }

  .summary-box {
    padding: var(--space-3);
    background: color-mix(in srgb, var(--fcr-aspen) 30%, var(--fcr-snow));
    border: 1px solid var(--fcr-aspen-line);
    border-radius: var(--radius-sm);
  }

  .summary-label {
    font-size: 0.6875rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--fcr-charcoal-soft);
    margin: 0 0 2px 0;
  }

  .summary-value {
    font-size: var(--text-sm);
    font-weight: 700;
    color: var(--fcr-ponderosa);
    margin: 0;
  }

  .summary-sub {
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
    color: var(--fcr-charcoal);
    margin: 2px 0 0 0;
  }

  @media (max-width: 50rem) {
    .schedule-layout {
      grid-template-columns: minmax(0, 1fr);
    }

    /* Touch targets */
    .day-nav-btn,
    .date-picker-input,
    .quick-book-btn,
    .duration-option,
    .time-select-input,
    :global(.cancel-button) {
      min-height: 2.75rem;
    }

    .time-select-input {
      font-size: 1rem;
    }
  }

  @media (max-width: 36rem) {
    .rules-summary {
      flex-direction: column;
      gap: var(--space-1);
    }

    .date-bar {
      align-items: stretch;
      flex-direction: column;
    }

    .day-nav-btn {
      flex: 1;
    }

    .date-picker-wrapper,
    .date-picker-input {
      width: 100%;
    }

    .timeline-slot {
      gap: var(--space-3);
    }
  }

  @media (max-width: 32rem) {
    .member-launchpad {
      width: min(calc(100% - (var(--space-4) * 2)), var(--container));
      padding-top: var(--space-4);
    }
  }
</style>
