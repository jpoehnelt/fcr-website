<script lang="ts">
  import { getPolicyVersionText } from "$lib/data/governanceVersionTexts.js";
  import type {
    ComparableVersionKey,
    PolicyVersionMeta,
    VersionSlotKey,
  } from "$lib/data/proposedGovernance.js";
  import {
    computeDocumentDiff,
    splitLeadingHeading,
    splitParagraphs,
    splitTodoSegments,
  } from "$lib/governance-diff.js";
  import {
    applyWorkingEdits,
    type ClauseComment,
    type PolicyWorkingEdit,
  } from "$lib/governance-scratchpad.js";
  import ArrowDownIcon from "@lucide/svelte/icons/arrow-down";
  import ArrowLeftRightIcon from "@lucide/svelte/icons/arrow-left-right";
  import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
  import CheckIcon from "@lucide/svelte/icons/check";
  import CopyIcon from "@lucide/svelte/icons/copy";
  import MessageSquarePlusIcon from "@lucide/svelte/icons/message-square-plus";
  import PencilIcon from "@lucide/svelte/icons/pencil";
  import PrinterIcon from "@lucide/svelte/icons/printer";
  import RotateCcwIcon from "@lucide/svelte/icons/rotate-ccw";
  import Trash2Icon from "@lucide/svelte/icons/trash-2";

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
    onChangeMode: (mode: ReviewMode) => void;
    onChangeCompareLayout: (layout: CompareLayout) => void;
    onChangeReadVersion: (version: ComparableVersionKey) => void;
    onChangePair: (from: ComparableVersionKey, to: ComparableVersionKey) => void;
    onToggleHideUnchanged: (next: boolean) => void;
    onCopyLink: () => void;
    onPrintPolicy: () => void;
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
    onChangeMode,
    onChangeCompareLayout,
    onChangeReadVersion,
    onChangePair,
    onToggleHideUnchanged,
    onCopyLink,
    onPrintPolicy,
    onSaveParagraphEdit,
    onRevertParagraphEdit,
    onAddComment,
    onDeleteComment,
  }: Props = $props();

  let activeChangeIndex = $state(0);
  let diffContainerEl: HTMLDivElement | undefined = $state();

  let editingParaIndex = $state<number | null>(null);
  let editingDraftText = $state("");
  let commentingParaIndex = $state<number | null>(null);
  let commentDraftText = $state("");
  let generalCommentText = $state("");

  $effect(() => {
    void policyId;
    editingParaIndex = null;
    editingDraftText = "";
    commentingParaIndex = null;
    commentDraftText = "";
    generalCommentText = "";
    activeChangeIndex = 0;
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

  const readText = $derived(resolveVersionText(effectiveReadKey));
  const readParagraphs = $derived(splitParagraphs(readText));
  const fromText = $derived(resolveVersionText(effectiveFromKey));
  const toText = $derived(resolveVersionText(effectiveToKey));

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

  const commentsByParagraph = $derived.by(() => {
    const map = new Map<number, ClauseComment[]>();
    for (const comment of comments) {
      if (comment.paragraphIndex === null) continue;
      const list = map.get(comment.paragraphIndex) ?? [];
      list.push(comment);
      map.set(comment.paragraphIndex, list);
    }
    return map;
  });

  const generalComments = $derived(
    comments.filter((comment) => comment.paragraphIndex === null),
  );

  function getActiveEditBaseVersion(): VersionSlotKey {
    if (effectiveReadKey === "working") {
      return workingEdit?.baseVersion ?? "final";
    }
    return effectiveReadKey;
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

  function openParagraphEdit(index: number, currentText: string) {
    commentingParaIndex = null;
    commentDraftText = "";
    editingParaIndex = index;
    editingDraftText = currentText;
  }

  function submitParagraphEdit(index: number) {
    const trimmed = editingDraftText.trim();
    if (!trimmed) return;
    onSaveParagraphEdit(getActiveEditBaseVersion(), index, trimmed);
    editingParaIndex = null;
    editingDraftText = "";
  }

  function openParagraphComment(index: number) {
    editingParaIndex = null;
    editingDraftText = "";
    commentingParaIndex = index;
    commentDraftText = "";
  }

  function submitParagraphComment(index: number, paragraphText: string) {
    const trimmed = commentDraftText.trim();
    if (!trimmed) return;
    onAddComment(
      getActiveEditBaseVersion(),
      index,
      deriveClauseLabel(paragraphText, index),
      trimmed,
    );
    commentingParaIndex = null;
    commentDraftText = "";
  }

  function submitGeneralComment(event: SubmitEvent) {
    event.preventDefault();
    const trimmed = generalCommentText.trim();
    if (!trimmed) return;
    onAddComment(getActiveEditBaseVersion(), null, "General note", trimmed);
    generalCommentText = "";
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
      <div class="mode-switch" role="group" aria-label="Document mode">
        <button
          type="button"
          class="mode-btn"
          class:is-active={mode === "read"}
          aria-pressed={mode === "read"}
          onclick={() => onChangeMode("read")}
        >
          Read
        </button>
        <button
          type="button"
          class="mode-btn"
          class:is-active={mode === "compare"}
          aria-pressed={mode === "compare"}
          onclick={() => onChangeMode("compare")}
        >
          Compare
        </button>
      </div>

      {#if mode === "read"}
        <div class="version-picker">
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
          {#if hasWorkingDraft}
            <span class="draft-note">
              {workingEditCount} {workingEditCount === 1 ? "edit" : "edits"} in this browser
            </span>
          {/if}
        </div>
      {:else}
        <div class="compare-controls">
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
      {#if mode === "compare" && !diff.identical && diff.changedBlocks > 0}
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
    </div>
  </div>

  <div class="doc-surface" bind:this={diffContainerEl}>
    <div class="print-header">
      <div class="print-title">{title}</div>
      <div class="print-subtitle">
        {#if mode === "read"}
          Reading: {readMeta.label}
        {:else}
          Comparing: {fromMeta.label} to {toMeta.label}
        {/if}
      </div>
    </div>

    {#if mode === "read"}
      <div class="prose-column">
        {#if readParagraphs.length === 0}
          <p class="empty-note">No document text available for this version.</p>
        {:else}
          {#each readParagraphs as para, idx (`para-${idx}`)}
            {@const split = splitLeadingHeading(para)}
            {@const hasOverride = workingEdit?.paragraphs[idx] !== undefined}
            {@const paraComments = commentsByParagraph.get(idx) ?? []}
            {@const isEditing = editingParaIndex === idx}
            {@const isCommenting = commentingParaIndex === idx}

            <div
              class="doc-paragraph"
              class:is-edited={hasOverride}
              class:is-commented={paraComments.length > 0}
            >
              {#if isEditing}
                <div class="inline-editor">
                  <div class="editor-head">
                    <span>Editing paragraph {idx + 1} (saved in this browser)</span>
                  </div>
                  <textarea
                    class="inline-textarea"
                    rows={Math.max(4, Math.min(12, Math.ceil(editingDraftText.length / 80)))}
                    bind:value={editingDraftText}
                    aria-label={`Edit paragraph ${idx + 1}`}
                  ></textarea>
                  <div class="editor-actions">
                    <button
                      type="button"
                      class="primary-btn"
                      onclick={() => submitParagraphEdit(idx)}
                    >
                      Save edit
                    </button>
                    <button
                      type="button"
                      class="quiet-btn"
                      onclick={() => {
                        editingParaIndex = null;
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
                          editingParaIndex = null;
                        }}
                      >
                        <RotateCcwIcon size={13} />
                        Revert paragraph
                      </button>
                    {/if}
                  </div>
                </div>
              {:else}
                <div class="para-row">
                  <p class="para-text">
                    {#if split.heading}
                      <strong class="clause-heading">
                        {#each splitTodoSegments(split.heading) as seg, si (si)}
                          {#if seg.kind === "todo"}
                            <span class="todo-marker">{seg.text}</span>
                          {:else}
                            {seg.text}
                          {/if}
                        {/each}
                      </strong>
                      {#if split.body}
                        {" "}
                        {#each splitTodoSegments(split.body) as seg, si (si)}
                          {#if seg.kind === "todo"}
                            <span class="todo-marker">{seg.text}</span>
                          {:else}
                            {seg.text}
                          {/if}
                        {/each}
                      {/if}
                    {:else}
                      {#each splitTodoSegments(para) as seg, si (si)}
                        {#if seg.kind === "todo"}
                          <span class="todo-marker">{seg.text}</span>
                        {:else}
                          {seg.text}
                        {/if}
                      {/each}
                    {/if}
                  </p>

                  <div class="para-actions">
                    <button
                      type="button"
                      class="micro-btn"
                      onclick={() => openParagraphEdit(idx, para)}
                      title="Edit paragraph in your browser draft"
                    >
                      <PencilIcon size={12} />
                      Edit
                    </button>
                    <button
                      type="button"
                      class="micro-btn"
                      onclick={() => openParagraphComment(idx)}
                      title="Add note to this paragraph"
                    >
                      <MessageSquarePlusIcon size={12} />
                      Note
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

              {#if paraComments.length > 0}
                <ul class="comment-list">
                  {#each paraComments as comment (comment.id)}
                    <li class="comment-item">
                      <span class="comment-meta">
                        Paragraph {idx + 1} · {comment.clauseLabel}
                      </span>
                      <span class="comment-body">{comment.text}</span>
                      <button
                        type="button"
                        class="icon-delete-btn"
                        onclick={() => onDeleteComment(comment.id)}
                        aria-label="Delete note"
                        title="Delete note"
                      >
                        <Trash2Icon size={12} />
                      </button>
                    </li>
                  {/each}
                </ul>
              {/if}

              {#if isCommenting}
                <div class="inline-comment-box">
                  <textarea
                    class="inline-textarea"
                    rows="2"
                    placeholder="Add a comment or question on this paragraph..."
                    bind:value={commentDraftText}
                    aria-label={`Comment on paragraph ${idx + 1}`}
                  ></textarea>
                  <div class="editor-actions">
                    <button
                      type="button"
                      class="primary-btn"
                      onclick={() => submitParagraphComment(idx, para)}
                    >
                      Save note
                    </button>
                    <button
                      type="button"
                      class="quiet-btn"
                      onclick={() => {
                        commentingParaIndex = null;
                        commentDraftText = "";
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              {/if}
            </div>
          {/each}
        {/if}

        <div class="general-notes">
          {#if generalComments.length > 0}
            <ul class="comment-list">
              {#each generalComments as comment (comment.id)}
                <li class="comment-item">
                  <span class="comment-meta">General note</span>
                  <span class="comment-body">{comment.text}</span>
                  <button
                    type="button"
                    class="icon-delete-btn"
                    onclick={() => onDeleteComment(comment.id)}
                    aria-label="Delete general note"
                    title="Delete note"
                  >
                    <Trash2Icon size={12} />
                  </button>
                </li>
              {/each}
            </ul>
          {/if}

          <form class="general-note-form" onsubmit={submitGeneralComment}>
            <input
              type="text"
              class="general-note-input"
              placeholder="Add general note on this policy..."
              bind:value={generalCommentText}
              aria-label="General note on this policy"
            />
            <button
              type="submit"
              class="quiet-btn"
              disabled={!generalCommentText.trim()}
            >
              Add note
            </button>
          </form>
        </div>
      </div>
    {:else if diff.identical}
      <div class="prose-column">
        <p class="empty-note">
          No text differences between {fromMeta.shortLabel} and {toMeta.shortLabel}.
        </p>
      </div>
    {:else if compareLayout === "inline"}
      <div class="prose-column diff-inline-list">
        {#each renderedBlocks as entry (entry.index)}
          {@const block = entry.block}
          {@const isActive =
            entry.changeIndex !== -1 && entry.changeIndex === activeChangeIndex}
          <div
            class="diff-block diff-{block.type}"
            class:diff-active={isActive}
            data-change-index={entry.changeIndex >= 0
              ? entry.changeIndex
              : undefined}
          >
            {#if block.type === "equal"}
              <p class="diff-para">
                {#each splitTodoSegments(block.text) as seg, si (si)}
                  {#if seg.kind === "todo"}
                    <span class="todo-marker">{seg.text}</span>
                  {:else}
                    {seg.text}
                  {/if}
                {/each}
              </p>
            {:else if block.type === "add"}
              <p class="diff-para diff-para-add">
                <span class="diff-tag diff-tag-add">Added</span>
                {#each splitTodoSegments(block.text) as seg, si (si)}
                  {#if seg.kind === "todo"}
                    <span class="todo-marker">{seg.text}</span>
                  {:else}
                    {seg.text}
                  {/if}
                {/each}
              </p>
            {:else if block.type === "remove"}
              <p class="diff-para diff-para-remove">
                <span class="diff-tag diff-tag-remove">Removed</span>
                {block.text}
              </p>
            {:else}
              <p class="diff-para diff-para-modify">
                {#each block.tokens as token, ti (ti)}
                  {#if token.type === "add"}
                    <ins class="word-ins">
                      {#each splitTodoSegments(token.text) as seg, si (si)}
                        {#if seg.kind === "todo"}
                          <span class="todo-marker">{seg.text}</span>
                        {:else}
                          {seg.text}
                        {/if}
                      {/each}
                    </ins>
                  {:else if token.type === "remove"}
                    <del class="word-del">{token.text}</del>
                  {:else}
                    {#each splitTodoSegments(token.text) as seg, si (si)}
                      {#if seg.kind === "todo"}
                        <span class="todo-marker">{seg.text}</span>
                      {:else}
                        {seg.text}
                      {/if}
                    {/each}
                  {/if}
                {/each}
              </p>
            {/if}
          </div>
        {/each}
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
          <div
            class="side-row side-row-{block.type}"
            class:diff-active={isActive}
            data-change-index={entry.changeIndex >= 0
              ? entry.changeIndex
              : undefined}
          >
            <div class="side-cell side-cell-left">
              {#if block.type === "equal"}
                <p class="diff-para">{block.text}</p>
              {:else if block.type === "remove"}
                <p class="diff-para diff-para-remove">{block.text}</p>
              {:else if block.type === "add"}
                <p class="diff-placeholder">Not in {fromMeta.shortLabel}</p>
              {:else}
                <p class="diff-para">
                  {#each block.tokens as token, ti (ti)}
                    {#if token.type === "remove"}
                      <del class="word-del">{token.text}</del>
                    {:else if token.type === "equal"}
                      {token.text}
                    {/if}
                  {/each}
                </p>
              {/if}
            </div>

            <div class="side-cell side-cell-right">
              {#if block.type === "equal"}
                <p class="diff-para">
                  {#each splitTodoSegments(block.text) as seg, si (si)}
                    {#if seg.kind === "todo"}
                      <span class="todo-marker">{seg.text}</span>
                    {:else}
                      {seg.text}
                    {/if}
                  {/each}
                </p>
              {:else if block.type === "add"}
                <p class="diff-para diff-para-add">
                  {#each splitTodoSegments(block.text) as seg, si (si)}
                    {#if seg.kind === "todo"}
                      <span class="todo-marker">{seg.text}</span>
                    {:else}
                      {seg.text}
                    {/if}
                  {/each}
                </p>
              {:else if block.type === "remove"}
                <p class="diff-placeholder">Removed in {toMeta.shortLabel}</p>
              {:else}
                <p class="diff-para">
                  {#each block.tokens as token, ti (ti)}
                    {#if token.type === "add"}
                      <ins class="word-ins">
                        {#each splitTodoSegments(token.text) as seg, si (si)}
                          {#if seg.kind === "todo"}
                            <span class="todo-marker">{seg.text}</span>
                          {:else}
                            {seg.text}
                          {/if}
                        {/each}
                      </ins>
                    {:else if token.type === "equal"}
                      {#each splitTodoSegments(token.text) as seg, si (si)}
                        {#if seg.kind === "todo"}
                          <span class="todo-marker">{seg.text}</span>
                        {:else}
                          {seg.text}
                        {/if}
                      {/each}
                    {/if}
                  {/each}
                </p>
              {/if}
            </div>
          </div>
        {/each}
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
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem 1rem;
    padding: 0.65rem 1rem;
    border-bottom: 1px solid var(--fcr-aspen-line, #e2ded3);
    background: var(--fcr-aspen, #f6f4ef);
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

  .mode-switch {
    display: inline-flex;
    border: 1px solid var(--fcr-aspen-line, #d6d1c4);
    border-radius: 4px;
    background: #fff;
    overflow: hidden;
  }

  .mode-btn {
    padding: 0.3rem 0.7rem;
    border: 0;
    background: transparent;
    color: var(--fcr-charcoal-soft, #525855);
    font-size: 0.8125rem;
    font-weight: 500;
    cursor: pointer;
  }

  .mode-btn + .mode-btn {
    border-left: 1px solid var(--fcr-aspen-line, #e2ded3);
  }

  .mode-btn.is-active {
    background: var(--fcr-ponderosa, #1e4234);
    color: #fff;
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

  .quiet-btn:disabled {
    opacity: 0.45;
    cursor: default;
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
    color: var(--fcr-charcoal-soft, #525855);
  }

  .jump-index {
    font-size: 0.78rem;
    color: var(--fcr-charcoal-soft, #525855);
    min-width: 2.3rem;
    text-align: center;
  }

  .doc-surface {
    padding: 1.5rem 1.75rem;
  }

  .print-header {
    display: none;
  }

  .prose-column {
    max-width: 70ch;
  }

  .doc-paragraph {
    position: relative;
    padding: 0.45rem 0;
    border-left: 2px solid transparent;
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
    opacity: 0;
    transition: opacity 0.12s ease;
    padding-top: 0.2rem;
  }

  .doc-paragraph:hover .para-actions,
  .doc-paragraph:focus-within .para-actions,
  .doc-paragraph.is-edited .para-actions {
    opacity: 1;
  }

  @media (hover: none) {
    .para-actions {
      opacity: 0.85;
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

  .micro-btn:hover {
    color: var(--fcr-charcoal, #1e2421);
    border-color: var(--fcr-charcoal-soft, #525855);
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
    padding: 0.38rem 0.6rem;
    border: 1px solid var(--fcr-aspen-line, #d6d1c4);
    border-radius: 4px;
    font-size: 0.85rem;
    color: var(--fcr-charcoal, #1e2421);
  }

  .todo-marker {
    background: #fef3c7;
    color: #78350f;
    padding: 0.05rem 0.25rem;
    border-radius: 3px;
    font-weight: 500;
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

  .diff-para {
    margin: 0;
    font-size: 0.94rem;
    line-height: 1.65;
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

  .side-row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    border-bottom: 1px solid var(--fcr-aspen-line, #ece8de);
  }

  .side-row:last-child {
    border-bottom: 0;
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

  @media (max-width: 780px) {
    .doc-surface {
      padding: 1rem;
    }

    .side-by-side-head {
      display: none;
    }

    .side-row {
      grid-template-columns: 1fr;
    }

    .side-cell-right {
      border-left: 0;
      border-top: 1px dashed var(--fcr-aspen-line, #e2ded3);
    }
  }

  @media print {
    .toolbar,
    .para-actions,
    .general-note-form,
    .icon-delete-btn {
      display: none !important;
    }

    .doc-viewer {
      border: 0;
    }

    .doc-surface {
      padding: 0;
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
