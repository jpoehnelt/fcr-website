<script lang="ts">
  import LinkedPolicyText from "$lib/components/LinkedPolicyText.svelte";
  import MemberPageHeader from "$lib/components/MemberPageHeader.svelte";
  import PolicyVersionDiff, {
    type CompareLayout,
    type ReviewMode,
  } from "$lib/components/PolicyVersionDiff.svelte";
  import { getPolicyVersionText } from "$lib/data/governanceVersionTexts.js";
  import {
    ADOPTION_TIMELINE_NOTES,
    EXISTING_DOCUMENT_NOTES,
    PROPOSED_GOVERNANCE_DRAFTS,
    type ComparableVersionKey,
    type ProposedGovernanceDraft,
    type VersionSlotKey,
  } from "$lib/data/proposedGovernance.js";
  import {
    countScratchpadItems,
    EMPTY_SCRATCHPAD,
    formatScratchpadMarkdown,
    loadScratchpadFromStorage,
    normalizeParagraphEditText,
    saveScratchpadToStorage,
    type ScratchpadState,
  } from "$lib/governance-scratchpad.js";
  import { countTodoMarkers, splitLeadingHeading, splitParagraphs } from "$lib/governance-diff.js";
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import CheckIcon from "@lucide/svelte/icons/check";
  import CopyIcon from "@lucide/svelte/icons/copy";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import ExternalLinkIcon from "@lucide/svelte/icons/external-link";
  import MailIcon from "@lucide/svelte/icons/mail";
  import RotateCcwIcon from "@lucide/svelte/icons/rotate-ccw";
  import SendIcon from "@lucide/svelte/icons/send";
  import Trash2Icon from "@lucide/svelte/icons/trash-2";
  import { onMount, tick } from "svelte";

  export interface GovernanceFeedbackFormResult {
    feedbackSent?: boolean;
    recipient?: string;
    sentCopy?: boolean;
    sentAt?: string;
    feedbackError?: string;
    previewOnly?: boolean;
  }

  export type EnhanceFeedbackAction = (
    form: HTMLFormElement,
    handlers: {
      onStart: () => void;
      onDone: (result: GovernanceFeedbackFormResult) => void;
    },
  ) => { destroy?: () => void };

  interface Props {
    email: string;
    feedbackRecipient?: string;
    emailEnabled?: boolean;
    feedbackAction?: string;
    feedbackResult?: GovernanceFeedbackFormResult | null;
    enhanceFeedbackForm?: EnhanceFeedbackAction;
  }

  const {
    email,
    feedbackRecipient = "secretary@fallscreekranch.org",
    emailEnabled = true,
    feedbackAction = "?/sendFeedback",
    feedbackResult = null,
    enhanceFeedbackForm,
  }: Props = $props();

  type FilterOption = "all" | "required" | "other";

  let filter = $state<FilterOption>("all");
  let selectedPolicyId = $state<string>(PROPOSED_GOVERNANCE_DRAFTS[0].id);
  let mode = $state<ReviewMode>("read");
  let compareLayout = $state<CompareLayout>("inline");
  let readVersion = $state<ComparableVersionKey>("final");
  let pairFrom = $state<ComparableVersionKey>("proposed");
  let pairTo = $state<ComparableVersionKey>("final");
  let hideUnchanged = $state<boolean>(false);

  let copiedPolicyLink = $state<boolean>(false);
  let showNotesPanel = $state<boolean>(false);
  let copiedExport = $state<boolean>(false);
  let confirmingClear = $state<boolean>(false);
  let urlSynced = $state<boolean>(false);

  let feedbackCoverMessage = $state<string>("");
  let feedbackSendCopy = $state<boolean>(true);
  let feedbackSending = $state<boolean>(false);
  let feedbackState = $state<GovernanceFeedbackFormResult | null>(null);

  let scratchpad = $state<ScratchpadState>(EMPTY_SCRATCHPAD);
  let detailPaneEl: HTMLElement | undefined = $state();
  let notesDrawerEl: HTMLElement | undefined = $state();

  $effect(() => {
    if (feedbackResult) {
      feedbackState = feedbackResult;
      showNotesPanel = true;
    }
  });

  const ccioaCount = PROPOSED_GOVERNANCE_DRAFTS.filter(
    (draft) => draft.category === "ccioa-required",
  ).length;
  const otherCount = PROPOSED_GOVERNANCE_DRAFTS.length - ccioaCount;

  const todoCounts = $derived.by(() => {
    const map: Record<string, number> = {};
    for (const draft of PROPOSED_GOVERNANCE_DRAFTS) {
      const finalText = getPolicyVersionText(draft.id, "final") ?? "";
      map[draft.id] = countTodoMarkers(finalText);
    }
    return map;
  });

  const visibleDrafts = $derived.by(() => {
    if (filter === "required") {
      return PROPOSED_GOVERNANCE_DRAFTS.filter(
        (draft) => draft.category === "ccioa-required",
      );
    }
    if (filter === "other") {
      return PROPOSED_GOVERNANCE_DRAFTS.filter(
        (draft) => draft.category !== "ccioa-required",
      );
    }
    return PROPOSED_GOVERNANCE_DRAFTS;
  });

  const selectedDraft = $derived.by((): ProposedGovernanceDraft => {
    return (
      PROPOSED_GOVERNANCE_DRAFTS.find(
        (draft) => draft.id === selectedPolicyId,
      ) ??
      visibleDrafts[0] ??
      PROPOSED_GOVERNANCE_DRAFTS[0]
    );
  });

  const scratchpadSummary = $derived(countScratchpadItems(scratchpad));
  const totalScratchpadItems = $derived(
    scratchpadSummary.totalEdits + scratchpadSummary.totalComments,
  );

  const feedbackSummaryText = $derived(
    `${scratchpadSummary.totalEdits} suggested edit(s), ${scratchpadSummary.totalComments} note(s) across ${scratchpadSummary.policyIds.length} document(s)`,
  );

  const structuredReviewGroups = $derived.by(() => {
    const groups: Array<{
      policyId: string;
      title: string;
      comments: typeof scratchpad.comments[string];
      edits: Array<{
        paragraphIndex: number;
        heading: string;
        updatedText: string;
      }>;
    }> = [];

    for (const draft of PROPOSED_GOVERNANCE_DRAFTS) {
      const edit = scratchpad.edits[draft.id];
      const comments = scratchpad.comments[draft.id] ?? [];
      const baseParagraphs = edit
        ? splitParagraphs(getPolicyVersionText(draft.id, edit.baseVersion) ?? "")
        : [];
      const editEntries = edit
        ? Object.entries(edit.paragraphs)
            .map(([idx, updatedText]) => {
              const paragraphIndex = Number(idx);
              const originalText = baseParagraphs[paragraphIndex] ?? "";
              const heading =
                splitLeadingHeading(originalText).heading ??
                `Paragraph ${paragraphIndex + 1}`;
              return { paragraphIndex, heading, updatedText };
            })
            .sort((a, b) => a.paragraphIndex - b.paragraphIndex)
        : [];

      if (comments.length === 0 && editEntries.length === 0) continue;
      groups.push({
        policyId: draft.id,
        title: draft.title,
        comments,
        edits: editEntries,
      });
    }

    return groups;
  });

  const exportedMarkdown = $derived(
    formatScratchpadMarkdown(
      scratchpad,
      PROPOSED_GOVERNANCE_DRAFTS,
      (policyId, version) => getPolicyVersionText(policyId, version),
      email,
    ),
  );

  function categoryShortLabel(draft: ProposedGovernanceDraft): string {
    if (draft.category === "ccioa-required") return "Required";
    if (draft.category === "companion") return "Companion";
    return "Operational";
  }

  function categoryFullLabel(draft: ProposedGovernanceDraft): string {
    if (draft.category === "ccioa-required") return "CCIOA Required";
    if (draft.category === "companion") return "Companion Policy";
    return "Operational Document";
  }

  function getPolicyNoteCount(policyId: string): number {
    const editCount = Object.keys(
      scratchpad.edits[policyId]?.paragraphs ?? {},
    ).length;
    const commentCount = (scratchpad.comments[policyId] ?? []).length;
    return editCount + commentCount;
  }

  function normalizeVersionParam(
    value: string | null,
  ): ComparableVersionKey | null {
    if (value === "lean") return "final";
    if (
      value === "original" ||
      value === "proposed" ||
      value === "final" ||
      value === "working"
    ) {
      return value;
    }
    return null;
  }

  function updateFilter(nextFilter: FilterOption) {
    filter = nextFilter;
    const nextList =
      nextFilter === "required"
        ? PROPOSED_GOVERNANCE_DRAFTS.filter((d) => d.category === "ccioa-required")
        : nextFilter === "other"
          ? PROPOSED_GOVERNANCE_DRAFTS.filter((d) => d.category !== "ccioa-required")
          : PROPOSED_GOVERNANCE_DRAFTS;
    if (!nextList.some((d) => d.id === selectedPolicyId) && nextList.length > 0) {
      selectedPolicyId = nextList[0].id;
    }
  }

  function selectPolicy(policyId: string) {
    selectedPolicyId = policyId;
    copiedPolicyLink = false;
    detailPaneEl?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function handleMobilePolicyChange(event: Event) {
    const target = event.currentTarget as HTMLSelectElement;
    selectPolicy(target.value);
  }

  async function copyPolicyLink() {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("policy", selectedDraft.id);
    try {
      await navigator.clipboard.writeText(url.toString());
      copiedPolicyLink = true;
      setTimeout(() => {
        copiedPolicyLink = false;
      }, 2000);
    } catch {
      // Clipboard unavailable in restricted embeds
    }
  }

  async function printSelectedPolicy() {
    await tick();
    if (typeof window !== "undefined") {
      window.print();
    }
  }

  function persistScratchpad(next: ScratchpadState) {
    scratchpad = next;
    saveScratchpadToStorage(next);
  }

  async function openNotesDrawer() {
    showNotesPanel = true;
    confirmingClear = false;
    await tick();
    notesDrawerEl?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function handleSaveParagraphEdit(
    policyId: string,
    baseVersion: VersionSlotKey,
    paragraphIndex: number,
    newText: string,
  ) {
    const normalizedText = normalizeParagraphEditText(newText);
    if (!normalizedText) return;
    const prev = scratchpad.edits[policyId];
    const resolvedBase = prev?.baseVersion ?? baseVersion;
    const nextParagraphs = {
      ...(prev?.paragraphs ?? {}),
      [paragraphIndex]: normalizedText,
    };
    persistScratchpad({
      ...scratchpad,
      edits: {
        ...scratchpad.edits,
        [policyId]: {
          baseVersion: resolvedBase,
          paragraphs: nextParagraphs,
          updatedAt: new Date().toISOString(),
        },
      },
    });
    feedbackState = null;
    if (mode === "read") {
      readVersion = "working";
    } else if (mode === "compare" && pairTo === resolvedBase) {
      pairTo = "working";
    }
  }

  function handleRevertParagraphEdit(policyId: string, paragraphIndex: number) {
    const prev = scratchpad.edits[policyId];
    if (!prev) return;
    const nextParagraphs = { ...prev.paragraphs };
    delete nextParagraphs[paragraphIndex];
    const nextEdits = { ...scratchpad.edits };
    if (Object.keys(nextParagraphs).length === 0) {
      delete nextEdits[policyId];
      const fallback = prev.baseVersion ?? "final";
      if (readVersion === "working") {
        readVersion = fallback;
      }
      if (pairTo === "working") {
        pairTo = fallback;
      }
      if (pairFrom === "working") {
        pairFrom = fallback;
      }
    } else {
      nextEdits[policyId] = {
        ...prev,
        paragraphs: nextParagraphs,
        updatedAt: new Date().toISOString(),
      };
    }
    feedbackState = null;
    persistScratchpad({
      ...scratchpad,
      edits: nextEdits,
    });
  }

  function handleAddComment(
    policyId: string,
    versionKey: VersionSlotKey,
    paragraphIndex: number | null,
    clauseLabel: string,
    text: string,
  ) {
    const prevComments = scratchpad.comments[policyId] ?? [];
    const newComment = {
      id:
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      policyId,
      versionKey,
      paragraphIndex,
      clauseLabel,
      text,
      createdAt: new Date().toISOString(),
    };
    persistScratchpad({
      ...scratchpad,
      comments: {
        ...scratchpad.comments,
        [policyId]: [...prevComments, newComment],
      },
    });
  }

  function handleDeleteComment(policyId: string, commentId: string) {
    const prevComments = scratchpad.comments[policyId] ?? [];
    const nextCommentsForPolicy = prevComments.filter((c) => c.id !== commentId);
    const nextComments = { ...scratchpad.comments };
    if (nextCommentsForPolicy.length === 0) {
      delete nextComments[policyId];
    } else {
      nextComments[policyId] = nextCommentsForPolicy;
    }
    persistScratchpad({
      ...scratchpad,
      comments: nextComments,
    });
  }

  async function copyNotesMarkdown() {
    if (typeof window === "undefined") return;
    try {
      await navigator.clipboard.writeText(exportedMarkdown);
      copiedExport = true;
      setTimeout(() => {
        copiedExport = false;
      }, 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  function downloadNotesMarkdown() {
    if (typeof window === "undefined") return;
    const blob = new Blob([exportedMarkdown], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `fcr-governance-notes-${new Date().toISOString().slice(0, 10)}.md`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function clearAllScratchpadNotes() {
    if (!confirmingClear) {
      confirmingClear = true;
      return;
    }
    confirmingClear = false;
    if (readVersion === "working") {
      readVersion = "final";
    }
    if (pairTo === "working") {
      pairTo = "final";
    }
    if (pairFrom === "working") {
      pairFrom = "final";
    }
    feedbackState = null;
    persistScratchpad(EMPTY_SCRATCHPAD);
  }

  function attachFeedbackForm(node: HTMLFormElement) {
    if (enhanceFeedbackForm) {
      return enhanceFeedbackForm(node, {
        onStart: () => {
          feedbackSending = true;
          feedbackState = null;
        },
        onDone: (result) => {
          feedbackSending = false;
          feedbackState = result;
        },
      });
    }

    const handleSubmit = (event: SubmitEvent) => {
      event.preventDefault();
      feedbackState = {
        feedbackSent: true,
        recipient: feedbackRecipient,
        sentCopy: feedbackSendCopy,
        sentAt: new Date().toISOString(),
        previewOnly: true,
      };
    };
    node.addEventListener("submit", handleSubmit);
    return {
      destroy: () => node.removeEventListener("submit", handleSubmit),
    };
  }

  onMount(() => {
    scratchpad = loadScratchpadFromStorage();

    const params = new URLSearchParams(window.location.search);
    const policyParam = params.get("policy");
    if (
      policyParam &&
      PROPOSED_GOVERNANCE_DRAFTS.some((draft) => draft.id === policyParam)
    ) {
      selectedPolicyId = policyParam;
    }

    const modeParam = params.get("mode");
    const legacyViewParam = params.get("view");
    const fromParam = params.get("from");
    const toParam = params.get("to");
    const layoutParam = params.get("layout");

    if (modeParam === "compare" || modeParam === "read") {
      mode = modeParam;
    } else if (
      legacyViewParam === "inline" ||
      legacyViewParam === "side-by-side" ||
      fromParam !== null ||
      toParam !== null
    ) {
      mode = "compare";
    }

    if (layoutParam === "side-by-side" || legacyViewParam === "side-by-side") {
      compareLayout = "side-by-side";
    } else if (layoutParam === "inline" || legacyViewParam === "inline") {
      compareLayout = "inline";
    }

    const normalizedFrom = normalizeVersionParam(fromParam);
    if (normalizedFrom) {
      pairFrom = normalizedFrom;
    }
    const normalizedTo = normalizeVersionParam(toParam);
    if (normalizedTo) {
      pairTo = normalizedTo;
    }

    if (params.get("changed") === "1") {
      hideUnchanged = true;
    }

    urlSynced = true;
  });

  $effect(() => {
    if (!urlSynced || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("policy", selectedDraft.id);
    url.searchParams.set("mode", mode);

    if (mode === "compare") {
      url.searchParams.set("layout", compareLayout);
      url.searchParams.set("from", pairFrom);
      url.searchParams.set("to", pairTo);
      if (hideUnchanged) {
        url.searchParams.set("changed", "1");
      } else {
        url.searchParams.delete("changed");
      }
    } else {
      url.searchParams.delete("layout");
      url.searchParams.delete("from");
      url.searchParams.delete("to");
      url.searchParams.delete("changed");
    }

    url.searchParams.delete("view");
    window.history.replaceState({}, "", url.toString());
  });
</script>

<MemberPageHeader
  {email}
  title="Proposed 2026 Governance Policies"
  lede="Working drafts under Board review. Not yet reviewed by legal counsel or adopted."
/>

<main class="review-shell">
  <div class="utility-bar">
    <a class="utility-link" href="/members/">
      <ArrowLeftIcon size={14} />
      Member dashboard
    </a>

    <div class="utility-center">
      <span>Working drafts only, not yet in effect. Current policies remain binding.</span>
      <details class="inline-details">
        <summary>Adoption rules</summary>
        <div class="details-popover">
          <ul>
            {#each ADOPTION_TIMELINE_NOTES as note (note)}
              <li>{note}</li>
            {/each}
          </ul>
        </div>
      </details>
    </div>

    <a class="utility-link" href="/governance/">
      Current policies
      <ExternalLinkIcon size={13} />
    </a>
  </div>

  <div class="master-detail">
    <aside class="policy-sidebar" aria-label="Governance documents">
      <div class="filter-tabs" role="tablist" aria-label="Filter policies">
        <button
          type="button"
          class="filter-tab"
          class:is-active={filter === "all"}
          role="tab"
          aria-selected={filter === "all"}
          onclick={() => updateFilter("all")}
        >
          All ({PROPOSED_GOVERNANCE_DRAFTS.length})
        </button>
        <button
          type="button"
          class="filter-tab"
          class:is-active={filter === "required"}
          role="tab"
          aria-selected={filter === "required"}
          onclick={() => updateFilter("required")}
        >
          Required ({ccioaCount})
        </button>
        <button
          type="button"
          class="filter-tab"
          class:is-active={filter === "other"}
          role="tab"
          aria-selected={filter === "other"}
          onclick={() => updateFilter("other")}
        >
          Other ({otherCount})
        </button>
      </div>

      <ul class="policy-nav-list">
        {#each visibleDrafts as draft (draft.id)}
          {@const openCount = todoCounts[draft.id] ?? 0}
          {@const noteCount = getPolicyNoteCount(draft.id)}
          {@const isSelected = draft.id === selectedDraft.id}
          <li>
            <button
              type="button"
              class="policy-nav-item"
              class:is-selected={isSelected}
              aria-current={isSelected ? "true" : undefined}
              onclick={() => selectPolicy(draft.id)}
            >
              <span class="policy-nav-title">{draft.title}</span>
              <span class="policy-nav-sub">
                {categoryShortLabel(draft)}{openCount > 0
                  ? ` · ${openCount} open`
                  : ""}{noteCount > 0 ? ` · ${noteCount} saved` : ""}
              </span>
            </button>
          </li>
        {/each}
      </ul>
    </aside>

    <div class="mobile-policy-bar">
      <label class="mobile-label" for="mobile-policy-select">Policy</label>
      <select
        id="mobile-policy-select"
        class="mobile-select"
        value={selectedDraft.id}
        onchange={handleMobilePolicyChange}
      >
        {#each visibleDrafts as draft (draft.id)}
          <option value={draft.id}>
            {draft.title} ({categoryShortLabel(draft)})
          </option>
        {/each}
      </select>
    </div>

    <section class="detail-pane" bind:this={detailPaneEl}>
      <header class="detail-header">
        <div class="detail-title-block">
          <h2 class="detail-title">{selectedDraft.title}</h2>
          <p class="detail-meta">
            {categoryFullLabel(selectedDraft)}{#if selectedDraft.ccioaTopic}{" "}(<LinkedPolicyText text={selectedDraft.ccioaTopic} highlightTodos={false} />){/if}{(todoCounts[selectedDraft.id] ?? 0) > 0
              ? ` · ${todoCounts[selectedDraft.id]} open`
              : ""}
          </p>
        </div>

        <div class="detail-header-actions">
          {#if selectedDraft.currentPolicyHref}
            <a
              class="header-action-link"
              href={selectedDraft.currentPolicyHref}
              target="_blank"
              rel="noreferrer"
            >
              {selectedDraft.currentPolicyLabel ?? "Current PDF"}
              <ExternalLinkIcon size={13} />
            </a>
          {/if}

          <button
            type="button"
            class="notes-toggle-btn"
            class:has-items={totalScratchpadItems > 0}
            aria-expanded={showNotesPanel}
            onclick={() => {
              showNotesPanel = !showNotesPanel;
              confirmingClear = false;
            }}
          >
            <MailIcon size={14} />
            {totalScratchpadItems > 0
              ? `Review & send (${totalScratchpadItems})`
              : "Review & send"}
          </button>
        </div>
      </header>

      {#if showNotesPanel}
        <div class="notes-export-drawer" bind:this={notesDrawerEl}>
          {#if totalScratchpadItems === 0}
            <div class="notes-empty-guide">
              <div class="notes-export-head">
                <strong>No saved edits or notes yet</strong>
                <button
                  type="button"
                  class="drawer-btn"
                  onclick={() => {
                    showNotesPanel = false;
                  }}
                >
                  Close
                </button>
              </div>
              <p class="empty-guide-copy">
                Use <strong>Edit</strong> or <strong>Note</strong> on any clause in Read or Compare view to draft wording changes or leave comments. Saved notes stay in this browser and can be emailed directly to <strong>{feedbackRecipient}</strong> or downloaded as Markdown from here.
              </p>
            </div>
          {:else}
            <div class="notes-export-head">
              <span>
                <strong>{scratchpadSummary.totalEdits}</strong> {scratchpadSummary.totalEdits === 1 ? "edit" : "edits"}, <strong>{scratchpadSummary.totalComments}</strong> {scratchpadSummary.totalComments === 1 ? "note" : "notes"} across {scratchpadSummary.policyIds.length} {scratchpadSummary.policyIds.length === 1 ? "policy" : "policies"} (saved in this browser).
              </span>
              <div class="notes-export-actions">
                <button
                  type="button"
                  class="drawer-btn"
                  onclick={copyNotesMarkdown}
                >
                  {#if copiedExport}
                    <CheckIcon size={13} />
                    Copied
                  {:else}
                    <CopyIcon size={13} />
                    Copy Markdown
                  {/if}
                </button>
                <button
                  type="button"
                  class="drawer-btn"
                  onclick={downloadNotesMarkdown}
                >
                  <DownloadIcon size={13} />
                  Download .md
                </button>
                <button
                  type="button"
                  class="drawer-btn danger-btn"
                  onclick={clearAllScratchpadNotes}
                >
                  <Trash2Icon size={13} />
                  {confirmingClear ? "Confirm clear all" : "Clear all"}
                </button>
                <button
                  type="button"
                  class="drawer-btn"
                  onclick={() => {
                    showNotesPanel = false;
                    confirmingClear = false;
                  }}
                >
                  Close
                </button>
              </div>
            </div>

            <div class="review-groups">
              {#each structuredReviewGroups as group (group.policyId)}
                <div class="review-group">
                  <button
                    type="button"
                    class="review-group-title"
                    onclick={() => selectPolicy(group.policyId)}
                  >
                    {group.title}
                  </button>
                  <ul class="review-group-list">
                    {#each group.comments as comment (comment.id)}
                      <li class="review-group-item">
                        <span class="review-item-tag">
                          Note · {comment.paragraphIndex !== null
                            ? `Paragraph ${comment.paragraphIndex + 1} (${comment.clauseLabel})`
                            : "General"}
                        </span>
                        <span class="review-item-text">{comment.text}</span>
                        <button
                          type="button"
                          class="review-item-action"
                          onclick={() => handleDeleteComment(group.policyId, comment.id)}
                          title="Delete note"
                          aria-label="Delete note"
                        >
                          <Trash2Icon size={12} />
                        </button>
                      </li>
                    {/each}
                    {#each group.edits as editItem (`${group.policyId}:${editItem.paragraphIndex}`)}
                      <li class="review-group-item">
                        <span class="review-item-tag is-edit">
                          Edit · {editItem.heading} (Paragraph {editItem.paragraphIndex + 1})
                        </span>
                        <span class="review-item-text">{editItem.updatedText}</span>
                        <button
                          type="button"
                          class="review-item-action"
                          onclick={() =>
                            handleRevertParagraphEdit(
                              group.policyId,
                              editItem.paragraphIndex,
                            )}
                          title="Revert paragraph edit"
                        >
                          <RotateCcwIcon size={12} />
                        </button>
                      </li>
                    {/each}
                  </ul>
                </div>
              {/each}
            </div>

            <form
              method="POST"
              action={feedbackAction}
              use:attachFeedbackForm
              class="feedback-send-form"
            >
              <input type="hidden" name="feedbackMarkdown" value={exportedMarkdown} />
              <input type="hidden" name="summary" value={feedbackSummaryText} />

              <label class="feedback-field-label" for="feedback-cover-message">
                Cover note to the Board (optional)
              </label>
              <textarea
                id="feedback-cover-message"
                name="coverMessage"
                rows="2"
                class="feedback-cover-textarea"
                placeholder="Optional message to the Board (overall thoughts, priorities, or questions)..."
                bind:value={feedbackCoverMessage}
              ></textarea>

              <div class="feedback-submit-row">
                <label class="copy-check-label">
                  <input
                    type="checkbox"
                    name="sendCopy"
                    bind:checked={feedbackSendCopy}
                  />
                  <span>Send a copy to {email}</span>
                </label>

                <button
                  type="submit"
                  class="send-board-btn"
                  disabled={!emailEnabled || feedbackSending}
                >
                  <SendIcon size={14} />
                  {feedbackSending
                    ? "Sending..."
                    : `Send to Board (${feedbackRecipient})`}
                </button>
              </div>

              {#if !emailEnabled}
                <p class="feedback-config-note">
                  Direct email isn't configured in this environment yet — use Copy Markdown or Download .md above.
                </p>
              {/if}

              {#if feedbackState?.feedbackError}
                <div class="feedback-alert is-error" role="alert">
                  {feedbackState.feedbackError}
                </div>
              {:else if feedbackState?.feedbackSent}
                <div class="feedback-alert is-success" role="status">
                  <span>
                    {#if feedbackState.previewOnly}
                      Preview ready: {totalScratchpadItems} item(s) compiled for {feedbackState.recipient ?? feedbackRecipient}. On the live members site, this sends directly via email.
                    {:else}
                      Notes emailed to <strong>{feedbackState.recipient ?? feedbackRecipient}</strong>{feedbackState.sentCopy ? ` (copy sent to ${email})` : ""}. Your notes stay saved in this browser until you clear them.
                    {/if}
                  </span>
                  <button
                    type="button"
                    class="drawer-btn danger-btn"
                    onclick={clearAllScratchpadNotes}
                  >
                    <Trash2Icon size={12} />
                    {confirmingClear ? "Confirm clear saved notes" : "Clear saved notes"}
                  </button>
                </div>
              {/if}
            </form>

            <details class="markdown-preview-details">
              <summary>Preview compiled Markdown</summary>
              <pre class="notes-preview">{exportedMarkdown}</pre>
            </details>
          {/if}
        </div>
      {/if}

      <details class="context-drawer">
        <summary>
          Board review notes &amp; version summary ({selectedDraft.reviewFlags.length} notes)
        </summary>
        <div class="context-drawer-body">
          <p class="draft-summary">
            <LinkedPolicyText text={selectedDraft.summary} highlightTodos={false} />
          </p>

          {#if selectedDraft.reviewFlags.length > 0}
            <ul class="review-flags-list">
              {#each selectedDraft.reviewFlags as flag (flag)}
                <li>
                  <LinkedPolicyText text={flag} highlightTodos={false} />
                </li>
              {/each}
            </ul>
          {/if}

          {#if selectedDraft.keyTerms.length > 0}
            <div class="table-scroll">
              <table class="terms-table">
                <thead>
                  <tr>
                    <th>Provision</th>
                    {#each selectedDraft.versions as version (version.key)}
                      <th>{version.shortLabel}</th>
                    {/each}
                  </tr>
                </thead>
                <tbody>
                  {#each selectedDraft.keyTerms as row (row.label)}
                    <tr>
                      <td class="term-label">{row.label}</td>
                      {#each selectedDraft.versions as version (version.key)}
                        {@const val = row.values[version.key] ?? ""}
                        <td class:is-todo={val.includes("[TODO")}>
                          {#if val}
                            <LinkedPolicyText text={val} />
                          {:else}
                            N/A
                          {/if}
                        </td>
                      {/each}
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}
        </div>
      </details>

      <PolicyVersionDiff
        policyId={selectedDraft.id}
        title={selectedDraft.title}
        versions={selectedDraft.versions}
        {mode}
        {compareLayout}
        {readVersion}
        fromKey={pairFrom}
        toKey={pairTo}
        {hideUnchanged}
        copiedLink={copiedPolicyLink}
        workingEdit={scratchpad.edits[selectedDraft.id] ?? null}
        comments={scratchpad.comments[selectedDraft.id] ?? []}
        onChangeMode={(nextMode) => {
          mode = nextMode;
        }}
        onChangeCompareLayout={(nextLayout) => {
          compareLayout = nextLayout;
        }}
        onChangeReadVersion={(nextVersion) => {
          readVersion = nextVersion;
        }}
        onChangePair={(nextFrom, nextTo) => {
          pairFrom = nextFrom;
          pairTo = nextTo;
        }}
        onToggleHideUnchanged={(nextHide) => {
          hideUnchanged = nextHide;
        }}
        onCopyLink={copyPolicyLink}
        onPrintPolicy={printSelectedPolicy}
        onSaveParagraphEdit={(baseVersion, paragraphIndex, newText) =>
          handleSaveParagraphEdit(
            selectedDraft.id,
            baseVersion,
            paragraphIndex,
            newText,
          )}
        onRevertParagraphEdit={(paragraphIndex) =>
          handleRevertParagraphEdit(selectedDraft.id, paragraphIndex)}
        onAddComment={(versionKey, paragraphIndex, clauseLabel, text) =>
          handleAddComment(
            selectedDraft.id,
            versionKey,
            paragraphIndex,
            clauseLabel,
            text,
          )}
        onDeleteComment={(commentId) =>
          handleDeleteComment(selectedDraft.id, commentId)}
      />

      <details class="context-drawer bottom-drawer">
        <summary>
          Controlling FCR documents ({EXISTING_DOCUMENT_NOTES.length})
        </summary>
        <div class="context-drawer-body">
          <ul class="governing-docs-list">
            {#each EXISTING_DOCUMENT_NOTES as doc (doc.href)}
              <li>
                <a href={doc.href} target="_blank" rel="noreferrer">
                  {doc.title}
                  <ExternalLinkIcon size={12} />
                </a>
                <span class="doc-desc">{doc.description}</span>
              </li>
            {/each}
            <li>
              <a
                href="https://leg.colorado.gov/laws/colorado-revised-statutes"
                target="_blank"
                rel="noopener noreferrer"
              >
                Colorado Revised Statutes (Official General Assembly Index)
                <ExternalLinkIcon size={12} />
              </a>
              <span class="doc-desc">
                Official state statute portal (CCIOA Title 38 Article 33.3 and Nonprofit Act Title 7). Inline C.R.S. links in this viewer open directly to colorado.public.law section text.
              </span>
            </li>
          </ul>
        </div>
      </details>
      {#if totalScratchpadItems > 0 && !showNotesPanel}
        <div class="sticky-feedback-bar">
          <span class="sticky-feedback-count">
            <strong>{scratchpadSummary.totalEdits}</strong> {scratchpadSummary.totalEdits === 1 ? "edit" : "edits"}, <strong>{scratchpadSummary.totalComments}</strong> {scratchpadSummary.totalComments === 1 ? "note" : "notes"} saved in this browser
          </span>
          <button
            type="button"
            class="sticky-send-btn"
            onclick={openNotesDrawer}
          >
            <MailIcon size={14} />
            Review &amp; send to Board
          </button>
        </div>
      {/if}
    </section>
  </div>
</main>

<style>
  .review-shell {
    max-width: 84rem;
    margin: 0 auto;
    padding: 0 var(--space-4, 1rem) var(--space-8, 3rem);
  }

  .utility-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem 1.25rem;
    padding: 0.7rem 0;
    margin-bottom: 1.15rem;
    border-bottom: 1px solid var(--fcr-aspen-line, #e2ded3);
    font-size: 0.84rem;
    color: var(--fcr-charcoal-soft, #525855);
  }

  .utility-link {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    color: var(--fcr-ponderosa, #1e4234);
    text-decoration: none;
    font-weight: 500;
  }

  .utility-link:hover {
    text-decoration: underline;
  }

  .utility-center {
    /* Anchors the adoption-rules popover so it cannot leave the viewport. */
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.55rem;
  }

  .inline-details {
    display: inline-block;
  }

  .inline-details summary {
    cursor: pointer;
    color: var(--fcr-ponderosa, #1e4234);
    font-weight: 500;
    list-style: none;
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .inline-details summary::-webkit-details-marker {
    display: none;
  }

  .details-popover {
    position: absolute;
    left: 0;
    top: calc(100% + 0.4rem);
    z-index: 20;
    width: min(26rem, 100%);
    padding: 0.85rem 1rem;
    border: 1px solid var(--fcr-aspen-line, #d6d1c4);
    border-radius: 6px;
    background: #fff;
    box-shadow: var(--shadow-sm, 0 2px 8px rgba(0, 0, 0, 0.08));
    font-size: 0.82rem;
    line-height: 1.5;
    color: var(--fcr-charcoal, #1e2421);
  }

  .details-popover ul {
    list-style: disc;
    margin: 0;
    padding-left: 1.1rem;
  }

  .details-popover li + li {
    margin-top: 0.4rem;
  }

  .master-detail {
    display: grid;
    grid-template-columns: 15.5rem minmax(0, 1fr);
    gap: 1.75rem;
    align-items: start;
  }

  /* Sits below the sticky site header and scrolls on short windows. */
  .policy-sidebar {
    position: sticky;
    top: 5rem;
    max-height: calc(100vh - 6rem);
    overflow-y: auto;
  }

  .filter-tab:focus-visible,
  .policy-nav-item:focus-visible {
    outline-offset: -2px;
  }

  .filter-tabs {
    display: flex;
    gap: 0.25rem;
    margin-bottom: 0.65rem;
    padding-bottom: 0.5rem;
    border-bottom: 1px solid var(--fcr-aspen-line, #e2ded3);
  }

  .filter-tab {
    flex: 1 1 auto;
    padding: 0.3rem 0.35rem;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--fcr-charcoal-soft, #525855);
    font-size: 0.77rem;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
  }

  .filter-tab:hover {
    color: var(--fcr-charcoal, #1e2421);
    background: var(--fcr-aspen, #f6f4ef);
  }

  .filter-tab.is-active {
    background: var(--fcr-aspen, #f6f4ef);
    color: var(--fcr-ponderosa, #1e4234);
    font-weight: 600;
  }

  .policy-nav-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.12rem;
  }

  .policy-nav-item {
    width: 100%;
    text-align: left;
    padding: 0.48rem 0.65rem;
    border: 0;
    border-left: 2px solid transparent;
    border-radius: 0 4px 4px 0;
    background: transparent;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
  }

  .policy-nav-item:hover {
    background: var(--fcr-aspen, #f6f4ef);
  }

  .policy-nav-item.is-selected {
    border-left-color: var(--fcr-ponderosa, #1e4234);
    background: var(--fcr-aspen, #f6f4ef);
  }

  .policy-nav-title {
    font-size: 0.855rem;
    font-weight: 500;
    line-height: 1.3;
    color: var(--fcr-charcoal, #1e2421);
  }

  .policy-nav-item.is-selected .policy-nav-title {
    font-weight: 600;
    color: var(--fcr-ponderosa, #1e4234);
  }

  .policy-nav-sub {
    font-size: 0.74rem;
    color: var(--fcr-charcoal-soft, #525855);
  }

  .mobile-policy-bar {
    display: none;
  }

  .detail-pane {
    min-width: 0;
    scroll-margin-top: 5rem;
  }

  .detail-header {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem 1.25rem;
    margin-bottom: 0.9rem;
  }

  .detail-title {
    margin: 0;
    font-size: 1.55rem;
    line-height: 1.2;
    color: var(--fcr-ponderosa, #1e4234);
    text-wrap: balance;
  }

  .detail-meta {
    margin: 0.3rem 0 0;
    font-size: 0.86rem;
    color: var(--fcr-charcoal-soft, #525855);
  }

  .detail-header-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    padding-top: 0.15rem;
  }

  .header-action-link {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.84rem;
    font-weight: 500;
    color: var(--fcr-ponderosa, #1e4234);
    text-decoration: none;
  }

  .header-action-link:hover {
    text-decoration: underline;
  }

  .notes-toggle-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.32rem 0.65rem;
    border: 1px solid var(--fcr-aspen-line, #d6d1c4);
    border-radius: 4px;
    background: #fff;
    color: var(--fcr-charcoal, #1e2421);
    font-size: 0.8rem;
    font-weight: 500;
    cursor: pointer;
  }

  .notes-toggle-btn:hover,
  .drawer-btn:hover {
    border-color: var(--fcr-ponderosa, #1e4234);
  }

  .notes-toggle-btn.has-items {
    border-color: var(--fcr-ponderosa, #1e4234);
    color: var(--fcr-ponderosa, #1e4234);
    font-weight: 600;
  }

  .notes-export-drawer {
    scroll-margin-top: 5rem;
    margin-bottom: 1rem;
    padding: 0.9rem 1rem;
    border: 1px solid var(--fcr-aspen-line, #d6d1c4);
    border-radius: 6px;
    background: var(--fcr-aspen, #f6f4ef);
  }

  .empty-guide-copy {
    margin: 0;
    font-size: 0.85rem;
    line-height: 1.5;
    color: var(--fcr-charcoal, #1e2421);
  }

  .review-groups {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    margin-bottom: 0.85rem;
  }

  .review-group {
    padding: 0.6rem 0.75rem;
    border: 1px solid var(--fcr-aspen-line, #e2ded3);
    border-radius: 5px;
    background: #fff;
  }

  .review-group-title {
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--fcr-ponderosa, #1e4234);
    font-size: 0.86rem;
    font-weight: 600;
    cursor: pointer;
    text-align: left;
  }

  .review-group-title:hover {
    text-decoration: underline;
  }

  .review-group-list {
    list-style: none;
    margin: 0.4rem 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .review-group-item {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    font-size: 0.82rem;
    line-height: 1.45;
    color: var(--fcr-charcoal, #1e2421);
  }

  .review-item-tag {
    flex: 0 0 auto;
    font-weight: 600;
    color: #92400e;
  }

  .review-item-tag.is-edit {
    color: var(--fcr-ponderosa, #1e4234);
  }

  .review-item-text {
    flex: 1 1 auto;
    min-width: 0;
  }

  .review-item-action {
    flex: 0 0 auto;
    border: 0;
    background: transparent;
    color: var(--fcr-charcoal-soft, #525855);
    padding: 0.1rem;
    cursor: pointer;
    display: inline-grid;
    place-items: center;
    align-self: flex-start;
    min-width: 1.5rem;
    min-height: 1.5rem;
  }

  .review-item-action:hover {
    color: var(--fcr-charcoal, #1e2421);
  }

  .feedback-send-form {
    padding: 0.75rem 0.85rem;
    border: 1px solid var(--fcr-aspen-line, #d6d1c4);
    border-radius: 5px;
    background: #fff;
  }

  .feedback-field-label {
    display: block;
    margin-bottom: 0.35rem;
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--fcr-charcoal, #1e2421);
  }

  .feedback-cover-textarea {
    width: 100%;
    padding: 0.45rem 0.6rem;
    border: 1px solid var(--fcr-aspen-line, #d6d1c4);
    border-radius: 4px;
    font-family: inherit;
    font-size: 0.86rem;
    line-height: 1.45;
    color: var(--fcr-charcoal, #1e2421);
    resize: vertical;
  }

  .feedback-submit-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    margin-top: 0.6rem;
  }

  .copy-check-label {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.82rem;
    color: var(--fcr-charcoal, #1e2421);
    cursor: pointer;
  }

  .send-board-btn,
  .sticky-send-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    padding: 0.42rem 0.85rem;
    border: 1px solid var(--fcr-ponderosa, #1e4234);
    border-radius: 4px;
    background: var(--fcr-ponderosa, #1e4234);
    color: #fff;
    font-size: 0.82rem;
    font-weight: 600;
    cursor: pointer;
  }

  .send-board-btn:hover:not(:disabled),
  .sticky-send-btn:hover {
    background: var(--fcr-pine-deep, #163d39);
    border-color: var(--fcr-pine-deep, #163d39);
  }

  .send-board-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .feedback-config-note {
    margin: 0.45rem 0 0;
    font-size: 0.78rem;
    color: var(--fcr-charcoal-soft, #525855);
  }

  .feedback-alert {
    margin-top: 0.65rem;
    padding: 0.55rem 0.75rem;
    border-radius: 4px;
    font-size: 0.82rem;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .feedback-alert.is-success {
    background: #f0fdf4;
    border: 1px solid #bbf7d0;
    color: #14532d;
  }

  .feedback-alert.is-error {
    background: #fef2f2;
    border: 1px solid #fecaca;
    color: #7f1d1d;
  }

  .markdown-preview-details {
    margin-top: 0.65rem;
  }

  .markdown-preview-details summary {
    cursor: pointer;
    font-size: 0.8rem;
    font-weight: 500;
    color: var(--fcr-charcoal-soft, #525855);
    margin-bottom: 0.4rem;
  }

  .sticky-feedback-bar {
    position: sticky;
    bottom: 0.75rem;
    z-index: 15;
    margin-top: 1rem;
    padding: 0.65rem 0.9rem;
    border: 1px solid var(--fcr-ponderosa, #1e4234);
    border-radius: 6px;
    background: #fff;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.08);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
  }

  .sticky-feedback-count {
    font-size: 0.84rem;
    color: var(--fcr-charcoal, #1e2421);
  }

  .notes-export-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.65rem;
    font-size: 0.83rem;
    color: var(--fcr-charcoal, #1e2421);
  }

  .notes-export-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .drawer-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.28rem 0.55rem;
    border: 1px solid var(--fcr-aspen-line, #d6d1c4);
    border-radius: 4px;
    background: #fff;
    color: var(--fcr-charcoal, #1e2421);
    font-size: 0.78rem;
    cursor: pointer;
  }

  .danger-btn {
    color: #991b1b;
  }

  .notes-preview {
    margin: 0;
    max-height: 14rem;
    overflow: auto;
    padding: 0.65rem 0.8rem;
    border: 1px solid var(--fcr-aspen-line, #e2ded3);
    border-radius: 4px;
    background: #fff;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.78rem;
    line-height: 1.45;
    white-space: pre-wrap;
  }

  .context-drawer {
    margin-bottom: 1rem;
    border: 1px solid var(--fcr-aspen-line, #e2ded3);
    border-radius: 6px;
    background: var(--fcr-aspen, #f6f4ef);
  }

  .bottom-drawer {
    margin-top: 1.25rem;
    margin-bottom: 0;
  }

  .context-drawer summary {
    padding: 0.6rem 0.9rem;
    font-size: 0.84rem;
    font-weight: 500;
    color: var(--fcr-charcoal, #1e2421);
    cursor: pointer;
  }

  .context-drawer summary:hover,
  .markdown-preview-details summary:hover {
    color: var(--fcr-ponderosa, #1e4234);
  }

  .context-drawer-body {
    padding: 0 0.95rem 0.95rem;
    border-top: 1px solid var(--fcr-aspen-line, #e2ded3);
    background: #fff;
    border-radius: 0 0 6px 6px;
  }

  .draft-summary {
    margin: 0.85rem 0 0;
    font-size: 0.9rem;
    line-height: 1.55;
    color: var(--fcr-charcoal, #1e2421);
  }

  .review-flags-list {
    list-style: disc;
    margin: 0.65rem 0 0;
    padding-left: 1.15rem;
    font-size: 0.86rem;
    line-height: 1.55;
    color: var(--fcr-charcoal, #1e2421);
  }

  .review-flags-list li + li {
    margin-top: 0.3rem;
  }

  .table-scroll {
    margin-top: 0.9rem;
    overflow-x: auto;
  }

  .terms-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.82rem;
  }

  .terms-table th,
  .terms-table td {
    padding: 0.45rem 0.6rem;
    border-bottom: 1px solid var(--fcr-aspen-line, #e2ded3);
    text-align: left;
    vertical-align: top;
  }

  .terms-table th {
    font-weight: 600;
    color: var(--fcr-charcoal-soft, #525855);
    background: var(--fcr-aspen, #f6f4ef);
  }

  .term-label {
    font-weight: 500;
    color: var(--fcr-charcoal, #1e2421);
    white-space: nowrap;
  }

  .terms-table td.is-todo {
    background: #fffbeb;
    color: #78350f;
  }

  .governing-docs-list {
    list-style: none;
    margin: 0.75rem 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .governing-docs-list li {
    font-size: 0.84rem;
    line-height: 1.45;
  }

  .governing-docs-list a {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    font-weight: 600;
    color: var(--fcr-ponderosa, #1e4234);
    text-decoration: none;
    margin-right: 0.45rem;
  }

  .governing-docs-list a:hover {
    text-decoration: underline;
  }

  .doc-desc {
    color: var(--fcr-charcoal-soft, #525855);
  }

  @media (max-width: 959px) {
    .master-detail {
      grid-template-columns: minmax(0, 1fr);
      gap: 0.9rem;
    }

    .policy-sidebar {
      display: none;
    }

    .mobile-policy-bar {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      min-width: 0;
    }

    .mobile-label {
      flex: 0 0 auto;
      font-size: 0.84rem;
      font-weight: 500;
      color: var(--fcr-charcoal-soft, #525855);
    }

    .mobile-select {
      flex: 1 1 0%;
      min-width: 0;
      max-width: 100%;
      padding: 0.42rem 0.6rem;
      border: 1px solid var(--fcr-aspen-line, #d6d1c4);
      border-radius: 4px;
      background: #fff;
      font-size: 0.88rem;
      color: var(--fcr-charcoal, #1e2421);
    }
  }

  /* Narrow screens: label and action on one line, the text below at full width. */
  @media (max-width: 780px) {
    .review-group-item {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: 0.15rem 0.5rem;
    }

    .review-item-tag {
      grid-column: 1;
      grid-row: 1;
    }

    .review-item-action {
      grid-column: 2;
      grid-row: 1;
      align-self: center;
    }

    .review-item-text {
      grid-column: 1 / -1;
      grid-row: 2;
    }

    .send-board-btn {
      flex: 1 1 100%;
    }
  }

  /* Touch: comfortable targets, and 16px fields so iOS does not zoom on focus. */
  @media (pointer: coarse) {
    .filter-tab,
    .notes-toggle-btn,
    .drawer-btn,
    .send-board-btn,
    .sticky-send-btn,
    .mobile-select,
    .copy-check-label,
    .header-action-link,
    .utility-link {
      min-height: 2.75rem;
    }

    .review-item-action {
      min-width: 2.75rem;
      min-height: 2.75rem;
    }

    .mobile-select,
    .feedback-cover-textarea {
      font-size: 1rem;
    }
  }

  @media print {
    .utility-bar,
    .policy-sidebar,
    .mobile-policy-bar,
    .detail-header-actions,
    .notes-export-drawer,
    .sticky-feedback-bar,
    .context-drawer {
      display: none !important;
    }

    .master-detail {
      display: block;
    }
  }
</style>
