<script lang="ts">
  import LinkedPolicyText from "$lib/components/LinkedPolicyText.svelte";
  import MemberPageHeader from "$lib/components/MemberPageHeader.svelte";
  import PolicyVersionDiff, {
    type CompareLayout,
    type ReviewMode,
  } from "$lib/components/PolicyVersionDiff.svelte";
  import * as Sheet from "$lib/components/ui/sheet/index.js";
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
    loadReviewedPolicies,
    loadScratchpadFromStorage,
    normalizeParagraphEditText,
    saveReviewedPolicies,
    saveScratchpadToStorage,
    type ScratchpadState,
  } from "$lib/governance-scratchpad.js";
  import { countTodoMarkers, splitLeadingHeading, splitParagraphs } from "$lib/governance-diff.js";
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import ArrowRightIcon from "@lucide/svelte/icons/arrow-right";
  import CheckIcon from "@lucide/svelte/icons/check";
  import CopyIcon from "@lucide/svelte/icons/copy";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import ExternalLinkIcon from "@lucide/svelte/icons/external-link";
  import MailIcon from "@lucide/svelte/icons/mail";
  import PencilIcon from "@lucide/svelte/icons/pencil";
  import RotateCcwIcon from "@lucide/svelte/icons/rotate-ccw";
  import SearchIcon from "@lucide/svelte/icons/search";
  import SendIcon from "@lucide/svelte/icons/send";
  import Trash2Icon from "@lucide/svelte/icons/trash-2";
  import XIcon from "@lucide/svelte/icons/x";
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

  let searchQuery = $state<string>("");
  let selectedPolicyId = $state<string>(PROPOSED_GOVERNANCE_DRAFTS[0].id);
  let mode = $state<ReviewMode>("read");
  let compareLayout = $state<CompareLayout>("inline");
  let readVersion = $state<ComparableVersionKey>("final");
  let pairFrom = $state<ComparableVersionKey>("original");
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
  let reviewedPolicyIds = $state<string[]>([]);
  let jumpTarget = $state<{
    policyId: string;
    paragraphIndex: number | null;
    nonce: number;
  } | null>(null);
  let jumpNonce = 0;

  let editingSheetCommentId = $state<string | null>(null);
  let editingSheetCommentText = $state<string>("");

  let detailPaneEl: HTMLElement | undefined = $state();

  $effect(() => {
    if (feedbackResult) {
      feedbackState = feedbackResult;
      showNotesPanel = true;
    }
  });

  interface SearchIndexEntry {
    id: string;
    titleLower: string;
    summaryLower: string;
    paragraphs: Array<{ index: number; label: string; snippet: string; lower: string }>;
  }

  const searchIndex: SearchIndexEntry[] = PROPOSED_GOVERNANCE_DRAFTS.map((draft) => {
    const rawText = getPolicyVersionText(draft.id, "final") ?? "";
    const paragraphs = splitParagraphs(rawText).map((text, index) => {
      const heading = splitLeadingHeading(text).heading?.replace(/[.:]$/, "");
      const compact = text.replace(/\s+/g, " ").trim();
      const snippet = compact.length > 90 ? `${compact.slice(0, 87)}…` : compact;
      return {
        index,
        label: heading ?? `Paragraph ${index + 1}`,
        snippet,
        lower: compact.toLowerCase(),
      };
    });
    return {
      id: draft.id,
      titleLower: draft.title.toLowerCase(),
      summaryLower: draft.summary.toLowerCase(),
      paragraphs,
    };
  });

  const searchIndexById = new Map(searchIndex.map((entry) => [entry.id, entry]));

  const todoCounts = $derived.by(() => {
    const map: Record<string, number> = {};
    for (const draft of PROPOSED_GOVERNANCE_DRAFTS) {
      const finalText = getPolicyVersionText(draft.id, "final") ?? "";
      map[draft.id] = countTodoMarkers(finalText);
    }
    return map;
  });

  const trimmedSearch = $derived(searchQuery.trim().toLowerCase());

  const searchMatchesByPolicy = $derived.by(() => {
    const map = new Map<
      string,
      { matched: boolean; paragraphMatches: Array<{ index: number; label: string; snippet: string }> }
    >();
    if (!trimmedSearch) {
      for (const draft of PROPOSED_GOVERNANCE_DRAFTS) {
        map.set(draft.id, { matched: true, paragraphMatches: [] });
      }
      return map;
    }

    for (const draft of PROPOSED_GOVERNANCE_DRAFTS) {
      const entry = searchIndexById.get(draft.id);
      if (!entry) {
        map.set(draft.id, { matched: false, paragraphMatches: [] });
        continue;
      }
      const paragraphMatches = entry.paragraphs
        .filter((para) => para.lower.includes(trimmedSearch))
        .map(({ index, label, snippet }) => ({ index, label, snippet }));
      const matched =
        entry.titleLower.includes(trimmedSearch) ||
        entry.summaryLower.includes(trimmedSearch) ||
        paragraphMatches.length > 0;
      map.set(draft.id, { matched, paragraphMatches });
    }
    return map;
  });

  const filteredDrafts = $derived(
    PROPOSED_GOVERNANCE_DRAFTS.filter(
      (draft) => searchMatchesByPolicy.get(draft.id)?.matched ?? false,
    ),
  );

  const groupedDrafts = $derived.by(() => {
    const required = filteredDrafts.filter(
      (draft) => draft.category === "ccioa-required",
    );
    const operational = filteredDrafts.filter(
      (draft) => draft.category !== "ccioa-required",
    );
    return [
      { id: "required", label: "CCIOA Required", drafts: required },
      { id: "other", label: "Other Policies & Resolutions", drafts: operational },
    ].filter((group) => group.drafts.length > 0);
  });

  const reviewedSet = $derived(new Set(reviewedPolicyIds));

  const selectedDraft = $derived.by((): ProposedGovernanceDraft => {
    return (
      PROPOSED_GOVERNANCE_DRAFTS.find(
        (draft) => draft.id === selectedPolicyId,
      ) ?? PROPOSED_GOVERNANCE_DRAFTS[0]
    );
  });

  const selectedPolicyIndex = $derived(
    PROPOSED_GOVERNANCE_DRAFTS.findIndex((draft) => draft.id === selectedDraft.id),
  );
  const previousDraft = $derived(
    selectedPolicyIndex > 0
      ? PROPOSED_GOVERNANCE_DRAFTS[selectedPolicyIndex - 1]
      : null,
  );
  const nextDraft = $derived(
    selectedPolicyIndex >= 0 &&
      selectedPolicyIndex < PROPOSED_GOVERNANCE_DRAFTS.length - 1
      ? PROPOSED_GOVERNANCE_DRAFTS[selectedPolicyIndex + 1]
      : null,
  );
  const isSelectedReviewed = $derived(reviewedSet.has(selectedDraft.id));

  const selectedSearchMatches = $derived(
    trimmedSearch.length >= 2
      ? (searchMatchesByPolicy.get(selectedDraft.id)?.paragraphMatches ?? [])
      : [],
  );

  const scratchpadSummary = $derived(countScratchpadItems(scratchpad));
  const totalScratchpadItems = $derived(
    scratchpadSummary.totalEdits + scratchpadSummary.totalComments,
  );
  const hasAnyFeedback = $derived(
    totalScratchpadItems > 0 || feedbackCoverMessage.trim().length > 0,
  );

  const feedbackSummaryText = $derived(
    totalScratchpadItems > 0
      ? `${scratchpadSummary.totalEdits} suggested edit(s), ${scratchpadSummary.totalComments} comment(s) across ${scratchpadSummary.policyIds.length} document(s)`
      : `General feedback (${selectedDraft.title})`,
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

  const previewFeedbackText = $derived.by(() => {
    const parts: string[] = [];
    const cover = feedbackCoverMessage.trim();
    if (cover) {
      parts.push(
        totalScratchpadItems > 0 ? `Message to the Board:\n${cover}` : cover,
      );
    }
    if (totalScratchpadItems > 0) {
      parts.push(exportedMarkdown.trim());
    }
    return parts.join("\n\n---\n\n");
  });

  function categoryFullLabel(draft: ProposedGovernanceDraft): string {
    if (draft.category === "ccioa-required") return "CCIOA Required";
    if (draft.category === "companion") return "Companion Policy";
    return "Operational Policy";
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

  function toggleReviewedPolicy(policyId: string) {
    const next = reviewedSet.has(policyId)
      ? reviewedPolicyIds.filter((id) => id !== policyId)
      : [...reviewedPolicyIds, policyId];
    reviewedPolicyIds = next;
    saveReviewedPolicies(next);
  }

  function selectPolicy(
    policyId: string,
    options?: { scrollToTop?: boolean },
  ) {
    selectedPolicyId = policyId;
    copiedPolicyLink = false;
    if (options?.scrollToTop !== false && typeof window !== "undefined") {
      void tick().then(() => {
        if (!detailPaneEl) return;
        const rawOffset = getComputedStyle(detailPaneEl)
          .getPropertyValue("--site-header-offset")
          .trim();
        const headerPx = rawOffset.endsWith("rem")
          ? parseFloat(rawOffset) *
            parseFloat(getComputedStyle(document.documentElement).fontSize || "16")
          : parseFloat(rawOffset) || 0;
        const top =
          detailPaneEl.getBoundingClientRect().top + window.scrollY - headerPx - 12;
        window.scrollTo({ top: Math.max(0, top), behavior: "instant" });
      });
    }
  }

  function jumpToParagraph(policyId: string, paragraphIndex: number | null) {
    showNotesPanel = false;
    editingSheetCommentId = null;
    editingSheetCommentText = "";
    selectPolicy(policyId, { scrollToTop: false });
    if (mode !== "read") {
      mode = "read";
    }
    jumpNonce += 1;
    jumpTarget = { policyId, paragraphIndex, nonce: jumpNonce };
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

  function handleUpdateComment(
    policyId: string,
    commentId: string,
    nextText: string,
  ) {
    const trimmed = nextText.trim();
    if (!trimmed) return;
    const prevComments = scratchpad.comments[policyId] ?? [];
    if (!prevComments.some((c) => c.id === commentId)) return;
    feedbackState = null;
    persistScratchpad({
      ...scratchpad,
      comments: {
        ...scratchpad.comments,
        [policyId]: prevComments.map((c) =>
          c.id === commentId ? { ...c, text: trimmed } : c,
        ),
      },
    });
  }

  function startSheetCommentEdit(commentId: string, currentText: string) {
    editingSheetCommentId = commentId;
    editingSheetCommentText = currentText;
  }

  function saveSheetCommentEdit(policyId: string, commentId: string) {
    const trimmed = editingSheetCommentText.trim();
    if (!trimmed) return;
    handleUpdateComment(policyId, commentId, trimmed);
    editingSheetCommentId = null;
    editingSheetCommentText = "";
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

  async function copyFeedbackText() {
    if (typeof window === "undefined" || !previewFeedbackText) return;
    try {
      await navigator.clipboard.writeText(previewFeedbackText);
      copiedExport = true;
      setTimeout(() => {
        copiedExport = false;
      }, 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  function downloadFeedbackText() {
    if (typeof window === "undefined" || !previewFeedbackText) return;
    const blob = new Blob([previewFeedbackText + "\n"], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `fcr-governance-feedback-${new Date().toISOString().slice(0, 10)}.txt`;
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
    reviewedPolicyIds = loadReviewedPolicies();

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
  compact
  {email}
  title="Proposed 2026 Governance Policies"
  lede="Working drafts under Board review. Not yet reviewed by legal counsel or adopted."
/>

<div class="review-shell">
  <div class="utility-bar">
    <a class="utility-link" href="/members/">
      <ArrowLeftIcon size={14} />
      Member dashboard
    </a>

    <div class="utility-right">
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

      <a class="utility-link" href="/governance/">
        Current policies
        <ExternalLinkIcon size={13} />
      </a>
    </div>
  </div>

  <div class="master-detail">
    <aside class="policy-sidebar" aria-label="Governance documents">
      <div class="sidebar-search">
        <div class="search-input-wrap">
          <SearchIcon size={14} class="search-icon" aria-hidden="true" />
          <input
            type="search"
            class="search-input"
            placeholder={`Search all ${PROPOSED_GOVERNANCE_DRAFTS.length} policies...`}
            aria-label={`Search all ${PROPOSED_GOVERNANCE_DRAFTS.length} policies`}
            bind:value={searchQuery}
          />
          {#if searchQuery}
            <button
              type="button"
              class="search-clear-btn"
              onclick={() => {
                searchQuery = "";
              }}
              aria-label="Clear search"
            >
              <XIcon size={13} />
            </button>
          {/if}
        </div>
        <div class="review-progress">
          Reviewed {reviewedPolicyIds.length} of {PROPOSED_GOVERNANCE_DRAFTS.length}
        </div>
      </div>

      {#if groupedDrafts.length === 0}
        <div class="sidebar-empty">
          <p>No policies match "{searchQuery.trim()}"</p>
          <button
            type="button"
            class="drawer-btn"
            onclick={() => {
              searchQuery = "";
            }}
          >
            Clear search
          </button>
        </div>
      {:else}
        {#each groupedDrafts as group (group.id)}
          <div class="policy-nav-group">
            <h3 class="policy-group-label">
              {group.label} ({group.drafts.length})
            </h3>
            <ul class="policy-nav-list">
              {#each group.drafts as draft (draft.id)}
                {@const noteCount = getPolicyNoteCount(draft.id)}
                {@const matchCount =
                  trimmedSearch.length >= 2
                    ? (searchMatchesByPolicy.get(draft.id)?.paragraphMatches.length ?? 0)
                    : 0}
                {@const isSelected = draft.id === selectedDraft.id}
                {@const isReviewed = reviewedSet.has(draft.id)}
                <li>
                  <button
                    type="button"
                    class="policy-nav-item"
                    class:is-selected={isSelected}
                    aria-current={isSelected ? "true" : undefined}
                    onclick={() => selectPolicy(draft.id)}
                  >
                    <span class="policy-nav-title-row">
                      <span class="policy-nav-title">{draft.title}</span>
                      {#if isReviewed}
                        <span class="reviewed-check" aria-label="Reviewed" title="Reviewed">
                          <CheckIcon size={13} />
                        </span>
                      {/if}
                    </span>
                    {#if noteCount > 0 || matchCount > 0}
                      <span class="policy-nav-sub">
                        {matchCount > 0
                          ? `${matchCount} ${matchCount === 1 ? "match" : "matches"}`
                          : ""}{matchCount > 0 && noteCount > 0
                          ? " · "
                          : ""}{noteCount > 0 ? `${noteCount} saved` : ""}
                      </span>
                    {/if}
                  </button>
                </li>
              {/each}
            </ul>
          </div>
        {/each}
      {/if}
    </aside>

    <div class="mobile-policy-bar">
      <div class="search-input-wrap mobile-search-wrap">
        <SearchIcon size={14} class="search-icon" aria-hidden="true" />
        <input
          type="search"
          class="search-input"
          placeholder={`Search all ${PROPOSED_GOVERNANCE_DRAFTS.length} policies...`}
          aria-label="Search policies"
          bind:value={searchQuery}
        />
        {#if searchQuery}
          <button
            type="button"
            class="search-clear-btn"
            onclick={() => {
              searchQuery = "";
            }}
            aria-label="Clear search"
          >
            <XIcon size={13} />
          </button>
        {/if}
      </div>
      <div class="mobile-select-row">
        <label class="mobile-label" for="mobile-policy-select">Policy</label>
        <select
          id="mobile-policy-select"
          class="mobile-select"
          value={selectedDraft.id}
          onchange={handleMobilePolicyChange}
        >
          {#if groupedDrafts.length === 0}
            <option value={selectedDraft.id}>No matches for "{searchQuery.trim()}"</option>
          {:else}
            {#each groupedDrafts as group (group.id)}
              <optgroup label={group.label}>
                {#each group.drafts as draft (draft.id)}
                  <option value={draft.id}>
                    {reviewedSet.has(draft.id) ? "✓ " : ""}{draft.title}
                  </option>
                {/each}
              </optgroup>
            {/each}
          {/if}
        </select>
      </div>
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
              showNotesPanel = true;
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

      <details class="context-drawer">
        <summary>
          {selectedDraft.reviewFlags.length > 0
            ? `What changed & open questions (${selectedDraft.reviewFlags.length} open)`
            : "What changed from current policy"}
        </summary>
        <div class="context-drawer-body">
          <p class="draft-summary">
            <LinkedPolicyText text={selectedDraft.summary} highlightTodos={false} />
          </p>

          {#if selectedDraft.reviewFlags.length > 0}
            <h3 class="drawer-subheading">Open Board / legal counsel questions</h3>
            <ul class="review-flags-list">
              {#each selectedDraft.reviewFlags as flag (flag)}
                <li>
                  <LinkedPolicyText text={flag} highlightTodos={false} />
                </li>
              {/each}
            </ul>
          {/if}

          {#if selectedDraft.keyTerms.length > 0}
            <h3 class="drawer-subheading">Version summary</h3>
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

      {#if selectedSearchMatches.length > 0}
        <div class="search-matches-bar" role="region" aria-label="Search matches in this policy">
          <span class="search-matches-label">
            {selectedSearchMatches.length} {selectedSearchMatches.length === 1 ? "match" : "matches"} in this policy for "{searchQuery.trim()}":
          </span>
          <div class="search-matches-list">
            {#each selectedSearchMatches as match (match.index)}
              <button
                type="button"
                class="search-match-chip"
                onclick={() => jumpToParagraph(selectedDraft.id, match.index)}
                title={match.snippet}
              >
                {match.label}
              </button>
            {/each}
          </div>
        </div>
      {/if}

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
        totalFeedbackCount={totalScratchpadItems}
        {jumpTarget}
        onOpenFeedback={() => {
          showNotesPanel = true;
          confirmingClear = false;
        }}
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
        onUpdateComment={(commentId, nextText) =>
          handleUpdateComment(selectedDraft.id, commentId, nextText)}
        onDeleteComment={(commentId) =>
          handleDeleteComment(selectedDraft.id, commentId)}
      />

      <nav class="policy-pager" aria-label="Policy navigation">
        <div class="pager-slot pager-prev">
          {#if previousDraft}
            <button
              type="button"
              class="pager-btn"
              onclick={() => selectPolicy(previousDraft.id)}
            >
              <ArrowLeftIcon size={14} />
              <span class="pager-btn-text">
                <span class="pager-dir">Previous</span>
                <span class="pager-title">{previousDraft.title}</span>
              </span>
            </button>
          {/if}
        </div>

        <div class="pager-center">
          <button
            type="button"
            class="reviewed-toggle-btn"
            class:is-reviewed={isSelectedReviewed}
            aria-pressed={isSelectedReviewed}
            onclick={() => toggleReviewedPolicy(selectedDraft.id)}
          >
            <CheckIcon size={14} />
            {isSelectedReviewed ? "Reviewed" : "Mark as reviewed"}
          </button>
        </div>

        <div class="pager-slot pager-next">
          {#if nextDraft}
            <button
              type="button"
              class="pager-btn is-next"
              onclick={() => selectPolicy(nextDraft.id)}
            >
              <span class="pager-btn-text">
                <span class="pager-dir">Next</span>
                <span class="pager-title">{nextDraft.title}</span>
              </span>
              <ArrowRightIcon size={14} />
            </button>
          {/if}
        </div>
      </nav>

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
    </section>
  </div>
</div>

<Sheet.Root bind:open={showNotesPanel}>
  <Sheet.Content side="right" class="w-full sm:max-w-lg z-[60] flex flex-col gap-0 p-0 bg-card text-card-foreground">
    <Sheet.Header class="border-b border-border px-5 py-4 pr-12 bg-aspen/60">
      <Sheet.Title class="font-display text-lg text-ponderosa">
        Review &amp; send feedback
      </Sheet.Title>
      <Sheet.Description class="text-sm text-muted-foreground">
        Email comments or wording edits to <strong>{feedbackRecipient}</strong>.
      </Sheet.Description>
    </Sheet.Header>

    <div class="sheet-body">
      {#if totalScratchpadItems > 0}
        <p class="sheet-summary-line">
          <strong>{scratchpadSummary.totalEdits}</strong> {scratchpadSummary.totalEdits === 1 ? "edit" : "edits"}, <strong>{scratchpadSummary.totalComments}</strong> {scratchpadSummary.totalComments === 1 ? "comment" : "comments"} across {scratchpadSummary.policyIds.length} {scratchpadSummary.policyIds.length === 1 ? "policy" : "policies"} (saved in this browser). Click any item to jump to it.
        </p>

        <div class="review-groups">
          {#each structuredReviewGroups as group (group.policyId)}
            <div class="review-group">
              <button
                type="button"
                class="review-group-title"
                onclick={() => {
                  showNotesPanel = false;
                  selectPolicy(group.policyId);
                }}
              >
                {group.title}
              </button>
              <ul class="review-group-list">
                {#each group.comments as comment (comment.id)}
                  <li class="review-group-item" class:is-editing={editingSheetCommentId === comment.id}>
                    {#if editingSheetCommentId === comment.id}
                      <div class="sheet-comment-editor">
                        <textarea
                          rows="2"
                          class="feedback-cover-textarea"
                          bind:value={editingSheetCommentText}
                          aria-label="Edit saved comment"
                        ></textarea>
                        <div class="sheet-comment-editor-actions">
                          <button
                            type="button"
                            class="drawer-btn is-primary-sm"
                            onclick={() => saveSheetCommentEdit(group.policyId, comment.id)}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            class="drawer-btn"
                            onclick={() => {
                              editingSheetCommentId = null;
                              editingSheetCommentText = "";
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    {:else}
                      <button
                        type="button"
                        class="review-item-jump"
                        onclick={() => jumpToParagraph(group.policyId, comment.paragraphIndex)}
                      >
                        <span class="review-item-tag">
                          Comment · {comment.paragraphIndex !== null
                            ? `Paragraph ${comment.paragraphIndex + 1} (${comment.clauseLabel})`
                            : "General"}
                        </span>
                        <span class="review-item-text">{comment.text}</span>
                      </button>
                      <div class="review-item-actions">
                        <button
                          type="button"
                          class="review-item-action"
                          onclick={() => startSheetCommentEdit(comment.id, comment.text)}
                          title="Edit comment"
                          aria-label="Edit comment"
                        >
                          <PencilIcon size={12} />
                        </button>
                        <button
                          type="button"
                          class="review-item-action"
                          onclick={() => handleDeleteComment(group.policyId, comment.id)}
                          title="Delete comment"
                          aria-label="Delete comment"
                        >
                          <Trash2Icon size={12} />
                        </button>
                      </div>
                    {/if}
                  </li>
                {/each}
                {#each group.edits as editItem (`${group.policyId}:${editItem.paragraphIndex}`)}
                  <li class="review-group-item">
                    <button
                      type="button"
                      class="review-item-jump"
                      onclick={() => jumpToParagraph(group.policyId, editItem.paragraphIndex)}
                    >
                      <span class="review-item-tag is-edit">
                        Edit · {editItem.heading} (Paragraph {editItem.paragraphIndex + 1})
                      </span>
                      <span class="review-item-text">{editItem.updatedText}</span>
                    </button>
                    <button
                      type="button"
                      class="review-item-action"
                      onclick={() =>
                        handleRevertParagraphEdit(
                          group.policyId,
                          editItem.paragraphIndex,
                        )}
                      title="Revert paragraph edit"
                      aria-label="Revert paragraph edit"
                    >
                      <RotateCcwIcon size={12} />
                    </button>
                  </li>
                {/each}
              </ul>
            </div>
          {/each}
        </div>
      {/if}

      <form
        method="POST"
        action={feedbackAction}
        use:attachFeedbackForm
        class="feedback-send-form"
      >
        <input
          type="hidden"
          name="feedbackMarkdown"
          value={totalScratchpadItems > 0 ? exportedMarkdown : ""}
        />
        <input type="hidden" name="summary" value={feedbackSummaryText} />

        <label class="feedback-field-label" for="feedback-cover-message">
          {totalScratchpadItems > 0
            ? "Cover message (optional)"
            : "Message to the Board"}
        </label>
        <textarea
          id="feedback-cover-message"
          name="coverMessage"
          rows={totalScratchpadItems > 0 ? 3 : 5}
          class="feedback-cover-textarea"
          placeholder={totalScratchpadItems > 0
            ? "Optional overall thoughts, priorities, or questions..."
            : "Share your overall thoughts, questions, or suggested changes..."}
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
            disabled={!emailEnabled ||
              feedbackSending ||
              (totalScratchpadItems === 0 && feedbackCoverMessage.trim().length < 5)}
          >
            <SendIcon size={14} />
            {feedbackSending
              ? "Sending..."
              : `Email to Board (${feedbackRecipient})`}
          </button>
        </div>

        {#if !emailEnabled}
          <p class="feedback-config-note">
            Direct email isn't configured in this environment yet — use Copy text or Download text below.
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
                Preview ready: compiled for {feedbackState.recipient ?? feedbackRecipient}. On the live members site, this sends directly via email.
              {:else}
                Feedback emailed to <strong>{feedbackState.recipient ?? feedbackRecipient}</strong>{feedbackState.sentCopy ? ` (copy sent to ${email})` : ""}. Saved items remain in this browser until you clear them.
              {/if}
            </span>
            {#if totalScratchpadItems > 0}
              <button
                type="button"
                class="drawer-btn danger-btn"
                onclick={clearAllScratchpadNotes}
              >
                <Trash2Icon size={12} />
                {confirmingClear ? "Confirm clear saved items" : "Clear saved items"}
              </button>
            {/if}
          </div>
        {/if}
      </form>

      {#if hasAnyFeedback}
        <div class="sheet-secondary-actions">
          <button
            type="button"
            class="drawer-btn"
            onclick={copyFeedbackText}
          >
            {#if copiedExport}
              <CheckIcon size={13} />
              Copied
            {:else}
              <CopyIcon size={13} />
              Copy text
            {/if}
          </button>
          <button
            type="button"
            class="drawer-btn"
            onclick={downloadFeedbackText}
          >
            <DownloadIcon size={13} />
            Download text
          </button>
          {#if totalScratchpadItems > 0}
            <button
              type="button"
              class="drawer-btn danger-btn"
              onclick={clearAllScratchpadNotes}
            >
              <Trash2Icon size={13} />
              {confirmingClear ? "Confirm clear" : "Clear saved items"}
            </button>
          {/if}
        </div>

        <details class="markdown-preview-details">
          <summary>Preview email text</summary>
          <pre class="notes-preview">{previewFeedbackText}</pre>
        </details>
      {/if}
    </div>
  </Sheet.Content>
</Sheet.Root>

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
    gap: 0.45rem 1rem;
    padding: 0.5rem 0;
    margin-bottom: 0.85rem;
    border-bottom: 1px solid var(--fcr-aspen-line, #e2ded3);
    font-size: 0.82rem;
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

  .utility-right {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.9rem;
  }

  .inline-details {
    position: relative;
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
    right: 0;
    left: auto;
    top: calc(100% + 0.4rem);
    z-index: 30;
    width: min(26rem, 85vw);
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
    top: calc(var(--site-header-offset, 0px) + 0.75rem);
    max-height: calc(100vh - var(--site-header-offset, 0px) - 1.5rem);
    overflow-y: auto;
    padding-right: 0.15rem;
  }

  .policy-nav-item:focus-visible {
    outline-offset: -2px;
  }

  .sidebar-search {
    margin-bottom: 0.7rem;
  }

  .search-input-wrap {
    position: relative;
    display: flex;
    align-items: center;
  }

  .search-input-wrap :global(.search-icon) {
    position: absolute;
    left: 0.55rem;
    color: var(--fcr-charcoal-soft, #525855);
    pointer-events: none;
  }

  .search-input {
    width: 100%;
    padding: 0.36rem 1.75rem 0.36rem 1.85rem;
    border: 1px solid var(--fcr-aspen-line, #d6d1c4);
    border-radius: 4px;
    background: #fff;
    color: var(--fcr-charcoal, #1e2421);
    font-size: 0.82rem;
    line-height: 1.4;
  }

  .search-input::-webkit-search-cancel-button {
    display: none;
  }

  .search-clear-btn {
    position: absolute;
    right: 0.35rem;
    border: 0;
    background: transparent;
    color: var(--fcr-charcoal-soft, #525855);
    padding: 0.15rem;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
  }

  .search-clear-btn:hover {
    color: var(--fcr-charcoal, #1e2421);
  }

  .review-progress {
    margin-top: 0.4rem;
    font-size: 0.75rem;
    color: var(--fcr-charcoal-soft, #525855);
  }

  .sidebar-empty {
    padding: 0.6rem 0.4rem;
    font-size: 0.8rem;
    color: var(--fcr-charcoal-soft, #525855);
  }

  .sidebar-empty p {
    margin: 0 0 0.5rem;
  }

  .policy-nav-group + .policy-nav-group {
    margin-top: 0.85rem;
  }

  .policy-group-label {
    margin: 0 0 0.3rem;
    padding: 0 0.5rem;
    font-family: var(--font-body, system-ui, sans-serif);
    font-size: 0.7rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--fcr-charcoal-soft, #525855);
  }

  .policy-nav-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.08rem;
  }

  .policy-nav-item {
    width: 100%;
    text-align: left;
    padding: 0.38rem 0.55rem;
    border: 0;
    border-left: 2px solid transparent;
    border-radius: 0 4px 4px 0;
    background: transparent;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 0.08rem;
  }

  .policy-nav-item:hover {
    background: var(--fcr-aspen, #f6f4ef);
  }

  .policy-nav-item.is-selected {
    border-left-color: var(--fcr-ponderosa, #1e4234);
    background: var(--fcr-aspen, #f6f4ef);
  }

  .policy-nav-title-row {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.35rem;
  }

  .policy-nav-title {
    font-size: 0.83rem;
    font-weight: 500;
    line-height: 1.28;
    color: var(--fcr-charcoal, #1e2421);
  }

  .reviewed-check {
    flex: 0 0 auto;
    color: #15803d;
    display: inline-flex;
    align-items: center;
    padding-top: 0.1rem;
  }

  .policy-nav-item.is-selected .policy-nav-title {
    font-weight: 600;
    color: var(--fcr-ponderosa, #1e4234);
  }

  .policy-nav-sub {
    font-size: 0.72rem;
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

  .sheet-body {
    flex: 1 1 auto;
    overflow-y: auto;
    padding: 1rem 1.25rem 1.5rem;
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }

  .sheet-summary-line {
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.45;
    color: var(--fcr-charcoal-soft, #525855);
  }

  .review-groups {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }

  .review-group {
    padding: 0.6rem 0.75rem;
    border: 1px solid var(--fcr-aspen-line, #e2ded3);
    border-radius: 5px;
    background: var(--fcr-aspen, #f6f4ef);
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
    margin: 0.45rem 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .review-group-item {
    display: flex;
    align-items: flex-start;
    gap: 0.4rem;
    padding: 0.45rem 0.55rem;
    border: 1px solid var(--fcr-aspen-line, #e2ded3);
    border-radius: 4px;
    background: #fff;
    font-size: 0.82rem;
    line-height: 1.45;
    color: var(--fcr-charcoal, #1e2421);
  }

  .review-group-item.is-editing {
    display: block;
  }

  .sheet-comment-editor-actions {
    display: flex;
    gap: 0.4rem;
    margin-top: 0.4rem;
  }

  .drawer-btn.is-primary-sm {
    background: var(--fcr-ponderosa, #1e4234);
    border-color: var(--fcr-ponderosa, #1e4234);
    color: #fff;
  }

  .review-item-jump {
    flex: 1 1 auto;
    min-width: 0;
    border: 0;
    padding: 0;
    background: transparent;
    text-align: left;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    color: inherit;
  }

  .review-item-jump:hover .review-item-text {
    text-decoration: underline;
  }

  .review-item-tag {
    font-size: 0.74rem;
    font-weight: 600;
    color: #92400e;
  }

  .review-item-tag.is-edit {
    color: var(--fcr-ponderosa, #1e4234);
  }

  .review-item-text {
    min-width: 0;
    overflow-wrap: break-word;
  }

  .review-item-actions {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 0.15rem;
  }

  .review-item-action {
    flex: 0 0 auto;
    border: 0;
    background: transparent;
    color: var(--fcr-charcoal-soft, #525855);
    padding: 0.2rem;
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

  .sheet-secondary-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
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

  .send-board-btn {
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

  .send-board-btn:hover:not(:disabled) {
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
    margin-top: 0;
  }

  .markdown-preview-details summary {
    cursor: pointer;
    font-size: 0.8rem;
    font-weight: 500;
    color: var(--fcr-charcoal-soft, #525855);
    margin-bottom: 0.4rem;
  }

  .search-matches-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem 0.6rem;
    margin-bottom: 0.75rem;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--fcr-aspen-line, #d6d1c4);
    border-radius: 5px;
    background: var(--fcr-aspen, #f6f4ef);
    font-size: 0.8rem;
  }

  .search-matches-label {
    font-weight: 600;
    color: var(--fcr-charcoal, #1e2421);
  }

  .search-matches-list {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .search-match-chip {
    border: 1px solid var(--fcr-aspen-line, #d6d1c4);
    border-radius: 4px;
    background: #fff;
    color: var(--fcr-creek-deep, #1c4c57);
    font-size: 0.76rem;
    font-weight: 500;
    padding: 0.18rem 0.48rem;
    cursor: pointer;
  }

  .search-match-chip:hover {
    border-color: var(--fcr-creek, #3a7d8c);
    color: var(--fcr-ponderosa, #1e4234);
  }

  .drawer-subheading {
    margin: 0.9rem 0 0.35rem;
    font-family: var(--font-body, system-ui, sans-serif);
    font-size: 0.76rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--fcr-charcoal-soft, #525855);
  }

  .policy-pager {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    gap: 0.75rem;
    margin-top: 1.25rem;
    padding: 0.85rem 0;
    border-top: 1px solid var(--fcr-aspen-line, #e2ded3);
  }

  .pager-slot {
    min-width: 0;
  }

  .pager-next {
    display: flex;
    justify-content: flex-end;
  }

  .pager-center {
    display: flex;
    justify-content: center;
  }

  .pager-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    max-width: 100%;
    padding: 0.45rem 0.75rem;
    border: 1px solid var(--fcr-aspen-line, #d6d1c4);
    border-radius: 5px;
    background: #fff;
    color: var(--fcr-charcoal, #1e2421);
    text-align: left;
    cursor: pointer;
  }

  .pager-btn.is-next {
    text-align: right;
  }

  .pager-btn:hover {
    border-color: var(--fcr-ponderosa, #1e4234);
  }

  .pager-btn-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .pager-dir {
    font-size: 0.72rem;
    color: var(--fcr-charcoal-soft, #525855);
  }

  .pager-title {
    font-size: 0.83rem;
    font-weight: 600;
    color: var(--fcr-ponderosa, #1e4234);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .reviewed-toggle-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.42rem 0.8rem;
    border: 1px solid var(--fcr-aspen-line, #d6d1c4);
    border-radius: 5px;
    background: #fff;
    color: var(--fcr-charcoal, #1e2421);
    font-size: 0.82rem;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
  }

  .reviewed-toggle-btn:hover {
    border-color: #15803d;
  }

  .reviewed-toggle-btn.is-reviewed {
    border-color: #15803d;
    background: #f0fdf4;
    color: #166534;
    font-weight: 600;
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
      flex-direction: column;
      gap: 0.5rem;
      min-width: 0;
    }

    .mobile-search-wrap {
      width: 100%;
    }

    .mobile-select-row {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      min-width: 0;
    }

    .details-popover {
      left: 0;
      right: auto;
    }

    .policy-pager {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    }

    .pager-center {
      grid-column: 1 / -1;
      order: -1;
    }

    .pager-btn {
      width: 100%;
    }

    .pager-btn.is-next {
      justify-content: flex-end;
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

  @media (max-width: 780px) {
    .send-board-btn {
      flex: 1 1 100%;
    }
  }

  /* Touch: comfortable targets, and 16px fields so iOS does not zoom on focus. */
  @media (pointer: coarse) {
    .notes-toggle-btn,
    .drawer-btn,
    .send-board-btn,
    .mobile-select,
    .copy-check-label,
    .header-action-link,
    .utility-link,
    .search-input,
    .reviewed-toggle-btn,
    .pager-btn {
      min-height: 2.75rem;
    }

    .review-item-action {
      min-width: 2.75rem;
      min-height: 2.75rem;
    }

    .search-input,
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
    .search-matches-bar,
    .policy-pager,
    .context-drawer {
      display: none !important;
    }

    .master-detail {
      display: block;
    }
  }
</style>
