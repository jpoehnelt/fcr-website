/**
 * Runtime environment access for auth features.
 *
 * Secrets are provided via Cloudflare Worker secrets in production
 * (`wrangler secret put ...`) and `.dev.vars` during local development
 * (loaded through the Cloudflare platform proxy).
 *
 * Callers pass `event.platform?.env` — the raw Cloudflare env object.
 */
export interface GoogleSheetsEnv {
  /** Service account with read access to private Google Sheets. */
  GOOGLE_SERVICE_ACCOUNT_EMAIL: string;
  /** Service account private key (PEM, `\n` may be escaped). */
  GOOGLE_PRIVATE_KEY: string;
}

export interface DirectoryEnv extends GoogleSheetsEnv {
  /** Spreadsheet ID of the resident directory. */
  GOOGLE_SHEET_ID: string;
  /** Optional A1 range holding the addresses. Defaults to `emails!A:A`. */
  GOOGLE_SHEET_RANGE?: string;
}

export interface TennisCalendarEnv extends GoogleSheetsEnv {
  /** Google Calendar ID for tennis/pickleball court reservations. */
  GOOGLE_TENNIS_CALENDAR_ID: string;
}

export interface EmailEnv {
  /** Resend API key used to deliver transactional emails. */
  RESEND_API_KEY: string;
  /** From address, e.g. `Falls Creek Ranch <no-reply@fallscreekranch.org>`. */
  EMAIL_FROM: string;
  /** Optional comma-separated rollout scope for automatic gate PIN emails. */
  GATE_PIN_EMAIL_ALLOWLIST?: string;
  /** Optional destination address for governance review feedback notes. */
  GOVERNANCE_FEEDBACK_TO?: string;
}

export const DEFAULT_GOVERNANCE_FEEDBACK_TO = "secretary@fallscreekranch.org";


export interface AuthEnv extends DirectoryEnv, EmailEnv {
  /** Secret used to sign magic-link tokens and session cookies. */
  AUTH_SECRET: string;
}

/**
 * A deployment that isn't configured yet. Callers fail closed, since no
 * amount of retrying fixes a secret an admin has to set.
 *
 * `keys` names every variable at fault, not just the first, and is safe
 * to show the visitor: the names are not secrets, only the values are,
 * and surfacing them turns "it doesn't work" into a one-line fix.
 */
export class ConfigError extends Error {
  constructor(
    readonly keys: string[],
    readonly problems: string[],
  ) {
    super(`Environment not configured — ${problems.join("; ")}`);
    this.name = "ConfigError";
  }
}

/**
 * Shortest AUTH_SECRET accepted. `openssl rand -base64 32` yields 44
 * characters and `-hex 16` yields 32, so this admits the documented
 * generators while rejecting a hand-typed passphrase.
 */
const MIN_AUTH_SECRET_LENGTH = 32;

const GOOGLE_SHEETS_REQUIRED_KEYS = [
  "GOOGLE_SERVICE_ACCOUNT_EMAIL",
  "GOOGLE_PRIVATE_KEY",
] as const;

const DIRECTORY_REQUIRED_KEYS = [
  ...GOOGLE_SHEETS_REQUIRED_KEYS,
  "GOOGLE_SHEET_ID",
] as const;

export const DEFAULT_TENNIS_CALENDAR_ID =
  "c_8ebd77704e859a7473f0e62259820f9720106233a4a0a75e9e376ac5c94ef5c9@group.calendar.google.com";

const TENNIS_CALENDAR_REQUIRED_KEYS = [
  ...GOOGLE_SHEETS_REQUIRED_KEYS,
] as const;

const TENNIS_CALENDAR_OPTIONAL_KEYS = [
  "GOOGLE_TENNIS_CALENDAR_ID",
] as const;


const EMAIL_REQUIRED_KEYS = ["RESEND_API_KEY", "EMAIL_FROM"] as const;
const EMAIL_OPTIONAL_KEYS = [
  "GATE_PIN_EMAIL_ALLOWLIST",
  "GOVERNANCE_FEEDBACK_TO",
] as const;

const AUTH_REQUIRED_KEYS = [
  "AUTH_SECRET",
  ...DIRECTORY_REQUIRED_KEYS,
  ...EMAIL_REQUIRED_KEYS,
] as const;

/**
 * Absent is fine, but a value that *is* set has to survive into the
 * returned env — otherwise configuring it would silently do nothing.
 */
const DIRECTORY_OPTIONAL_KEYS = ["GOOGLE_SHEET_RANGE"] as const;
const AUTH_OPTIONAL_KEYS = [
  ...DIRECTORY_OPTIONAL_KEYS,
  ...EMAIL_OPTIONAL_KEYS,
] as const;

function collectStringEnvironment(
  platformEnv: Record<string, unknown> | undefined,
  requiredKeys: readonly string[],
  optionalKeys: readonly string[] = [],
): {
  env: Record<string, string>;
  keys: string[];
  problems: string[];
  fault: (key: string, problem: string) => void;
} {
  const raw = platformEnv ?? {};
  const env: Record<string, string> = {};

  // Every problem is collected rather than thrown on the first, so one
  // look tells an admin everything to fix instead of one round per key.
  const keys: string[] = [];
  const problems: string[] = [];
  const fault = (key: string, problem: string) => {
    keys.push(key);
    problems.push(`${key} ${problem}`);
  };

  for (const key of requiredKeys) {
    const value = raw[key];
    if (value === undefined || value === null || value === "") {
      fault(key, "is not set");
      continue;
    }
    if (typeof value !== "string") {
      fault(key, "is not a string");
      continue;
    }
    // Trimmed because pasting into a dashboard field commonly picks up a
    // trailing newline, which would silently change a secret.
    const trimmed = value.trim();
    if (!trimmed) {
      fault(key, "is blank");
      continue;
    }
    env[key] = trimmed;
  }

  for (const key of optionalKeys) {
    const value = raw[key];
    if (value === undefined || value === null || value === "") continue;
    if (typeof value !== "string") {
      fault(key, "is not a string");
      continue;
    }
    const trimmed = value.trim();
    if (trimmed) env[key] = trimmed;
  }

  return { env, keys, problems, fault };
}

export function getGoogleSheetsEnv(
  platformEnv: Record<string, unknown> | undefined,
): GoogleSheetsEnv {
  const { env, keys, problems } = collectStringEnvironment(
    platformEnv,
    GOOGLE_SHEETS_REQUIRED_KEYS,
  );
  if (keys.length) {
    throw new ConfigError(keys, problems);
  }
  return {
    GOOGLE_SERVICE_ACCOUNT_EMAIL: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    GOOGLE_PRIVATE_KEY: env.GOOGLE_PRIVATE_KEY,
  };
}

/** Validates only the bindings required to read the directory Sheet. */
export function getDirectoryEnv(
  platformEnv: Record<string, unknown> | undefined,
): DirectoryEnv {
  const { env, keys, problems } = collectStringEnvironment(
    platformEnv,
    DIRECTORY_REQUIRED_KEYS,
    DIRECTORY_OPTIONAL_KEYS,
  );
  if (keys.length) {
    throw new ConfigError(keys, problems);
  }
  return {
    GOOGLE_SERVICE_ACCOUNT_EMAIL: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    GOOGLE_PRIVATE_KEY: env.GOOGLE_PRIVATE_KEY,
    GOOGLE_SHEET_ID: env.GOOGLE_SHEET_ID,
    ...(env.GOOGLE_SHEET_RANGE
      ? { GOOGLE_SHEET_RANGE: env.GOOGLE_SHEET_RANGE }
      : {}),
  };
}

/** Validates only the bindings required to manage tennis/pickleball reservations. */
export function getTennisCalendarEnv(
  platformEnv: Record<string, unknown> | undefined,
): TennisCalendarEnv {
  const { env, keys, problems } = collectStringEnvironment(
    platformEnv,
    TENNIS_CALENDAR_REQUIRED_KEYS,
    TENNIS_CALENDAR_OPTIONAL_KEYS,
  );
  if (keys.length) {
    throw new ConfigError(keys, problems);
  }
  return {
    GOOGLE_SERVICE_ACCOUNT_EMAIL: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    GOOGLE_PRIVATE_KEY: env.GOOGLE_PRIVATE_KEY,
    GOOGLE_TENNIS_CALENDAR_ID:
      env.GOOGLE_TENNIS_CALENDAR_ID || DEFAULT_TENNIS_CALENDAR_ID,
  };
}

/** Validates only the bindings required to deliver transactional email. */
export function getEmailEnv(
  platformEnv: Record<string, unknown> | undefined,
): EmailEnv {
  const { env, keys, problems } = collectStringEnvironment(
    platformEnv,
    EMAIL_REQUIRED_KEYS,
    EMAIL_OPTIONAL_KEYS,
  );
  if (keys.length) {
    throw new ConfigError(keys, problems);
  }
  return {
    RESEND_API_KEY: env.RESEND_API_KEY,
    EMAIL_FROM: env.EMAIL_FROM,
    ...(env.GATE_PIN_EMAIL_ALLOWLIST
      ? { GATE_PIN_EMAIL_ALLOWLIST: env.GATE_PIN_EMAIL_ALLOWLIST }
      : {}),
    ...(env.GOVERNANCE_FEEDBACK_TO
      ? { GOVERNANCE_FEEDBACK_TO: env.GOVERNANCE_FEEDBACK_TO }
      : {}),
  };
}

/**
 * Validates and returns auth env from the Cloudflare platform env object.
 * Pass `event.platform?.env ?? {}`.
 */
export function getAuthEnv(
  platformEnv: Record<string, unknown> | undefined,
): AuthEnv {
  const { env, keys, problems, fault } = collectStringEnvironment(
    platformEnv,
    AUTH_REQUIRED_KEYS,
    AUTH_OPTIONAL_KEYS,
  );

  // A short secret still produces valid HMACs — just guessable ones, which
  // would make session cookies and magic links forgeable. Fail loudly
  // rather than accept a weak key.
  if (
    env.AUTH_SECRET !== undefined &&
    env.AUTH_SECRET.length < MIN_AUTH_SECRET_LENGTH
  ) {
    fault(
      "AUTH_SECRET",
      `is shorter than ${MIN_AUTH_SECRET_LENGTH} characters (generate one with \`openssl rand -base64 32\`)`,
    );
  }

  if (keys.length) {
    throw new ConfigError(keys, problems);
  }

  return {
    AUTH_SECRET: env.AUTH_SECRET,
    GOOGLE_SERVICE_ACCOUNT_EMAIL: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    GOOGLE_PRIVATE_KEY: env.GOOGLE_PRIVATE_KEY,
    GOOGLE_SHEET_ID: env.GOOGLE_SHEET_ID,
    ...(env.GOOGLE_SHEET_RANGE
      ? { GOOGLE_SHEET_RANGE: env.GOOGLE_SHEET_RANGE }
      : {}),
    RESEND_API_KEY: env.RESEND_API_KEY,
    EMAIL_FROM: env.EMAIL_FROM,
    ...(env.GATE_PIN_EMAIL_ALLOWLIST
      ? { GATE_PIN_EMAIL_ALLOWLIST: env.GATE_PIN_EMAIL_ALLOWLIST }
      : {}),
    ...(env.GOVERNANCE_FEEDBACK_TO
      ? { GOVERNANCE_FEEDBACK_TO: env.GOVERNANCE_FEEDBACK_TO }
      : {}),
  };
}
