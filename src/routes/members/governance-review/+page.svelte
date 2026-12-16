<script lang="ts">
  import { enhance } from "$app/forms";
  import ProposedGovernanceReview, {
    type EnhanceFeedbackAction,
    type GovernanceFeedbackFormResult,
  } from "$lib/components/ProposedGovernanceReview.svelte";
  import type { ActionData, PageData } from "./$types";

  const { data, form }: { data: PageData; form: ActionData } = $props();

  const enhanceFeedbackForm: EnhanceFeedbackAction = (formEl, handlers) => {
    return enhance(formEl, () => {
      handlers.onStart();
      return async ({ result, update }) => {
        if (result.type === "success") {
          handlers.onDone(
            (result.data ?? {}) as GovernanceFeedbackFormResult,
          );
        } else if (result.type === "failure") {
          handlers.onDone(
            (result.data ?? {
              feedbackError: "Could not send review notes.",
            }) as GovernanceFeedbackFormResult,
          );
        } else {
          handlers.onDone({
            feedbackError:
              "Could not reach the server. Your notes are still saved in this browser.",
          });
        }
        await update({ reset: false });
      };
    });
  };
</script>

<svelte:head>
  <title>Proposed 2026 Governance Policies — Falls Creek Ranch</title>
  <meta
    name="description"
    content="Member review guide for proposed 2026 governance policy updates under Board review."
  />
</svelte:head>

<ProposedGovernanceReview
  email={data.email}
  emailEnabled={data.emailEnabled}
  feedbackRecipient={data.feedbackRecipient}
  feedbackResult={form as GovernanceFeedbackFormResult | null}
  {enhanceFeedbackForm}
/>
