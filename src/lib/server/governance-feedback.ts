import { z } from "zod";
import { sendGovernanceFeedbackEmail } from "./email.ts";
import {
  ConfigError,
  DEFAULT_GOVERNANCE_FEEDBACK_TO,
  getEmailEnv,
  type EmailEnv,
} from "./env.ts";

export const GOVERNANCE_FEEDBACK_THROTTLE_MS = 60_000;
const MAX_TRACKED_SUBMITTERS = 1_000;

const recentSubmissions = new Map<string, number>();

export const governanceFeedbackSchema = z
  .object({
    feedbackMarkdown: z
      .string()
      .trim()
      .max(50_000, "Compiled notes exceed the 50,000-character limit.")
      .optional()
      .default(""),
    coverMessage: z
      .string()
      .trim()
      .max(4_000, "Cover message must be 4,000 characters or fewer.")
      .optional()
      .default(""),
    summary: z
      .string()
      .trim()
      .max(300, "Summary must be 300 characters or fewer.")
      .optional()
      .default(""),
    sendCopy: z
      .union([z.boolean(), z.enum(["on", "true", "false", ""])])
      .optional()
      .transform((value) => value === true || value === "on" || value === "true"),
  })
  .superRefine((data, ctx) => {
    if (data.feedbackMarkdown.length < 10 && data.coverMessage.length < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Add a message or at least one comment or suggested edit before sending.",
      });
    }
  });

export type GovernanceFeedbackResult =
  | {
      ok: true;
      recipient: string;
      sentCopy: boolean;
      sentAt: string;
    }
  | {
      ok: false;
      status: 401 | 422 | 429 | 502 | 503;
      error: string;
    };

export interface SubmitGovernanceFeedbackOptions {
  reviewerEmail: string | null | undefined;
  platformEnv: Record<string, unknown> | undefined;
  payload: {
    feedbackMarkdown: unknown;
    coverMessage?: unknown;
    summary?: unknown;
    sendCopy?: unknown;
  };
  sendEmail?: (
    env: EmailEnv,
    input: Parameters<typeof sendGovernanceFeedbackEmail>[1],
  ) => Promise<void>;
  now?: () => number;
  throttleMap?: Map<string, number>;
}

/**
 * Validates, throttles, and emails a member's governance review notes to the
 * Board via Resend.
 */
export async function submitGovernanceFeedback(
  options: SubmitGovernanceFeedbackOptions,
): Promise<GovernanceFeedbackResult> {
  const reviewerEmail = options.reviewerEmail?.trim();
  if (!reviewerEmail) {
    return {
      ok: false,
      status: 401,
      error: "Please sign in as a Falls Creek Ranch member to send review notes.",
    };
  }

  const parsed = governanceFeedbackSchema.safeParse(options.payload);
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error:
        parsed.error.issues[0]?.message ??
        "Review notes could not be validated. Please check your submission.",
    };
  }

  let env: EmailEnv;
  try {
    env = getEmailEnv(options.platformEnv);
  } catch (error) {
    if (error instanceof ConfigError) {
      return {
        ok: false,
        status: 503,
        error:
          "Email sending isn't configured on this deployment yet. Use Copy text or Download text to share your feedback.",
      };
    }
    throw error;
  }

  const throttleMap = options.throttleMap ?? recentSubmissions;
  const nowFn = options.now ?? (() => Date.now());
  const nowMs = nowFn();
  const normalizedKey = reviewerEmail.toLowerCase();

  for (const [key, timestamp] of throttleMap) {
    if (nowMs - timestamp >= GOVERNANCE_FEEDBACK_THROTTLE_MS) {
      throttleMap.delete(key);
    }
  }

  const previousMs = throttleMap.get(normalizedKey);
  if (
    previousMs !== undefined &&
    nowMs - previousMs < GOVERNANCE_FEEDBACK_THROTTLE_MS
  ) {
    return {
      ok: false,
      status: 429,
      error:
        "You already sent review notes a moment ago. Please wait a minute before sending again.",
    };
  }

  const recipient =
    env.GOVERNANCE_FEEDBACK_TO || DEFAULT_GOVERNANCE_FEEDBACK_TO;
  const sender = options.sendEmail ?? sendGovernanceFeedbackEmail;

  try {
    await sender(env, {
      recipient,
      reviewerEmail,
      summary: parsed.data.summary,
      coverMessage: parsed.data.coverMessage,
      feedbackMarkdown: parsed.data.feedbackMarkdown,
      sendCopy: parsed.data.sendCopy,
    });
  } catch (error) {
    console.error(
      `Governance feedback email from ${reviewerEmail} failed:`,
      error instanceof Error ? error.message : error,
    );
    return {
      ok: false,
      status: 502,
      error:
        "The email service failed to deliver your feedback. Your edits and comments are still saved in this browser — please try again or use Copy text / Download text.",
    };
  }

  if (throttleMap.size >= MAX_TRACKED_SUBMITTERS) {
    throttleMap.clear();
  }
  throttleMap.set(normalizedKey, nowMs);

  return {
    ok: true,
    recipient,
    sentCopy: parsed.data.sendCopy,
    sentAt: new Date(nowMs).toISOString(),
  };
}
