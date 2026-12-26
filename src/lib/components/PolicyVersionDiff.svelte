<script lang="ts">
  import LinkedPolicyText from "$lib/components/LinkedPolicyText.svelte";
  import {
    getPolicyVersionText,
    getStructuredPolicy,
  } from "$lib/data/governanceVersionTexts.js";
  import type {
    ComparableVersionKey,
    PolicyVersionMeta,
    VersionSlotKey,
  } from "$lib/data/proposedGovernance.js";
  import {
    classifyTextParagraph,
    computeDocumentDiff,
    splitLeadingHeading,
    splitParagraphs,
  } from "$lib/governance-diff.js";
  import {
    flattenStructuredPolicy,
    type PolicyClauseNote,
  } from "$lib/governance-policy-schema.js";
  import {
    applyWorkingEdits,
    type ClauseComment,
    type PolicyWorkingEdit,
  } from "$lib/governance-scratchpad.js";
  import ArrowDownIcon from "@lucide/svelte/icons/arrow-down";
  import ArrowLeftRightIcon from "@lucide/svelte/icons/arrow-left-right";
  import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
  import BookOpenIcon from "@lucide/svelte/icons/book-open";
  import CheckIcon from "@lucide/svelte/icons/check";
  import CopyIcon from "@lucide/svelte/icons/copy";
  import ExternalLinkIcon from "@lucide/svelte/icons/external-link";
  import MailIcon from "@lucide/svelte/icons/mail";
  import MessageSquarePlusIcon from "@lucide/svelte/icons/message-square-plus";
  import PencilIcon from "@lucide/svelte/icons/pencil";
  import PrinterIcon from "@lucide/svelte/icons/printer";
  import RotateCcwIcon from "@lucide/svelte/icons/rotate-ccw";
  import Trash2Icon from "@lucide/svelte/icons/trash-2";
  import { tick } from "svelte";

  export type ReviewMode = "read" | "compare";
  export type CompareLayout = "inline" | "side-by-side";

  interface ComparableVersionMeta {
    key: ComparableVersionKey;
    label: string;
    shortLabel: string;
    date: string | null;
  }

  interface Props {
    policyId: string;
    title: string;
    versions: PolicyVersionMeta[];
    mode: ReviewMode;
    compareLayout: CompareLayout;
    readVersion: ComparableVersionKey;
    fromKey: ComparableVersionKey;
    toKey: ComparableVersionKey;
    hideUnchanged: boolean;
    copiedLink: boolean;
    workingEdit: PolicyWorkingEdit | null;
    comments: ClauseComment[];
    totalFeedbackCount?: number;
    jumpTarget?: {
      policyId: string;
      paragraphIndex: number | null;
      nonce: number;
    } | null;
    onChangeMode: (mode: ReviewMode) => void;
    onChangeCompareLayout: (layout: CompareLayout) => void;
    onChangeReadVersion: (version: ComparableVersionKey) => void;
    onChangePair: (from: ComparableVersionKey, to: ComparableVersionKey) => void;
    onToggleHideUnchanged: (next: boolean) => void;
    onCopyLink: () => void;
    onPrintPolicy: () => void;
    onOpenFeedback?: () => void;
    onSaveParagraphEdit: (
      baseVersion: VersionSlotKey,
      paragraphIndex: number,
      newText: string,
    ) => void;
    onRevertParagraphEdit: (paragraphIndex: number) => void;
    onAddComment: (
      versionKey: VersionSlotKey,
      paragraphIndex: number | null,
      clauseLabel: string,
      text: string,
    ) => void;
    onUpdateComment: (commentId: string, text: string) => void;
    onDeleteComment: (commentId: string) => void;
  }

  const {
    policyId,
    title,
    versions,
    mode,
    compareLayout,
    readVersion,
    fromKey,
    toKey,
    hideUnchanged,
    copiedLink,
    workingEdit,
    comments,
    totalFeedbackCount = 0,
    jumpTarget = null,
    onChangeMode,
    onChangeCompareLayout,
    onChangeReadVersion,
    onChangePair,
    onToggleHideUnchanged,
    onCopyLink,
    onPrintPolicy,
    onOpenFeedback,
    onSaveParagraphEdit,
    onRevertParagraphEdit,
    onAddComment,
    onUpdateComment,
    onDeleteComment,
  }: Props = $props();

  interface EditTarget {
    versionKey: VersionSlotKey;
    index: number;
  }

  let activeChangeIndex = $state(0);
  let diffContainerEl: HTMLDivElement | undefined = $state();
  let showVersionSwitcher = $state(false);
  let showCustomPair = $state(false);
  let showReferenceNotes = $state(true);

  let activeEditTarget = $state<EditTarget | null>(null);
  let editingDraftText = $state("");
  let activeCommentTarget = $state<EditTarget | null>(null);
  let commentDraftText = $state("");
  let editingCommentId = $state<string | null>(null);
  let editingCommentText = $state("");
  let generalCommentText = $state("");
  let highlightedParaIndex = $state<number | null>(null);
  let highlightedGeneral = $state(false);
  let highlightTimer: ReturnType<typeof setTimeout> | null = null;

  $effect(() => {
    void policyId;
    activeEditTarget = null;
    editingDraftText = "";
    activeCommentTarget = null;
    commentDraftText = "";
    editingCommentId = null;
    editingCommentText = "";
    generalCommentText = "";
    activeChangeIndex = 0;
  });

  $effect(() => {
    const target = jumpTarget;
    if (!target || target.policyId !== policyId) return;
    let cancelled = false;
    void (async () => {
      await tick();
      if (cancelled) return;
      const el =
        target.paragraphIndex !== null
          ? diffContainerEl?.querySelector(
              `[data-para-index="${target.paragraphIndex}"]`,
            )
          : diffContainerEl?.querySelector(".general-notes");
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      if (highlightTimer) clearTimeout(highlightTimer);
      if (target.paragraphIndex !== null) {
        highlightedParaIndex = target.paragraphIndex;
        highlightedGeneral = false;
      } else {
        highlightedParaIndex = null;
        highlightedGeneral = true;
      }
      highlightTimer = setTimeout(() => {
        highlightedParaIndex = null;
        highlightedGeneral = false;
      }, 2200);
    })();
    return () => {
      cancelled = true;
    };
  });

  const hasWorkingDraft = $derived(
    Boolean(workingEdit && Object.keys(workingEdit.paragraphs).length > 0),
  );

  const workingEditCount = $derived(
    workingEdit ? Object.keys(workingEdit.paragraphs).length : 0,
  );

  const comparableVersions = $derived.by((): ComparableVersionMeta[] => {
    const base: ComparableVersionMeta[] = versions.map((version) => ({
      key: version.key,
      label: version.label,
      shortLabel: version.shortLabel,
      date: version.date,
    }));
    if (hasWorkingDraft && workingEdit) {
      base.push({
        key: "working",
        label: `My Draft (Edited from ${workingEdit.baseVersion})`,
        shortLabel: "My Draft",
        date: "Browser",
      });
    }
    return base;
  });

  const canCompare = $derived(comparableVersions.length > 1);
  const effectiveMode = $derived<ReviewMode>(canCompare ? mode : "read");

  $effect(() => {
    if (!canCompare && mode === "compare") {
      onChangeMode("read");
    }
  });

  function resolveVersionText(key: ComparableVersionKey): string {
    if (key === "working") {
      const baseVersion = workingEdit?.baseVersion ?? "final";
      const baseText =
        getPolicyVersionText(policyId, baseVersion) ??
        getPolicyVersionText(policyId, "final") ??
        "";
      return workingEdit
        ? applyWorkingEdits(baseText, workingEdit.paragraphs)
        : baseText;
    }
    return getPolicyVersionText(policyId, key) ?? "";
  }

  function resolveMeta(
    key: ComparableVersionKey,
    fallback: PolicyVersionMeta,
  ): ComparableVersionMeta {
    return (
      comparableVersions.find((version) => version.key === key) ?? {
        key: fallback.key,
        label: fallback.label,
        shortLabel: fallback.shortLabel,
        date: fallback.date,
      }
    );
  }

  const fallbackFirst = $derived(versions[0]);
  const fallbackLast = $derived(versions[versions.length - 1] ?? versions[0]);

  const effectiveReadKey = $derived.by((): ComparableVersionKey => {
    if (readVersion === "working") {
      return hasWorkingDraft ? "working" : (fallbackLast?.key ?? "final");
    }
    if (versions.some((v) => v.key === readVersion)) {
      return readVersion;
    }
    return fallbackLast?.key ?? "final";
  });

  const effectiveFromKey = $derived.by((): ComparableVersionKey => {
    if (fromKey === "working" && hasWorkingDraft) return "working";
    if (versions.some((v) => v.key === fromKey)) return fromKey;
    return fallbackFirst?.key ?? "proposed";
  });

  const effectiveToKey = $derived.by((): ComparableVersionKey => {
    if (toKey === "working" && hasWorkingDraft) return "working";
    if (versions.some((v) => v.key === toKey)) return toKey;
    return fallbackLast?.key ?? "final";
  });

  const readMeta = $derived(resolveMeta(effectiveReadKey, fallbackLast));
  const fromMeta = $derived(resolveMeta(effectiveFromKey, fallbackFirst));
  const toMeta = $derived(resolveMeta(effectiveToKey, fallbackLast));

  const originalMeta = $derived(
    versions.find((version) => version.key === "original") ?? null,
  );
  const proposedMeta = $derived(
    versions.find((version) => version.key === "proposed") ?? null,
  );
  const presetTargetKey = $derived<ComparableVersionKey>(
    hasWorkingDraft && (workingEdit?.baseVersion ?? "final") === "final"
      ? "working"
      : "final",
  );
  const isCurrentPresetActive = $derived(
    Boolean(
      originalMeta &&
        effectiveFromKey === "original" &&
        effectiveToKey === presetTargetKey,
    ),
  );
  const isProposedPresetActive = $derived(
    Boolean(
      proposedMeta &&
        effectiveFromKey === "proposed" &&
        effectiveToKey === presetTargetKey,
    ),
  );
  const isCustomPairVisible = $derived(
    showCustomPair || (!isCurrentPresetActive && !isProposedPresetActive),
  );

  const isVersionPickerVisible = $derived(
    showVersionSwitcher || effectiveReadKey !== "final",
  );

  function resolveBaseVersionSlot(key: ComparableVersionKey): VersionSlotKey {
    return key === "working" ? (workingEdit?.baseVersion ?? "final") : key;
  }

  const readBaseVersion = $derived(resolveBaseVersionSlot(effectiveReadKey));
  const fromBaseVersion = $derived(resolveBaseVersionSlot(effectiveFromKey));
  const toBaseVersion = $derived(resolveBaseVersionSlot(effectiveToKey));

  const readText = $derived(resolveVersionText(effectiveReadKey));
  const readParagraphs = $derived(splitParagraphs(readText));
  const structuredDoc = $derived(getStructuredPolicy(policyId));
  const allStructuredBlocks = $derived(
    structuredDoc ? flattenStructuredPolicy(structuredDoc) : null,
  );
  const isStructuredActive = $derived(
    Boolean(
      structuredDoc &&
        (effectiveReadKey === "final" ||
          (effectiveReadKey === "working" &&
            (workingEdit?.baseVersion ?? "final") === "final")),
    ),
  );
  const structuredBlocks = $derived(
    isStructuredActive ? allStructuredBlocks : null,
  );

  interface ReadRenderRow {
    index: number;
    clauseId: string | undefined;
    depth: number;
    kind:
      | "title"
      | "meta"
      | "intro"
      | "clause"
      | "bullet"
      | "footer"
      | "signature"
      | "legacy";
    marker: string | null;
    heading: string | null;
    body: string;
    bulletItems: string[] | null;
    plainText: string;
    notes: PolicyClauseNote[];
  }

  const readRenderRows = $derived.by((): ReadRenderRow[] => {
    if (structuredBlocks) {
      return structuredBlocks.map((block) => {
        const override = workingEdit?.paragraphs[block.index];
        if (override !== undefined) {
          const split = splitLeadingHeading(override);
          return {
            index: block.index,
            clauseId: block.clauseId,
            depth: block.depth,
            kind: block.kind,
            marker: null,
            heading: split.heading,
            body: split.body,
            bulletItems: null,
            plainText: override,
            notes: block.notes,
          };
        }
        return {
          index: block.index,
          clauseId: block.clauseId,
          depth: block.depth,
          kind: block.kind,
          marker: block.marker,
          heading: block.heading,
          body: block.body,
          bulletItems: null,
          plainText: block.plainText,
          notes: block.notes,
        };
      });
    }

    return readParagraphs.map((para, idx) => {
      const classified = classifyTextParagraph(para);
      const split = classified.bulletItems
        ? { heading: null, body: "" }
        : splitLeadingHeading(para);
      return {
        index: idx,
        clauseId: undefined,
        depth: classified.depth,
        kind: "legacy",
        marker: null,
        heading: split.heading,
        body: split.body,
        bulletItems: classified.bulletItems,
        plainText: para,
        notes: [],
      };
    });
  });

  const fromText = $derived(resolveVersionText(effectiveFromKey));
  const toText = $derived(resolveVersionText(effectiveToKey));
  const toParagraphs = $derived(splitParagraphs(toText));

  const diff = $derived(computeDocumentDiff(fromText, toText));

  const renderedBlocks = $derived.by(() => {
    let changeCounter = 0;
    return diff.blocks
      .filter((block) => !hideUnchanged || block.type !== "equal")
      .map((block, index) => {
        const isChange = block.type !== "equal";
        const changeIndex = isChange ? changeCounter++ : -1;
        return { block, index, changeIndex };
      });
  });

  function getDiffBlockNotes(
    block: (typeof diff.blocks)[number],
  ): PolicyClauseNote[] {
    if (!allStructuredBlocks) return [];
    const collected: PolicyClauseNote[] = [];
    const seen = new Set<string>();
    const addFromIndex = (idx: number, count: number) => {
      for (let offset = 0; offset < count; offset++) {
        for (const note of allStructuredBlocks[idx + offset]?.notes ?? []) {
          const key = `${note.title ?? ""}|${note.body}`;
          if (!seen.has(key)) {
            seen.add(key);
            collected.push(note);
          }
        }
      }
    };

    if (toBaseVersion === "final" && block.type !== "remove") {
      addFromIndex(
        block.rightIndex,
        block.type === "modify" ? block.rightCount : 1,
      );
    } else if (fromBaseVersion === "final" && block.type !== "add") {
      addFromIndex(
        block.leftIndex,
        block.type === "modify" ? block.leftCount : 1,
      );
    }

    return collected;
  }

  const referenceNoteCount = $derived(
    effectiveMode === "read"
      ? readRenderRows.reduce((total, row) => total + row.notes.length, 0)
      : renderedBlocks.reduce(
          (total, entry) => total + getDiffBlockNotes(entry.block).length,
          0,
        ),
  );
  const showReferenceRail = $derived(
    effectiveMode === "read" && showReferenceNotes && referenceNoteCount > 0,
  );

  const commentsByParagraph = $derived.by(() => {
    const map = new Map<string, ClauseComment[]>();
    for (const comment of comments) {
      if (comment.paragraphIndex === null) continue;
      const key = `${comment.versionKey}:${comment.paragraphIndex}`;
      const list = map.get(key) ?? [];
      list.push(comment);
      map.set(key, list);
    }
    return map;
  });

  function getParagraphComments(
    versionKey: VersionSlotKey,
    paragraphIndex: number,
  ): ClauseComment[] {
    return commentsByParagraph.get(`${versionKey}:${paragraphIndex}`) ?? [];
  }

  function getDiffBlockComments(block: (typeof diff.blocks)[number]): ClauseComment[] {
    if (block.type === "remove") {
      return getParagraphComments(fromBaseVersion, block.leftIndex);
    }
    const rightComments = getParagraphComments(toBaseVersion, block.rightIndex);
    if (block.type !== "modify" || fromBaseVersion === toBaseVersion) {
      return rightComments;
    }
    const seen = new Set(rightComments.map((c) => c.id));
    const combined = [...rightComments];
    for (let offset = 0; offset < block.leftCount; offset++) {
      for (const comment of getParagraphComments(
        fromBaseVersion,
        block.leftIndex + offset,
      )) {
        if (!seen.has(comment.id)) {
          seen.add(comment.id);
          combined.push(comment);
        }
      }
    }
    return combined;
  }

  const generalComments = $derived(
    comments.filter((comment) => comment.paragraphIndex === null),
  );

  function canEditBaseVersion(baseVersion: VersionSlotKey): boolean {
    return !hasWorkingDraft || workingEdit?.baseVersion === baseVersion;
  }

  function isEditingTarget(versionKey: VersionSlotKey, index: number): boolean {
    return (
      activeEditTarget !== null &&
      activeEditTarget.versionKey === versionKey &&
      activeEditTarget.index === index
    );
  }

  function isCommentingTarget(versionKey: VersionSlotKey, index: number): boolean {
    return (
      activeCommentTarget !== null &&
      activeCommentTarget.versionKey === versionKey &&
      activeCommentTarget.index === index
    );
  }

  function jumpToChange(targetIndex: number) {
    if (diff.changedBlocks === 0) return;
    const wrapped =
      ((targetIndex % diff.changedBlocks) + diff.changedBlocks) %
      diff.changedBlocks;
    activeChangeIndex = wrapped;
    const el = diffContainerEl?.querySelector(
      `[data-change-index="${wrapped}"]`,
    );
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function deriveClauseLabel(paragraphText: string, index: number): string {
    const { heading } = splitLeadingHeading(paragraphText);
    if (heading) {
      return heading.replace(/[.:]$/, "");
    }
    return `Paragraph ${index + 1}`;
  }

  function openParagraphEdit(
    versionKey: VersionSlotKey,
    index: number,
    currentText: string,
  ) {
    activeCommentTarget = null;
    commentDraftText = "";
    activeEditTarget = { versionKey, index };
    editingDraftText = currentText;
  }

  function submitParagraphEdit(versionKey: VersionSlotKey, index: number) {
    const trimmed = editingDraftText.trim();
    if (!trimmed) return;
    onSaveParagraphEdit(versionKey, index, trimmed);
    activeEditTarget = null;
    editingDraftText = "";
  }

  function openParagraphComment(versionKey: VersionSlotKey, index: number) {
    activeEditTarget = null;
    editingDraftText = "";
    activeCommentTarget = { versionKey, index };
    commentDraftText = "";
  }

  function submitParagraphComment(
    versionKey: VersionSlotKey,
    index: number,
    paragraphText: string,
  ) {
    const trimmed = commentDraftText.trim();
    if (!trimmed) return;
    onAddComment(
      versionKey,
      index,
      deriveClauseLabel(paragraphText, index),
      trimmed,
    );
    activeCommentTarget = null;
    commentDraftText = "";
  }

  function submitGeneralComment(event: SubmitEvent) {
    event.preventDefault();
    const trimmed = generalCommentText.trim();
    if (!trimmed) return;
    const targetVersion =
      effectiveMode === "compare" ? toBaseVersion : readBaseVersion;
    onAddComment(targetVersion, null, "General comment", trimmed);
    generalCommentText = "";
  }

  function startEditComment(comment: ClauseComment) {
    editingCommentId = comment.id;
    editingCommentText = comment.text;
  }

  function saveEditComment(commentId: string) {
    const trimmed = editingCommentText.trim();
    if (!trimmed) return;
    onUpdateComment(commentId, trimmed);
    editingCommentId = null;
    editingCommentText = "";
  }

  function applyComparePreset(fromPreset: VersionSlotKey) {
    activeChangeIndex = 0;
    showCustomPair = false;
    onChangePair(fromPreset, presetTargetKey);
  }

  function handleTextareaKeydown(
    event: KeyboardEvent,
    onSubmit: () => void,
    onCancel: () => void,
  ) {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      onSubmit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    }
  }

  function handleReadVersionSelect(event: Event) {
    const target = event.currentTarget as HTMLSelectElement;
    onChangeReadVersion(target.value as ComparableVersionKey);
  }

  function handleFromSelect(event: Event) {
    const target = event.currentTarget as HTMLSelectElement;
    activeChangeIndex = 0;
    onChangePair(target.value as ComparableVersionKey, effectiveToKey);
  }

  function handleToSelect(event: Event) {
    const target = event.currentTarget as HTMLSelectElement;
    activeChangeIndex = 0;
    onChangePair(effectiveFromKey, target.value as ComparableVersionKey);
  }

  function handleSwapVersions() {
    activeChangeIndex = 0;
    onChangePair(effectiveToKey, effectiveFromKey);
  }
</script>

<div class="doc-viewer">
  <div class="toolbar">
    <div class="toolbar-primary">
      {#if canCompare}
        <div class="mode-toggle" role="group" aria-label="View mode">
          <button
            type="button"
            class="mode-btn"
            class:is-active={effectiveMode === "read"}
            aria-pressed={effectiveMode === "read"}
            onclick={() => onChangeMode("read")}
          >
            Read
          </button>
          <button
            type="button"
            class="mode-btn"
            class:is-active={effectiveMode === "compare"}
            aria-pressed={effectiveMode === "compare"}
            onclick={() => onChangeMode("compare")}
          >
            Compare
          </button>
        </div>
      {/if}

      {#if effectiveMode === "read"}
        <div class="version-picker">
          {#if canCompare && isVersionPickerVisible}
            <select
              class="version-select"
              aria-label="Version to read"
              value={effectiveReadKey}
              onchange={handleReadVersionSelect}
            >
              {#each comparableVersions as version (version.key)}
                <option value={version.key}>{version.label}</option>
              {/each}
            </select>
            {#if effectiveReadKey !== "final"}
              <button
                type="button"
                class="quiet-btn"
                onclick={() => {
                  showVersionSwitcher = false;
                  onChangeReadVersion("final");
                }}
              >
                Reset
              </button>
            {:else}
              <button
                type="button"
                class="quiet-btn"
                onclick={() => {
                  showVersionSwitcher = false;
                }}
              >
                Done
              </button>
            {/if}
          {:else}
            <span class="reading-status">
              <strong>{readMeta.label}</strong>
            </span>
            {#if canCompare}
              <button
                type="button"
                class="quiet-btn"
                onclick={() => {
                  showVersionSwitcher = true;
                }}
              >
                Switch version
              </button>
            {/if}
          {/if}
          {#if hasWorkingDraft}
            <span class="draft-note">
              {workingEditCount} {workingEditCount === 1 ? "edit" : "edits"}
            </span>
          {/if}
        </div>
      {:else}
        <div class="compare-controls">
          <div class="preset-group" role="group" aria-label="Comparison presets">
            {#if originalMeta}
              <button
                type="button"
                class="quiet-btn"
                class:is-active={isCurrentPresetActive}
                aria-pressed={isCurrentPresetActive}
                onclick={() => applyComparePreset("original")}
              >
                vs. Current
              </button>
            {/if}
            {#if proposedMeta}
              <button
                type="button"
                class="quiet-btn"
                class:is-active={isProposedPresetActive}
                aria-pressed={isProposedPresetActive}
                onclick={() => applyComparePreset("proposed")}
              >
                vs. {proposedMeta.shortLabel}
              </button>
            {/if}
            <button
              type="button"
              class="quiet-btn"
              class:is-active={isCustomPairVisible}
              aria-pressed={isCustomPairVisible}
              onclick={() => {
                showCustomPair = !isCustomPairVisible;
              }}
            >
              Custom
            </button>
          </div>

          {#if isCustomPairVisible}
            <div class="custom-pair">
              <select
                class="version-select"
                aria-label="Base version"
                value={effectiveFromKey}
                onchange={handleFromSelect}
              >
                {#each comparableVersions as version (version.key)}
                  <option value={version.key}>{version.shortLabel}</option>
                {/each}
              </select>

              <button
                type="button"
                class="icon-btn"
                onclick={handleSwapVersions}
                aria-label="Swap comparison versions"
                title="Swap base and compare versions"
              >
                <ArrowLeftRightIcon size={14} />
              </button>

              <select
                class="version-select"
                aria-label="Compare version"
                value={effectiveToKey}
                onchange={handleToSelect}
              >
                {#each comparableVersions as version (version.key)}
                  <option value={version.key}>{version.shortLabel}</option>
                {/each}
              </select>
            </div>
          {/if}

          <label class="toggle-check">
            <input
              type="checkbox"
              checked={compareLayout === "side-by-side"}
              onchange={(e) =>
                onChangeCompareLayout(
                  (e.currentTarget as HTMLInputElement).checked
                    ? "side-by-side"
                    : "inline",
                )}
            />
            <span>Side-by-side</span>
          </label>

          <label class="toggle-check">
            <input
              type="checkbox"
              checked={hideUnchanged}
              onchange={(e) =>
                onToggleHideUnchanged(
                  (e.currentTarget as HTMLInputElement).checked,
                )}
            />
            <span>Only changes</span>
          </label>
        </div>
      {/if}
    </div>

    <div class="toolbar-actions">
      {#if effectiveMode === "compare" && !diff.identical && diff.changedBlocks > 0}
        <div class="diff-nav">
          <span class="diff-counts" aria-label="Word changes">
            +{diff.addedWords} / -{diff.removedWords}
          </span>
          <button
            type="button"
            class="quiet-btn"
            onclick={() => jumpToChange(activeChangeIndex - 1)}
            aria-label="Previous change"
          >
            <ArrowUpIcon size={13} />
            Prev
          </button>
          <span class="jump-index">
            {activeChangeIndex + 1}/{diff.changedBlocks}
          </span>
          <button
            type="button"
            class="quiet-btn"
            onclick={() => jumpToChange(activeChangeIndex + 1)}
            aria-label="Next change"
          >
            Next
            <ArrowDownIcon size={13} />
          </button>
        </div>
      {/if}

      {#if referenceNoteCount > 0}
        <button
          type="button"
          class="quiet-btn"
          class:is-active={showReferenceNotes}
          aria-pressed={showReferenceNotes}
          onclick={() => {
            showReferenceNotes = !showReferenceNotes;
          }}
          title="Show or hide statutory and governing-document citations alongside clauses"
        >
          <BookOpenIcon size={13} />
          Citations ({referenceNoteCount})
        </button>
      {/if}

      <button type="button" class="quiet-btn" onclick={onCopyLink}>
        {#if copiedLink}
          <CheckIcon size={13} />
          Copied
        {:else}
          <CopyIcon size={13} />
          Copy link
        {/if}
      </button>

      <button type="button" class="quiet-btn" onclick={onPrintPolicy}>
        <PrinterIcon size={13} />
        Print
      </button>

      {#if totalFeedbackCount > 0 && onOpenFeedback}
        <button
          type="button"
          class="primary-btn"
          onclick={onOpenFeedback}
        >
          <MailIcon size={13} />
          Review &amp; send ({totalFeedbackCount})
        </button>
      {/if}
    </div>
  </div>

  <div
    class="doc-surface"
    class:has-reference-rail={showReferenceRail}
    bind:this={diffContainerEl}
  >
    <div class="print-header">
      <div class="print-title">{title}</div>
      <div class="print-subtitle">
        {#if effectiveMode === "read"}
          Reading: {readMeta.label}
        {:else}
          Comparing: {fromMeta.label} to {toMeta.label}
        {/if}
      </div>
    </div>

    {#snippet inlineEditBox(versionKey: VersionSlotKey, idx: number, hasOverride: boolean)}
      <div class="inline-editor">
        <div class="editor-head">
          <span>Editing paragraph {idx + 1} (saved in this browser · Cmd/Ctrl+Enter to save)</span>
        </div>
        <textarea
          class="inline-textarea"
          rows={Math.max(4, Math.min(12, Math.ceil(editingDraftText.length / 80)))}
          bind:value={editingDraftText}
          aria-label={`Edit paragraph ${idx + 1}`}
          onkeydown={(e) =>
            handleTextareaKeydown(
              e,
              () => submitParagraphEdit(versionKey, idx),
              () => {
                activeEditTarget = null;
                editingDraftText = "";
              },
            )}
        ></textarea>
        <div class="editor-actions">
          <button
            type="button"
            class="primary-btn"
            onclick={() => submitParagraphEdit(versionKey, idx)}
          >
            Save edit
          </button>
          <button
            type="button"
            class="quiet-btn"
            onclick={() => {
              activeEditTarget = null;
              editingDraftText = "";
            }}
          >
            Cancel
          </button>
          {#if hasOverride}
            <button
              type="button"
              class="quiet-btn danger-text"
              onclick={() => {
                onRevertParagraphEdit(idx);
                activeEditTarget = null;
              }}
            >
              <RotateCcwIcon size={13} />
              Revert paragraph
            </button>
          {/if}
        </div>
      </div>
    {/snippet}

    {#snippet inlineCommentBox(versionKey: VersionSlotKey, idx: number, clauseText: string)}
      <div class="inline-comment-box">
        <textarea
          class="inline-textarea"
          rows="2"
          placeholder="Add a comment or question on this paragraph... (Cmd/Ctrl+Enter to save)"
          bind:value={commentDraftText}
          aria-label={`Comment on paragraph ${idx + 1}`}
          onkeydown={(e) =>
            handleTextareaKeydown(
              e,
              () => submitParagraphComment(versionKey, idx, clauseText),
              () => {
                activeCommentTarget = null;
                commentDraftText = "";
              },
            )}
        ></textarea>
        <div class="editor-actions">
          <button
            type="button"
            class="primary-btn"
            onclick={() => submitParagraphComment(versionKey, idx, clauseText)}
          >
            Save comment
          </button>
          <button
            type="button"
            class="quiet-btn"
            onclick={() => {
              activeCommentTarget = null;
              commentDraftText = "";
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    {/snippet}

    {#snippet commentListBlock(list: ClauseComment[])}
      {#if list.length > 0}
        <ul class="comment-list">
          {#each list as comment (comment.id)}
            <li class="comment-item" class:is-editing={editingCommentId === comment.id}>
              {#if editingCommentId === comment.id}
                <div class="comment-edit-box">
                  <textarea
                    class="inline-textarea"
                    rows="2"
                    bind:value={editingCommentText}
                    aria-label="Edit comment"
                    onkeydown={(e) =>
                      handleTextareaKeydown(
                        e,
                        () => saveEditComment(comment.id),
                        () => {
                          editingCommentId = null;
                          editingCommentText = "";
                        },
                      )}
                  ></textarea>
                  <div class="editor-actions">
                    <button
                      type="button"
                      class="primary-btn"
                      onclick={() => saveEditComment(comment.id)}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      class="quiet-btn"
                      onclick={() => {
                        editingCommentId = null;
                        editingCommentText = "";
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              {:else}
                <span class="comment-meta">
                  {comment.paragraphIndex !== null
                    ? `Paragraph ${comment.paragraphIndex + 1} · `
                    : ""}{comment.clauseLabel}
                </span>
                <span class="comment-body">{comment.text}</span>
                <div class="comment-item-actions">
                  <button
                    type="button"
                    class="icon-delete-btn"
                    onclick={() => startEditComment(comment)}
                    aria-label="Edit comment"
                    title="Edit comment"
                  >
                    <PencilIcon size={12} />
                  </button>
                  <button
                    type="button"
                    class="icon-delete-btn"
                    onclick={() => onDeleteComment(comment.id)}
                    aria-label="Delete comment"
                    title="Delete comment"
                  >
                    <Trash2Icon size={12} />
                  </button>
                </div>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    {/snippet}

    {#snippet compareBlockControls(block: (typeof diff.blocks)[number])}
      {@const noteVersion =
        block.type === "remove" ? fromBaseVersion : toBaseVersion}
      {@const noteIndex =
        block.type === "remove" ? block.leftIndex : block.rightIndex}
      {@const noteText = block.type === "modify" ? block.rightText : block.text}
      {@const editIndex =
        block.type === "remove" ||
        (block.type === "modify" && block.rightCount !== 1)
          ? null
          : block.rightIndex}
      {@const baseAllowed = canEditBaseVersion(toBaseVersion)}
      {@const hasOverride =
        editIndex !== null &&
        baseAllowed &&
        workingEdit?.paragraphs[editIndex] !== undefined}
      <div class="compare-block-actions">
        {#if hasOverride}
          <span class="edited-badge">Edited</span>
        {/if}
        {#if editIndex !== null}
          <button
            type="button"
            class="micro-btn"
            disabled={!baseAllowed}
            onclick={() =>
              openParagraphEdit(
                toBaseVersion,
                editIndex,
                toParagraphs[editIndex] ?? noteText,
              )}
            title={baseAllowed
              ? `Edit ${toMeta.shortLabel} paragraph in your browser draft`
              : `Revert edits on ${workingEdit?.baseVersion} before editing ${toMeta.shortLabel}`}
          >
            <PencilIcon size={12} />
            Edit
          </button>
        {/if}
        <button
          type="button"
          class="micro-btn"
          onclick={() => openParagraphComment(noteVersion, noteIndex)}
          title={block.type === "remove"
            ? `Add comment on removed ${fromMeta.shortLabel} paragraph`
            : `Add comment on ${toMeta.shortLabel} paragraph`}
        >
          <MessageSquarePlusIcon size={12} />
          Comment
        </button>
        {#if hasOverride && editIndex !== null}
          <button
            type="button"
            class="micro-btn danger-text"
            onclick={() => onRevertParagraphEdit(editIndex)}
            title="Revert paragraph to original version"
          >
            Revert
          </button>
        {/if}
      </div>
    {/snippet}

    {#snippet generalNotesSection()}
      <div class="general-notes" class:is-jump-highlight={highlightedGeneral}>
        {#if generalComments.length > 0}
          <ul class="comment-list">
            {#each generalComments as comment (comment.id)}
              <li class="comment-item" class:is-editing={editingCommentId === comment.id}>
                {#if editingCommentId === comment.id}
                  <div class="comment-edit-box">
                    <textarea
                      class="inline-textarea"
                      rows="2"
                      bind:value={editingCommentText}
                      aria-label="Edit general comment"
                      onkeydown={(e) =>
                        handleTextareaKeydown(
                          e,
                          () => saveEditComment(comment.id),
                          () => {
                            editingCommentId = null;
                            editingCommentText = "";
                          },
                        )}
                    ></textarea>
                    <div class="editor-actions">
                      <button
                        type="button"
                        class="primary-btn"
                        onclick={() => saveEditComment(comment.id)}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        class="quiet-btn"
                        onclick={() => {
                          editingCommentId = null;
                          editingCommentText = "";
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                {:else}
                  <span class="comment-meta">General comment</span>
                  <span class="comment-body">{comment.text}</span>
                  <div class="comment-item-actions">
                    <button
                      type="button"
                      class="icon-delete-btn"
                      onclick={() => startEditComment(comment)}
                      aria-label="Edit general comment"
                      title="Edit comment"
                    >
                      <PencilIcon size={12} />
                    </button>
                    <button
                      type="button"
                      class="icon-delete-btn"
                      onclick={() => onDeleteComment(comment.id)}
                      aria-label="Delete general comment"
                      title="Delete comment"
                    >
                      <Trash2Icon size={12} />
                    </button>
                  </div>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}

        <form class="general-note-form" onsubmit={submitGeneralComment}>
          <input
            type="text"
            class="general-note-input"
            placeholder="Add a general comment on this policy..."
            bind:value={generalCommentText}
            aria-label="General comment on this policy"
          />
          <button
            type="submit"
            class="quiet-btn"
            disabled={!generalCommentText.trim()}
          >
            Add comment
          </button>
        </form>
      </div>
    {/snippet}

    {#snippet referenceNoteItems(notes: PolicyClauseNote[], showTitle = true)}
      {#each notes as note, ni (ni)}
        <div class="clause-ref-item">
          {#if showTitle && note.title}
            <div class="ref-title">{note.title}</div>
          {/if}
          <p class="ref-body">
            <LinkedPolicyText text={note.body} highlightTodos={false} />
          </p>
          {#if note.excerpt}
            <blockquote class="ref-excerpt">{note.excerpt}</blockquote>
          {/if}
          {#if (note.citations && note.citations.length > 0) || (note.links && note.links.length > 0)}
            <div class="ref-sources">
              {#each note.citations ?? [] as citation, ci (ci)}
                {#if ci > 0}<span aria-hidden="true"> · </span>{/if}
                <span class="ref-citation">
                  <LinkedPolicyText text={citation} highlightTodos={false} />
                </span>
              {/each}
              {#each note.links ?? [] as link, li (link.href + li)}
                {#if (note.citations?.length ?? 0) > 0 || li > 0}<span aria-hidden="true"> · </span>{/if}
                <a
                  class="ref-link"
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {link.label}
                  <ExternalLinkIcon size={11} />
                </a>
              {/each}
            </div>
          {/if}
        </div>
      {/each}
    {/snippet}

    {#snippet inlineReferenceDisclosure(notes: PolicyClauseNote[])}
      <details class="clause-ref-disclosure">
        <summary class="ref-disclosure-summary">
          <span class="ref-disclosure-kicker">Citation:</span>
          <span class="ref-disclosure-titles">
            {notes.map((n) => n.title ?? "Statutory & governing-document citation").join(" · ")}
          </span>
        </summary>
        <div class="ref-disclosure-body">
          {@render referenceNoteItems(notes, notes.length > 1)}
        </div>
      </details>
    {/snippet}

    {#if effectiveMode === "read"}
      <div class="prose-column" class:has-reference-rail={showReferenceRail}>
        {#if showReferenceRail}
          <div class="ref-rail-header">
            <div class="ref-rail-paper-cap" aria-hidden="true"></div>
            <div class="ref-rail-title-cell">
              Citations · not part of policy
            </div>
          </div>
        {/if}
        {#if readRenderRows.length === 0}
          <p class="empty-note">No document text available for this version.</p>
        {:else}
          {#each readRenderRows as row (row.index)}
            {@const idx = row.index}
            {@const hasOverride = workingEdit?.paragraphs[idx] !== undefined}
            {@const paraComments = getParagraphComments(readBaseVersion, idx)}
            {@const isEditing = isEditingTarget(readBaseVersion, idx)}
            {@const isCommenting = isCommentingTarget(readBaseVersion, idx)}
            {@const baseAllowed = canEditBaseVersion(readBaseVersion)}

            <div
              id={row.clauseId}
              data-para-index={idx}
              class="doc-paragraph depth-{Math.min(row.depth, 3)}"
              class:is-title={row.kind === "title"}
              class:is-meta={row.kind === "meta"}
              class:is-footer={row.kind === "footer"}
              class:is-signature={row.kind === "signature"}
              class:is-edited={hasOverride}
              class:is-commented={paraComments.length > 0}
              class:is-jump-highlight={highlightedParaIndex === idx}
            >
              <div class="para-main">
                {#if row.kind === "signature"}
                  <p class="signature-certification">
                    Adopted by the Board of Directors of Falls Creek Ranch Association, Inc. on
                    <span class="blank-line" aria-label="adoption date"></span>.
                  </p>
                  <div class="signature-grid">
                    <div>
                      <div class="signature-line" aria-label="President signature"></div>
                      <div class="signature-caption">President, Falls Creek Ranch Association, Inc.</div>
                    </div>
                    <div>
                      <div class="signature-line" aria-label="Signature date"></div>
                      <div class="signature-caption">Date</div>
                    </div>
                  </div>
                {:else if isEditing}
                  {@render inlineEditBox(readBaseVersion, idx, hasOverride)}
                {:else}
                  <div class="para-row">
                    {#if row.bulletItems}
                      <ul class="para-bullet-list">
                        {#each row.bulletItems as item, bi (bi)}
                          {@const itemSplit = splitLeadingHeading(item)}
                          <li>
                            {#if itemSplit.heading}
                              <strong class="clause-heading">
                                <LinkedPolicyText text={itemSplit.heading} />
                              </strong>
                              {#if itemSplit.body}
                                {" "}
                                <LinkedPolicyText text={itemSplit.body} />
                              {/if}
                            {:else}
                              <LinkedPolicyText text={item} />
                            {/if}
                          </li>
                        {/each}
                      </ul>
                    {:else if row.kind === "title"}
                      <h3 class="doc-title-block">
                        <LinkedPolicyText text={row.plainText} highlightTodos={false} />
                      </h3>
                    {:else if row.kind === "bullet"}
                      <div class="para-bullet-row">
                        <span class="bullet-dot" aria-hidden="true">•</span>
                        <p class="para-text">
                          {#if row.heading}
                            <strong class="clause-heading">
                              <LinkedPolicyText text={row.heading} />
                            </strong>
                            {#if row.body}
                              {" "}
                              <LinkedPolicyText text={row.body} />
                            {/if}
                          {:else}
                            <LinkedPolicyText text={row.body || row.plainText} />
                          {/if}
                        </p>
                      </div>
                    {:else}
                      <p class="para-text">
                        {#if row.marker}
                          <span class="clause-marker">{row.marker}</span>
                          {" "}
                        {/if}
                        {#if row.heading}
                          <strong class="clause-heading">
                            <LinkedPolicyText text={row.heading} />
                          </strong>
                          {#if row.kind === "meta" && /^_+$/.test(row.body)}
                            {" "}
                            <span class="blank-line" aria-label="blank date"></span>
                          {:else if row.body}
                            {" "}
                            <LinkedPolicyText text={row.body} />
                          {/if}
                        {:else}
                          <LinkedPolicyText text={row.body || row.plainText} />
                        {/if}
                      </p>
                    {/if}

                    <div class="para-actions">
                      <button
                        type="button"
                        class="micro-btn"
                        disabled={!baseAllowed}
                        onclick={() =>
                          openParagraphEdit(readBaseVersion, idx, row.plainText)}
                        title={baseAllowed
                          ? "Edit paragraph in your browser draft"
                          : `Revert edits on ${workingEdit?.baseVersion} before editing ${readMeta.shortLabel}`}
                      >
                        <PencilIcon size={12} />
                        Edit
                      </button>
                      <button
                        type="button"
                        class="micro-btn"
                        onclick={() => openParagraphComment(readBaseVersion, idx)}
                        title="Add comment to this paragraph"
                      >
                        <MessageSquarePlusIcon size={12} />
                        Comment
                      </button>
                      {#if hasOverride}
                        <button
                          type="button"
                          class="micro-btn danger-text"
                          onclick={() => onRevertParagraphEdit(idx)}
                          title="Revert paragraph to original version"
                        >
                          Revert
                        </button>
                      {/if}
                    </div>
                  </div>
                {/if}

                {@render commentListBlock(paraComments)}

                {#if isCommenting}
                  {@render inlineCommentBox(readBaseVersion, idx, row.plainText)}
                {/if}

                {#if showReferenceRail && row.notes.length > 0}
                  <div class="clause-ref-mobile">
                    {@render inlineReferenceDisclosure(row.notes)}
                  </div>
                {/if}
              </div>

              {#if showReferenceRail}
                <div class="clause-ref-rail-cell">
                  {#if row.notes.length > 0}
                    <aside class="clause-references" aria-label="Clause references">
                      {@render referenceNoteItems(row.notes, true)}
                    </aside>
                  {/if}
                </div>
              {/if}
            </div>
          {/each}
        {/if}

        <div class="general-notes-row">
          <div class="general-notes-paper">
            {@render generalNotesSection()}
          </div>
          {#if showReferenceRail}
            <div class="general-notes-rail-spacer" aria-hidden="true"></div>
          {/if}
        </div>
      </div>
    {:else if diff.identical}
      <div class="prose-column">
        <p class="empty-note">
          No text differences between {fromMeta.shortLabel} and {toMeta.shortLabel}.
        </p>
        {@render generalNotesSection()}
      </div>
    {:else if compareLayout === "inline"}
      <div class="prose-column diff-inline-list">
        {#each renderedBlocks as entry (entry.index)}
          {@const block = entry.block}
          {@const isActive =
            entry.changeIndex !== -1 && entry.changeIndex === activeChangeIndex}
          {@const isRemoved = block.type === "remove"}
          {@const targetVersion = isRemoved ? fromBaseVersion : toBaseVersion}
          {@const targetIndex = isRemoved ? block.leftIndex : block.rightIndex}
          {@const targetText = block.type === "modify" ? block.rightText : block.text}
          {@const blockComments = getDiffBlockComments(block)}
          {@const blockNotes = showReferenceNotes ? getDiffBlockNotes(block) : []}
          {@const hasOverride =
            !isRemoved &&
            canEditBaseVersion(toBaseVersion) &&
            (block.type !== "modify" || block.rightCount === 1) &&
            workingEdit?.paragraphs[block.rightIndex] !== undefined}
          {@const isEditing = !isRemoved && isEditingTarget(toBaseVersion, block.rightIndex)}
          {@const isCommenting = isCommentingTarget(targetVersion, targetIndex)}

          <div
            class="diff-block diff-{block.type}"
            class:diff-active={isActive}
            class:is-jump-highlight={highlightedParaIndex === targetIndex}
            data-para-index={targetIndex}
            data-change-index={entry.changeIndex >= 0
              ? entry.changeIndex
              : undefined}
          >
            {#if isEditing}
              {@render inlineEditBox(toBaseVersion, targetIndex, hasOverride)}
            {:else}
              {#if block.type === "equal"}
                <p class="diff-para">
                  <LinkedPolicyText text={block.text} />
                </p>
              {:else if block.type === "add"}
                <p class="diff-para diff-para-add">
                  <span class="diff-tag diff-tag-add">Added</span>
                  <LinkedPolicyText text={block.text} />
                </p>
              {:else if block.type === "remove"}
                <p class="diff-para diff-para-remove">
                  <span class="diff-tag diff-tag-remove">Removed</span>
                  <LinkedPolicyText text={block.text} highlightTodos={false} />
                </p>
              {:else}
                <p class="diff-para diff-para-modify">
                  {#each block.tokens as token, ti (ti)}
                    {#if token.type === "add"}
                      <ins class="word-ins">
                        <LinkedPolicyText text={token.text} />
                      </ins>
                    {:else if token.type === "remove"}
                      <del class="word-del">{token.text}</del>
                    {:else}
                      <LinkedPolicyText text={token.text} />
                    {/if}
                  {/each}
                </p>
              {/if}

              {@render compareBlockControls(block)}
            {/if}

            {@render commentListBlock(blockComments)}

            {#if isCommenting}
              {@render inlineCommentBox(targetVersion, targetIndex, targetText)}
            {/if}

            {#if blockNotes.length > 0}
              {@render inlineReferenceDisclosure(blockNotes)}
            {/if}
          </div>
        {/each}

        {@render generalNotesSection()}
      </div>
    {:else}
      <div class="side-by-side-wrap">
        <div class="side-by-side-head">
          <div>{fromMeta.label}</div>
          <div>{toMeta.label}</div>
        </div>
        {#each renderedBlocks as entry (entry.index)}
          {@const block = entry.block}
          {@const isActive =
            entry.changeIndex !== -1 && entry.changeIndex === activeChangeIndex}
          {@const isRemoved = block.type === "remove"}
          {@const targetVersion = isRemoved ? fromBaseVersion : toBaseVersion}
          {@const targetIndex = isRemoved ? block.leftIndex : block.rightIndex}
          {@const targetText = block.type === "modify" ? block.rightText : block.text}
          {@const blockComments = getDiffBlockComments(block)}
          {@const blockNotes = showReferenceNotes ? getDiffBlockNotes(block) : []}
          {@const hasOverride =
            !isRemoved &&
            canEditBaseVersion(toBaseVersion) &&
            (block.type !== "modify" || block.rightCount === 1) &&
            workingEdit?.paragraphs[block.rightIndex] !== undefined}
          {@const isEditing = !isRemoved && isEditingTarget(toBaseVersion, block.rightIndex)}
          {@const isCommenting = isCommentingTarget(targetVersion, targetIndex)}

          <div
            class="side-row-group"
            class:diff-active={isActive}
            class:is-jump-highlight={highlightedParaIndex === targetIndex}
            data-para-index={targetIndex}
            data-change-index={entry.changeIndex >= 0
              ? entry.changeIndex
              : undefined}
          >
            <div class="side-row side-row-{block.type}">
              <div class="side-cell side-cell-left">
                {#if block.type === "equal"}
                  <p class="diff-para">
                    <LinkedPolicyText text={block.text} highlightTodos={false} />
                  </p>
                {:else if block.type === "remove"}
                  <p class="diff-para diff-para-remove">
                    <LinkedPolicyText text={block.text} highlightTodos={false} />
                  </p>
                {:else if block.type === "add"}
                  <p class="diff-placeholder">Not in {fromMeta.shortLabel}</p>
                {:else}
                  <p class="diff-para">
                    {#each block.tokens as token, ti (ti)}
                      {#if token.type === "remove"}
                        <del class="word-del">{token.text}</del>
                      {:else if token.type === "equal"}
                        <LinkedPolicyText text={token.text} highlightTodos={false} />
                      {/if}
                    {/each}
                  </p>
                {/if}
              </div>

              <div class="side-cell side-cell-right">
                {#if block.type === "equal"}
                  <p class="diff-para">
                    <LinkedPolicyText text={block.text} />
                  </p>
                {:else if block.type === "add"}
                  <p class="diff-para diff-para-add">
                    <LinkedPolicyText text={block.text} />
                  </p>
                {:else if block.type === "remove"}
                  <p class="diff-placeholder">Removed in {toMeta.shortLabel}</p>
                {:else}
                  <p class="diff-para">
                    {#each block.tokens as token, ti (ti)}
                      {#if token.type === "add"}
                        <ins class="word-ins">
                          <LinkedPolicyText text={token.text} />
                        </ins>
                      {:else if token.type === "equal"}
                        <LinkedPolicyText text={token.text} />
                      {/if}
                    {/each}
                  </p>
                {/if}
              </div>
            </div>

            <div class="compare-row-extras">
              {#if isEditing}
                {@render inlineEditBox(toBaseVersion, targetIndex, hasOverride)}
              {:else}
                {@render compareBlockControls(block)}
              {/if}
              {@render commentListBlock(blockComments)}
              {#if isCommenting}
                {@render inlineCommentBox(targetVersion, targetIndex, targetText)}
              {/if}
              {#if blockNotes.length > 0}
                {@render inlineReferenceDisclosure(blockNotes)}
              {/if}
            </div>
          </div>
        {/each}
      </div>

      <div class="compare-general-wrap">
        {@render generalNotesSection()}
      </div>
    {/if}
  </div>
</div>

<style>
  .doc-viewer {
    border: 1px solid var(--fcr-aspen-line, #e2ded3);
    border-radius: 6px;
    background: #fff;
  }

  .toolbar {
    position: sticky;
    top: var(--site-header-offset, 0px);
    z-index: 15;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 0.9rem;
    padding: 0.55rem 0.9rem;
    border-bottom: 1px solid var(--fcr-aspen-line, #e2ded3);
    border-radius: 6px 6px 0 0;
    background: var(--fcr-aspen, #f6f4ef);
    box-shadow: 0 2px 6px rgba(38, 51, 48, 0.05);
  }

  .mode-toggle {
    display: inline-flex;
    border: 1px solid var(--fcr-aspen-line, #d6d1c4);
    border-radius: 4px;
    background: #fff;
    padding: 2px;
    gap: 2px;
  }

  .mode-btn {
    padding: 0.22rem 0.6rem;
    border: 0;
    border-radius: 3px;
    background: transparent;
    color: var(--fcr-charcoal-soft, #525855);
    font-size: 0.8rem;
    font-weight: 500;
    cursor: pointer;
  }

  .mode-btn:hover {
    color: var(--fcr-charcoal, #1e2421);
  }

  .mode-btn.is-active {
    background: var(--fcr-ponderosa, #1e4234);
    color: #fff;
    font-weight: 600;
  }

  .preset-group,
  .custom-pair {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }

  .toolbar-primary,
  .toolbar-actions,
  .version-picker,
  .compare-controls,
  .diff-nav {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .reading-status {
    font-size: 0.84rem;
    color: var(--fcr-charcoal-soft, #525855);
  }

  .reading-status strong {
    color: var(--fcr-charcoal, #1e2421);
    font-weight: 600;
  }

  .version-select {
    max-width: 15.5rem;
    padding: 0.3rem 0.5rem;
    border: 1px solid var(--fcr-aspen-line, #d6d1c4);
    border-radius: 4px;
    background: #fff;
    color: var(--fcr-charcoal, #1e2421);
    font-size: 0.8125rem;
  }

  .draft-note {
    font-size: 0.78rem;
    color: var(--fcr-ponderosa, #1e4234);
  }

  .toggle-check {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.8125rem;
    color: var(--fcr-charcoal, #1e2421);
    cursor: pointer;
    user-select: none;
  }

  .icon-btn,
  .quiet-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.28rem 0.55rem;
    border: 1px solid var(--fcr-aspen-line, #d6d1c4);
    border-radius: 4px;
    background: #fff;
    color: var(--fcr-charcoal, #1e2421);
    font-size: 0.8rem;
    cursor: pointer;
  }

  .icon-btn:hover,
  .quiet-btn:hover:not(:disabled) {
    border-color: var(--fcr-ponderosa, #1e4234);
  }

  .quiet-btn.is-active {
    background: var(--fcr-aspen, #f6f4ef);
    border-color: var(--fcr-ponderosa, #1e4234);
    color: var(--fcr-ponderosa, #1e4234);
    font-weight: 500;
  }

  .quiet-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .primary-btn:hover {
    background: var(--fcr-pine-deep, #163d39);
    border-color: var(--fcr-pine-deep, #163d39);
  }

  .primary-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.32rem 0.7rem;
    border: 1px solid var(--fcr-ponderosa, #1e4234);
    border-radius: 4px;
    background: var(--fcr-ponderosa, #1e4234);
    color: #fff;
    font-size: 0.8rem;
    font-weight: 500;
    cursor: pointer;
  }

  .diff-counts {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.78rem;
    font-variant-numeric: tabular-nums;
    color: var(--fcr-charcoal-soft, #525855);
  }

  .jump-index {
    font-variant-numeric: tabular-nums;
    font-size: 0.78rem;
    color: var(--fcr-charcoal-soft, #525855);
    min-width: 2.3rem;
    text-align: center;
  }

  .doc-surface {
    padding: 1.5rem 1.75rem;
  }

  .doc-surface.has-reference-rail {
    padding: 0;
    background: var(--fcr-aspen, #f6f4ef);
  }

  .print-header {
    display: none;
  }

  .prose-column {
    max-width: 70ch;
  }

  .prose-column.has-reference-rail {
    max-width: none;
  }

  .doc-paragraph {
    scroll-margin-top: 5rem;
    position: relative;
    padding: 0.45rem 0;
    border-left: 2px solid transparent;
  }

  .para-main {
    min-width: 0;
  }

  .prose-column:not(.has-reference-rail) .doc-paragraph.depth-1 {
    margin-left: 1.5rem;
  }

  .prose-column:not(.has-reference-rail) .doc-paragraph.depth-2 {
    margin-left: 3rem;
  }

  .prose-column:not(.has-reference-rail) .doc-paragraph.depth-3 {
    margin-left: 4.25rem;
  }

  .ref-rail-header,
  .prose-column.has-reference-rail .doc-paragraph,
  .prose-column.has-reference-rail .general-notes-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(16.5rem, 21rem);
    column-gap: 0;
    align-items: stretch;
    padding: 0;
    border-left: 0;
  }

  .ref-rail-paper-cap {
    background: #fff;
    padding: 1.25rem 1.75rem 0.25rem;
  }

  .prose-column.has-reference-rail .para-main {
    background: #fff;
    padding: 0.45rem 1.5rem 0.45rem 1.75rem;
  }

  .prose-column.has-reference-rail .doc-paragraph.depth-1 .para-main {
    padding-left: 3.25rem;
  }

  .prose-column.has-reference-rail .doc-paragraph.depth-2 .para-main {
    padding-left: 4.75rem;
  }

  .prose-column.has-reference-rail .doc-paragraph.depth-3 .para-main {
    padding-left: 6rem;
  }

  .prose-column.has-reference-rail .doc-paragraph.is-signature {
    margin-top: 0;
    padding-top: 0;
    border-top: 0;
  }

  .prose-column.has-reference-rail .doc-paragraph.is-signature .para-main {
    padding-top: 1.5rem;
    padding-bottom: 1rem;
  }

  .prose-column.has-reference-rail .doc-paragraph.is-signature .signature-certification {
    padding-top: 1rem;
    border-top: 1px solid var(--fcr-aspen-line, #d6d1c4);
  }

  .prose-column.has-reference-rail .doc-paragraph.is-edited .para-main {
    box-shadow: inset 3px 0 0 var(--fcr-ponderosa, #1e4234);
  }

  .prose-column.has-reference-rail .doc-paragraph.is-commented:not(.is-edited) .para-main {
    box-shadow: inset 3px 0 0 #b45309;
  }

  .general-notes-paper {
    background: #fff;
  }

  .prose-column.has-reference-rail .general-notes-paper {
    padding: 0.5rem 1.75rem 1.5rem;
  }

  .ref-rail-title-cell,
  .clause-ref-rail-cell,
  .general-notes-rail-spacer {
    background: var(--fcr-aspen, #f6f4ef);
    border-left: 1px solid var(--fcr-aspen-line, #e2ded3);
    min-width: 0;
  }

  .ref-rail-title-cell {
    padding: 1.1rem 1.25rem 0.45rem;
    font-size: 0.69rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--fcr-charcoal-soft, #525855);
  }

  .clause-ref-rail-cell {
    padding: 0.45rem 1.25rem;
  }

  .clause-ref-mobile {
    display: none;
  }

  .clause-references {
    border-left: 2px solid var(--fcr-creek, #26606d);
    padding: 0.05rem 0 0.05rem 0.75rem;
    font-size: 0.78rem;
    line-height: 1.5;
    color: var(--fcr-charcoal-soft, #525855);
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    min-width: 0;
    overflow-wrap: break-word;
  }

  .clause-ref-disclosure {
    margin-top: 0.45rem;
    border: 1px dashed var(--fcr-aspen-line, #d6d1c4);
    border-left: 2px solid var(--fcr-creek, #26606d);
    border-radius: 0 4px 4px 0;
    background: var(--fcr-aspen, #f6f4ef);
    font-size: 0.78rem;
    line-height: 1.5;
    color: var(--fcr-charcoal-soft, #525855);
    min-width: 0;
    overflow-wrap: break-word;
  }

  .ref-disclosure-summary {
    padding: 0.34rem 0.65rem;
    cursor: pointer;
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.3rem;
  }

  .ref-disclosure-summary::-webkit-details-marker {
    display: none;
  }

  .ref-disclosure-summary::before {
    content: "▸";
    font-size: 0.72rem;
    color: var(--fcr-creek-deep, #1c4c57);
  }

  .clause-ref-disclosure[open] > .ref-disclosure-summary::before {
    content: "▾";
  }

  .ref-disclosure-kicker {
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--fcr-creek-deep, #1c4c57);
  }

  .ref-disclosure-titles {
    font-weight: 500;
    color: var(--fcr-charcoal, #1e2421);
  }

  .ref-disclosure-body {
    padding: 0.4rem 0.65rem 0.55rem;
    border-top: 1px dashed var(--fcr-aspen-line, #e2ded3);
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .clause-ref-item {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .ref-title {
    font-weight: 600;
    color: var(--fcr-ponderosa, #1e4234);
    font-size: 0.76rem;
  }

  .ref-body {
    margin: 0;
  }

  .ref-excerpt {
    margin: 0.2rem 0 0.1rem;
    padding-left: 0.55rem;
    border-left: 2px solid var(--fcr-aspen-line, #e2ded3);
    font-style: italic;
    color: var(--fcr-charcoal-soft, #525855);
  }

  .ref-sources {
    font-size: 0.74rem;
    color: var(--fcr-charcoal-soft, #525855);
  }

  .ref-link {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    color: var(--fcr-creek-deep, #1c4c57);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .ref-link:hover {
    color: var(--fcr-ponderosa, #1e4234);
  }

  .doc-paragraph.is-title {
    padding-bottom: 0.25rem;
  }

  .doc-paragraph.is-meta .para-text {
    font-size: 0.88rem;
    color: var(--fcr-charcoal-soft, #525855);
  }

  .doc-paragraph.is-footer {
    margin-top: 0.35rem;
    font-size: 0.9rem;
    color: var(--fcr-charcoal-soft, #525855);
  }

  .blank-line {
    display: inline-block;
    min-width: 9.5rem;
    border-bottom: 1px solid var(--fcr-charcoal-soft, #525855);
    vertical-align: baseline;
  }

  .doc-paragraph.is-signature {
    margin-top: 1.5rem;
    padding-top: 1rem;
    border-top: 1px solid var(--fcr-aspen-line, #d6d1c4);
  }

  .signature-certification {
    margin: 0;
    font-size: 0.9rem;
    line-height: 1.6;
    color: var(--fcr-charcoal, #1e2421);
  }

  .signature-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.6fr) minmax(8rem, 0.9fr);
    gap: 1.5rem;
    margin-top: 1.5rem;
  }

  .signature-line {
    height: 1.6rem;
    border-bottom: 1px solid var(--fcr-charcoal, #1e2421);
  }

  .signature-caption {
    margin-top: 0.3rem;
    font-size: 0.78rem;
    color: var(--fcr-charcoal-soft, #525855);
  }

  .doc-title-block {
    margin: 0;
    flex: 1 1 auto;
    font-size: 1.05rem;
    font-weight: 700;
    line-height: 1.4;
    color: var(--fcr-ponderosa, #1e4234);
    letter-spacing: 0.01em;
    text-wrap: balance;
  }

  .clause-marker {
    font-weight: 600;
    color: var(--fcr-ponderosa, #1e4234);
  }

  .para-bullet-row {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    flex: 1 1 auto;
  }

  .bullet-dot {
    flex: 0 0 auto;
    color: var(--fcr-ponderosa, #1e4234);
    font-weight: 700;
    line-height: 1.68;
  }

  .para-bullet-list {
    list-style: disc;
    margin: 0;
    padding-left: 1.25rem;
    flex: 1 1 auto;
    font-size: 0.96875rem;
    line-height: 1.68;
    color: var(--fcr-charcoal, #1e2421);
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .doc-paragraph.is-edited {
    padding-left: 0.75rem;
    border-left-color: var(--fcr-ponderosa, #1e4234);
  }

  .doc-paragraph.is-commented:not(.is-edited) {
    padding-left: 0.75rem;
    border-left-color: #b45309;
  }

  .para-row {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .para-text {
    margin: 0;
    flex: 1 1 auto;
    min-width: 0;
    overflow-wrap: break-word;
    font-size: 0.96875rem;
    line-height: 1.68;
    color: var(--fcr-charcoal, #1e2421);
  }

  .clause-heading {
    font-weight: 600;
    color: var(--fcr-charcoal, #1e2421);
  }

  .para-actions {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    /* Quiet until hovered, but still AA-legible at rest. */
    opacity: 0.85;
    transition: opacity 0.12s ease;
    padding-top: 0.2rem;
  }

  .doc-paragraph:hover .para-actions,
  .doc-paragraph:focus-within .para-actions,
  .doc-paragraph.is-edited .para-actions,
  .doc-paragraph.is-commented .para-actions {
    opacity: 1;
  }

  .compare-block-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 0.3rem;
    margin-top: 0.35rem;
    opacity: 0.85;
    transition: opacity 0.12s ease;
  }

  .diff-block:hover .compare-block-actions,
  .diff-block:focus-within .compare-block-actions,
  .side-row-group:hover .compare-block-actions,
  .side-row-group:focus-within .compare-block-actions {
    opacity: 1;
  }

  .edited-badge {
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--fcr-ponderosa, #1e4234);
    margin-right: 0.2rem;
  }

  @media (hover: none) {
    .para-actions,
    .compare-block-actions {
      opacity: 1;
    }
  }

  .micro-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.22rem;
    padding: 0.16rem 0.42rem;
    border: 1px solid var(--fcr-aspen-line, #e2ded3);
    border-radius: 3px;
    background: #fff;
    color: var(--fcr-charcoal-soft, #525855);
    font-size: 0.74rem;
    cursor: pointer;
  }

  .micro-btn:hover:not(:disabled) {
    color: var(--fcr-charcoal, #1e2421);
    border-color: var(--fcr-charcoal-soft, #525855);
  }

  .micro-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .danger-text {
    color: #991b1b;
  }

  .inline-editor,
  .inline-comment-box {
    margin-top: 0.5rem;
    padding: 0.7rem;
    border: 1px solid var(--fcr-aspen-line, #d6d1c4);
    border-radius: 5px;
    background: var(--fcr-aspen, #f6f4ef);
  }

  .editor-head {
    margin-bottom: 0.4rem;
    font-size: 0.78rem;
    color: var(--fcr-charcoal-soft, #525855);
  }

  .inline-textarea {
    width: 100%;
    padding: 0.5rem 0.6rem;
    border: 1px solid var(--fcr-aspen-line, #d6d1c4);
    border-radius: 4px;
    background: #fff;
    color: var(--fcr-charcoal, #1e2421);
    font-family: inherit;
    font-size: 0.9rem;
    line-height: 1.5;
    resize: vertical;
  }

  .editor-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }

  .comment-list {
    list-style: none;
    margin: 0.45rem 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .comment-item {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    padding: 0.4rem 0.65rem;
    border-radius: 4px;
    background: #fef9c3;
    border: 1px solid #fde68a;
    font-size: 0.84rem;
    color: #451a03;
  }

  .comment-item.is-editing {
    display: block;
  }

  .comment-edit-box {
    width: 100%;
  }

  .comment-item-actions {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
  }

  .is-jump-highlight {
    outline: 2px solid var(--fcr-creek, #3a7d8c);
    outline-offset: 2px;
    background: color-mix(in srgb, var(--fcr-meadow-soft, #e9dfc6) 45%, transparent);
    border-radius: 4px;
  }

  .comment-meta {
    flex: 0 0 auto;
    font-weight: 600;
    font-size: 0.76rem;
    color: #78350f;
  }

  .comment-body {
    flex: 1 1 auto;
  }

  .icon-delete-btn {
    border: 0;
    background: transparent;
    color: #78350f;
    padding: 0.15rem;
    cursor: pointer;
    display: inline-grid;
    place-items: center;
    align-self: flex-start;
    min-width: 1.5rem;
    min-height: 1.5rem;
    border-radius: 3px;
  }

  .icon-delete-btn:hover {
    background: #fde68a;
  }

  .general-notes {
    margin-top: 1.5rem;
    padding-top: 1rem;
    border-top: 1px solid var(--fcr-aspen-line, #e2ded3);
  }

  .general-note-form {
    display: flex;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }

  .general-note-input {
    flex: 1 1 auto;
    min-width: 0;
    padding: 0.38rem 0.6rem;
    border: 1px solid var(--fcr-aspen-line, #d6d1c4);
    border-radius: 4px;
    font-size: 0.85rem;
    color: var(--fcr-charcoal, #1e2421);
  }

  .empty-note {
    margin: 0;
    font-size: 0.92rem;
    color: var(--fcr-charcoal-soft, #525855);
  }

  /* Compare layouts */
  .diff-inline-list {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }

  .diff-block {
    padding: 0.55rem 0.8rem;
    border-left: 3px solid transparent;
    border-radius: 0 4px 4px 0;
  }

  .diff-block.diff-add {
    border-left-color: #15803d;
    background: #f0fdf4;
  }

  .diff-block.diff-remove {
    border-left-color: #b91c1c;
    background: #fef2f2;
  }

  .diff-block.diff-modify {
    border-left-color: #b45309;
    background: #fffbeb;
  }

  .diff-active {
    outline: 2px solid var(--fcr-creek, #26606d);
    outline-offset: 2px;
  }

  /* The side-by-side table clips its children, so draw the marker inside. */
  .side-row-group.diff-active {
    outline-offset: -2px;
  }

  .diff-para {
    margin: 0;
    font-size: 0.94rem;
    line-height: 1.65;
    white-space: pre-line;
    color: var(--fcr-charcoal, #1e2421);
  }

  .diff-para-remove {
    color: #7f1d1d;
  }

  .diff-para-add {
    color: #14532d;
  }

  .diff-tag {
    display: inline-block;
    margin-right: 0.45rem;
    padding: 0.05rem 0.35rem;
    border-radius: 3px;
    font-size: 0.72rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }

  .diff-tag-add {
    background: #dcfce7;
    color: #166534;
  }

  .diff-tag-remove {
    background: #fee2e2;
    color: #991b1b;
  }

  .word-ins {
    background: #dcfce7;
    color: #14532d;
    text-decoration: none;
    padding: 0.02rem 0.15rem;
    border-radius: 2px;
  }

  .word-del {
    background: #fee2e2;
    color: #7f1d1d;
    text-decoration: line-through;
    padding: 0.02rem 0.15rem;
    border-radius: 2px;
  }

  .side-by-side-wrap {
    border: 1px solid var(--fcr-aspen-line, #e2ded3);
    border-radius: 5px;
    overflow: hidden;
  }

  .side-by-side-head {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    background: var(--fcr-aspen, #f6f4ef);
    border-bottom: 1px solid var(--fcr-aspen-line, #e2ded3);
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--fcr-charcoal, #1e2421);
  }

  .side-by-side-head > div {
    padding: 0.5rem 0.8rem;
  }

  .side-by-side-head > div + div {
    border-left: 1px solid var(--fcr-aspen-line, #e2ded3);
  }

  .side-row-group {
    border-bottom: 1px solid var(--fcr-aspen-line, #ece8de);
  }

  .side-row-group:last-child {
    border-bottom: 0;
  }

  .side-row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .compare-row-extras {
    padding: 0 0.8rem 0.5rem;
    background: #fff;
  }

  .compare-row-extras .compare-block-actions {
    margin-top: 0.25rem;
  }

  .compare-general-wrap {
    max-width: 70ch;
  }

  .side-cell {
    padding: 0.6rem 0.8rem;
  }

  .side-cell-right {
    border-left: 1px solid var(--fcr-aspen-line, #ece8de);
  }

  .side-row-modify .side-cell-left,
  .side-row-remove .side-cell-left {
    background: #fef2f2;
  }

  .side-row-modify .side-cell-right,
  .side-row-add .side-cell-right {
    background: #f0fdf4;
  }

  .diff-placeholder {
    margin: 0;
    font-size: 0.8rem;
    font-style: italic;
    color: var(--fcr-charcoal-soft, #525855);
  }

  @media (max-width: 1120px) {
    .doc-surface.has-reference-rail {
      padding: 1.25rem;
      background: #fff;
    }

    .ref-rail-header,
    .clause-ref-rail-cell,
    .general-notes-rail-spacer {
      display: none;
    }

    .clause-ref-mobile {
      display: block;
    }

    .prose-column.has-reference-rail .doc-paragraph,
    .prose-column.has-reference-rail .general-notes-row {
      display: block;
      padding: 0.45rem 0;
    }

    .prose-column.has-reference-rail .para-main {
      background: transparent;
      padding: 0;
      box-shadow: none;
    }

    .prose-column.has-reference-rail .doc-paragraph.depth-1 .para-main {
      padding-left: 1.5rem;
    }

    .prose-column.has-reference-rail .doc-paragraph.depth-2 .para-main {
      padding-left: 3rem;
    }

    .prose-column.has-reference-rail .doc-paragraph.depth-3 .para-main {
      padding-left: 4.25rem;
    }

    .prose-column.has-reference-rail .doc-paragraph.is-signature {
      margin-top: 1.5rem;
      padding-top: 1rem;
      border-top: 1px solid var(--fcr-aspen-line, #d6d1c4);
    }

    .prose-column.has-reference-rail .doc-paragraph.is-signature .para-main {
      padding-top: 0;
      padding-bottom: 0;
    }

    .prose-column.has-reference-rail .doc-paragraph.is-signature .signature-certification {
      padding-top: 0;
      border-top: 0;
    }

    .prose-column.has-reference-rail .doc-paragraph.is-edited {
      padding-left: 0.75rem;
      border-left: 2px solid var(--fcr-ponderosa, #1e4234);
    }

    .prose-column.has-reference-rail .doc-paragraph.is-commented:not(.is-edited) {
      padding-left: 0.75rem;
      border-left: 2px solid #b45309;
    }

    .prose-column.has-reference-rail .general-notes-paper {
      padding: 0;
    }
  }

  @media (max-width: 780px) {
    .toolbar {
      position: static;
      box-shadow: none;
    }

    .doc-surface,
    .doc-surface.has-reference-rail {
      padding: 1rem;
    }

    .para-row {
      flex-direction: column;
      gap: 0.35rem;
    }

    .prose-column:not(.has-reference-rail) .doc-paragraph.depth-1 {
      margin-left: 1rem;
    }

    .prose-column:not(.has-reference-rail) .doc-paragraph.depth-2 {
      margin-left: 1.75rem;
    }

    .prose-column:not(.has-reference-rail) .doc-paragraph.depth-3 {
      margin-left: 2.35rem;
    }

    .prose-column.has-reference-rail .doc-paragraph.depth-1 .para-main {
      padding-left: 1rem;
    }

    .prose-column.has-reference-rail .doc-paragraph.depth-2 .para-main {
      padding-left: 1.75rem;
    }

    .prose-column.has-reference-rail .doc-paragraph.depth-3 .para-main {
      padding-left: 2.35rem;
    }

    .side-by-side-head {
      display: none;
    }

    /* Label and actions on one line, the comment text below at full width. */
    .comment-item:not(.is-editing) {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: 0.15rem 0.5rem;
    }

    .comment-meta {
      grid-column: 1;
      grid-row: 1;
    }

    .comment-item-actions {
      grid-column: 2;
      grid-row: 1;
      align-self: center;
    }

    .comment-body {
      grid-column: 1 / -1;
      grid-row: 2;
    }

    .side-row {
      grid-template-columns: 1fr;
    }

    .side-cell-right {
      border-left: 0;
      border-top: 1px dashed var(--fcr-aspen-line, #e2ded3);
    }
  }

  @media (max-width: 560px) {
    .signature-grid {
      grid-template-columns: 1fr;
      gap: 1rem;
    }
  }

  /* Touch: comfortable targets, and 16px fields so iOS does not zoom on focus. */
  @media (pointer: coarse) {
    .mode-btn,
    .quiet-btn,
    .icon-btn,
    .primary-btn,
    .version-select,
    .toggle-check,
    .general-note-input {
      min-height: 2.75rem;
    }

    .icon-btn {
      min-width: 2.75rem;
      justify-content: center;
    }

    .micro-btn {
      min-height: 2.25rem;
      padding-inline: 0.6rem;
    }

    .icon-delete-btn {
      min-width: 2.75rem;
      min-height: 2.75rem;
    }

    .version-select,
    .inline-textarea,
    .general-note-input {
      font-size: 1rem;
    }
  }

  @media print {
    .doc-paragraph.is-signature {
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .toolbar,
    .para-actions,
    .ref-rail-header,
    .clause-ref-rail-cell,
    .clause-ref-mobile,
    .clause-references,
    .clause-ref-disclosure,
    .general-notes-rail-spacer,
    .compare-block-actions,
    .general-note-form,
    .icon-delete-btn {
      display: none !important;
    }

    .doc-viewer {
      border: 0;
    }

    .doc-surface,
    .doc-surface.has-reference-rail {
      padding: 0;
      background: #fff;
    }

    .prose-column.has-reference-rail .doc-paragraph,
    .prose-column.has-reference-rail .general-notes-row {
      display: block;
    }

    .prose-column.has-reference-rail .para-main {
      padding-left: 0;
      padding-right: 0;
      box-shadow: none;
    }

    .print-header {
      display: block;
      margin-bottom: 1rem;
      padding-bottom: 0.5rem;
      border-bottom: 1px solid #cbd5e1;
    }

    .print-title {
      font-size: 1.2rem;
      font-weight: 700;
    }

    .print-subtitle {
      font-size: 0.85rem;
      color: #475569;
    }
  }
</style>
