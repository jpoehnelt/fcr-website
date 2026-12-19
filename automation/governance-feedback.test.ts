import assert from "node:assert/strict";
import test from "node:test";
import { sendGovernanceFeedbackEmail } from "../src/lib/server/email.ts";
import { DEFAULT_GOVERNANCE_FEEDBACK_TO } from "../src/lib/server/env.ts";
import { submitGovernanceFeedback } from "../src/lib/server/governance-feedback.ts";

const configuredEnv = {
  RESEND_API_KEY: "re_test_key",
  EMAIL_FROM: "Falls Creek Ranch <no-reply@fallscreekranch.org>",
};

const validPayload = {
  feedbackMarkdown:
    "# FCR Proposed 2026 Governance Review Notes\n\n- **Reviewer:** resident@fallscreekranch.org\n\n## Collection Policy\n- Note on second notice timing.",
  coverMessage: "Please review before Tuesday's board meeting.",
  summary: "0 suggested edit(s), 1 note(s) across 1 document(s)",
  sendCopy: "on",
};

test("submitGovernanceFeedback rejects unauthenticated callers with 401", async () => {
  const result = await submitGovernanceFeedback({
    reviewerEmail: null,
    platformEnv: configuredEnv,
    payload: validPayload,
    throttleMap: new Map(),
  });

  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 401);
  }
});

test("submitGovernanceFeedback rejects empty notes with 422", async () => {
  const result = await submitGovernanceFeedback({
    reviewerEmail: "resident@fallscreekranch.org",
    platformEnv: configuredEnv,
    payload: {
      feedbackMarkdown: "   ",
      coverMessage: "",
      summary: "",
      sendCopy: false,
    },
    throttleMap: new Map(),
  });

  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 422);
  }
});

test("submitGovernanceFeedback returns 503 when email configuration is missing", async () => {
  const result = await submitGovernanceFeedback({
    reviewerEmail: "resident@fallscreekranch.org",
    platformEnv: {},
    payload: validPayload,
    throttleMap: new Map(),
  });

  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 503);
    assert.match(result.error, /Copy text/);
  }
});

test("submitGovernanceFeedback throttles duplicate submissions per reviewer within 60s", async () => {
  const throttleMap = new Map<string, number>();
  let currentNow = 1_700_000_000_000;
  let calls = 0;

  const first = await submitGovernanceFeedback({
    reviewerEmail: "Resident@FallsCreekRanch.org",
    platformEnv: configuredEnv,
    payload: validPayload,
    throttleMap,
    now: () => currentNow,
    sendEmail: async () => {
      calls++;
    },
  });
  assert.equal(first.ok, true);
  assert.equal(calls, 1);

  currentNow += 15_000;
  const second = await submitGovernanceFeedback({
    reviewerEmail: "resident@fallscreekranch.org",
    platformEnv: configuredEnv,
    payload: validPayload,
    throttleMap,
    now: () => currentNow,
    sendEmail: async () => {
      calls++;
    },
  });
  assert.equal(second.ok, false);
  if (!second.ok) {
    assert.equal(second.status, 429);
  }
  assert.equal(calls, 1);

  currentNow += 60_000;
  const third = await submitGovernanceFeedback({
    reviewerEmail: "resident@fallscreekranch.org",
    platformEnv: configuredEnv,
    payload: validPayload,
    throttleMap,
    now: () => currentNow,
    sendEmail: async () => {
      calls++;
    },
  });
  assert.equal(third.ok, true);
  assert.equal(calls, 2);
});

test("submitGovernanceFeedback passes default recipient, reply_to, and optional cc", async () => {
  const sentEmails: Array<{
    recipient: string;
    reviewerEmail: string;
    sendCopy: boolean;
  }> = [];

  const withCopy = await submitGovernanceFeedback({
    reviewerEmail: "member@fallscreekranch.org",
    platformEnv: configuredEnv,
    payload: validPayload,
    throttleMap: new Map(),
    sendEmail: async (_env, input) => {
      sentEmails.push({
        recipient: input.recipient,
        reviewerEmail: input.reviewerEmail,
        sendCopy: input.sendCopy,
      });
    },
  });

  assert.equal(withCopy.ok, true);
  if (withCopy.ok) {
    assert.equal(withCopy.recipient, DEFAULT_GOVERNANCE_FEEDBACK_TO);
    assert.equal(withCopy.sentCopy, true);
  }
  assert.deepEqual(sentEmails, [
    {
      recipient: "secretary@fallscreekranch.org",
      reviewerEmail: "member@fallscreekranch.org",
      sendCopy: true,
    },
  ]);

  const overrideWithoutCopy = await submitGovernanceFeedback({
    reviewerEmail: "member@fallscreekranch.org",
    platformEnv: {
      ...configuredEnv,
      GOVERNANCE_FEEDBACK_TO: "policies@fallscreekranch.org",
    },
    payload: { ...validPayload, sendCopy: false },
    throttleMap: new Map(),
    sendEmail: async (_env, input) => {
      sentEmails.push({
        recipient: input.recipient,
        reviewerEmail: input.reviewerEmail,
        sendCopy: input.sendCopy,
      });
    },
  });

  assert.equal(overrideWithoutCopy.ok, true);
  if (overrideWithoutCopy.ok) {
    assert.equal(overrideWithoutCopy.recipient, "policies@fallscreekranch.org");
    assert.equal(overrideWithoutCopy.sentCopy, false);
  }
});

test("submitGovernanceFeedback returns 502 without recording throttle when upstream email fails", async () => {
  const throttleMap = new Map<string, number>();

  const failed = await submitGovernanceFeedback({
    reviewerEmail: "member@fallscreekranch.org",
    platformEnv: configuredEnv,
    payload: validPayload,
    throttleMap,
    sendEmail: async () => {
      throw new Error("Resend 503");
    },
  });

  assert.equal(failed.ok, false);
  if (!failed.ok) {
    assert.equal(failed.status, 502);
  }
  assert.equal(throttleMap.size, 0);
});

test("sendGovernanceFeedbackEmail escapes HTML and omits cc when sendCopy is false", async () => {
  const requests: Array<Record<string, unknown>> = [];
  const prevFetch = globalThis.fetch;
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    requests.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
    return new Response(JSON.stringify({ id: "email_123" }), { status: 200 });
  }) as typeof fetch;

  try {
    await sendGovernanceFeedbackEmail(configuredEnv, {
      recipient: "secretary@fallscreekranch.org",
      reviewerEmail: "member@fallscreekranch.org",
      summary: "1 edit(s), 0 note(s)",
      coverMessage: "Hello <script>alert(1)</script> & Board",
      feedbackMarkdown: "## Test\n<img src=x onerror=alert(1)>",
      sendCopy: true,
    });

    await sendGovernanceFeedbackEmail(configuredEnv, {
      recipient: "secretary@fallscreekranch.org",
      reviewerEmail: "member@fallscreekranch.org",
      feedbackMarkdown: "## Second test",
      sendCopy: false,
    });

    assert.equal(requests.length, 2);
    assert.deepEqual(requests[0].to, ["secretary@fallscreekranch.org"]);
    assert.equal(requests[0].reply_to, "member@fallscreekranch.org");
    assert.deepEqual(requests[0].cc, ["member@fallscreekranch.org"]);
    assert.ok(!String(requests[0].html).includes("<script>"));
    assert.ok(!String(requests[0].html).includes("<img"));
    assert.ok(String(requests[0].html).includes("&lt;script&gt;alert(1)&lt;/script&gt; &amp; Board"));

    assert.equal(requests[1].cc, undefined);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test("submitGovernanceFeedback accepts a general message without clause items and omits empty pre block", async () => {
  const requests: Array<Record<string, unknown>> = [];
  const prevFetch = globalThis.fetch;
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    requests.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
    return new Response(JSON.stringify({ id: "email_456" }), { status: 200 });
  }) as typeof fetch;

  try {
    const result = await submitGovernanceFeedback({
      reviewerEmail: "member@fallscreekranch.org",
      platformEnv: configuredEnv,
      payload: {
        feedbackMarkdown: "",
        coverMessage: "Looks good overall, one question on timing.",
        summary: "General feedback",
        sendCopy: false,
      },
      throttleMap: new Map(),
    });

    assert.equal(result.ok, true);
    assert.equal(requests.length, 1);
    assert.ok(!String(requests[0].html).includes("<pre"));
    assert.ok(!String(requests[0].text).includes("---"));
    assert.ok(String(requests[0].html).includes("Looks good overall, one question on timing."));
  } finally {
    globalThis.fetch = prevFetch;
  }
});
