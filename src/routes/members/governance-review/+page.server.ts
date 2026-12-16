import { fail } from "@sveltejs/kit";
import {
  ConfigError,
  DEFAULT_GOVERNANCE_FEEDBACK_TO,
  getEmailEnv,
} from "$lib/server/env";
import { submitGovernanceFeedback } from "$lib/server/governance-feedback";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, platform, setHeaders }) => {
  setHeaders({
    "cache-control": "private, no-store",
    "x-robots-tag": "noindex, nofollow",
  });

  let emailEnabled = false;
  let feedbackRecipient = DEFAULT_GOVERNANCE_FEEDBACK_TO;
  try {
    const emailEnv = getEmailEnv(platform?.env);
    emailEnabled = true;
    feedbackRecipient =
      emailEnv.GOVERNANCE_FEEDBACK_TO || DEFAULT_GOVERNANCE_FEEDBACK_TO;
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
  }

  return {
    email: locals.user!.email,
    emailEnabled,
    feedbackRecipient,
  };
};

export const actions: Actions = {
  sendFeedback: async ({ request, locals, platform }) => {
    const data = await request.formData();
    const rawSendCopy = data.get("sendCopy");
    const result = await submitGovernanceFeedback({
      reviewerEmail: locals.user?.email,
      platformEnv: platform?.env,
      payload: {
        feedbackMarkdown: data.get("feedbackMarkdown"),
        coverMessage: data.get("coverMessage") ?? "",
        summary: data.get("summary") ?? "",
        sendCopy: rawSendCopy === null ? false : rawSendCopy,
      },
    });

    if (!result.ok) {
      return fail(result.status, {
        feedbackError: result.error,
      });
    }

    return {
      feedbackSent: true,
      recipient: result.recipient,
      sentCopy: result.sentCopy,
      sentAt: result.sentAt,
    };
  },
};
