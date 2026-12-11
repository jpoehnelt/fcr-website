<script lang="ts">
  import {
    splitCrsSegments,
    splitTodoSegments,
  } from "$lib/governance-diff.js";

  interface Props {
    text: string;
    highlightTodos?: boolean;
  }

  const { text, highlightTodos = true }: Props = $props();

  const segments = $derived(
    highlightTodos
      ? splitTodoSegments(text)
      : [{ kind: "text" as const, text }],
  );
</script>

{#each segments as seg, si (si)}
  {#if seg.kind === "todo"}
    <span class="todo-marker">
      {#each splitCrsSegments(seg.text) as part, pi (pi)}
        {#if part.kind === "crs"}
          <a
            class="crs-link"
            href={part.href}
            target="_blank"
            rel="noopener noreferrer"
            title={`Read C.R.S. ${part.section} on colorado.public.law`}
          >{part.text}</a>
        {:else}
          {part.text}
        {/if}
      {/each}
    </span>
  {:else}
    {#each splitCrsSegments(seg.text) as part, pi (pi)}
      {#if part.kind === "crs"}
        <a
          class="crs-link"
          href={part.href}
          target="_blank"
          rel="noopener noreferrer"
          title={`Read C.R.S. ${part.section} on colorado.public.law`}
        >{part.text}</a>
      {:else}
        {part.text}
      {/if}
    {/each}
  {/if}
{/each}

<style>
  .todo-marker {
    background: #fef3c7;
    color: #78350f;
    padding: 0.05rem 0.25rem;
    border-radius: 3px;
    font-weight: 500;
  }

  .crs-link {
    color: var(--fcr-creek-deep, #1c4c57);
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 2px;
  }

  .crs-link:hover {
    color: var(--fcr-ponderosa, #1e4234);
  }

  .todo-marker .crs-link,
  :global(.word-ins) .crs-link,
  :global(.word-del) .crs-link {
    color: inherit;
  }

  @media print {
    .crs-link {
      color: inherit;
      text-decoration: none;
    }
  }
</style>
