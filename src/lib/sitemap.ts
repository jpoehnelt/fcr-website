export const SITE_ORIGIN = "https://fallscreekranch.org";

const NON_PUBLIC_PREFIXES = ["/login", "/members", "/api"] as const;

function isNonPublicPath(pathname: string): boolean {
  return NON_PUBLIC_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Normalizes a pathname to SvelteKit's canonical form (no trailing slash
 * except for the root path `/`).
 */
export function normalizePublicPath(pathname: string): string {
  const trimmed = pathname.trim();
  if (!trimmed || trimmed === "/") return "/";
  const withLeadingSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  const withoutTrailingSlash = withLeadingSlash.replace(/\/+$/, "");
  return withoutTrailingSlash || "/";
}

/**
 * Returns the absolute canonical URL for a public route, or `null` for
 * authenticated, login, or API routes.
 */
export function canonicalUrlFor(
  pathname: string,
  origin: string = SITE_ORIGIN,
): string | null {
  const normalized = normalizePublicPath(pathname);
  if (isNonPublicPath(normalized)) return null;
  const base = origin.replace(/\/+$/, "");
  return normalized === "/" ? `${base}/` : `${base}${normalized}`;
}

/**
 * Maps a SvelteKit route file path (e.g. `/src/routes/governance/governing-documents/+page.md`)
 * to its public canonical path, or `null` if the route is private, non-page, or dynamic.
 */
export function routeFileToPath(routeFile: string): string | null {
  const match = routeFile.match(
    /^(?:\/)?src\/routes((?:\/[^/]+)*)\/\+page\.(?:md|svelte)$/,
  );
  if (!match) return null;

  const rawSegments = match[1].split("/").filter(Boolean);
  const segments: string[] = [];
  for (const segment of rawSegments) {
    // Skip dynamic parameter segments since they require concrete values.
    if (segment.includes("[") || segment.includes("]")) return null;
    // SvelteKit route groups like `(public)` do not appear in the URL.
    if (segment.startsWith("(") && segment.endsWith(")")) continue;
    segments.push(segment);
  }

  const pathname = segments.length === 0 ? "/" : `/${segments.join("/")}`;
  if (isNonPublicPath(pathname)) return null;
  return pathname;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/**
 * Builds a deterministic XML sitemap for the given public paths.
 */
export function buildSitemapXml(
  paths: Iterable<string>,
  origin: string = SITE_ORIGIN,
): string {
  const uniqueUrls = new Set<string>();
  for (const path of paths) {
    const url = canonicalUrlFor(path, origin);
    if (url) uniqueUrls.add(url);
  }

  const rootUrl = `${origin.replace(/\/+$/, "")}/`;
  const sortedUrls = [...uniqueUrls].sort((a, b) => {
    if (a === rootUrl) return -1;
    if (b === rootUrl) return 1;
    return a.localeCompare(b, "en");
  });

  const entries = sortedUrls
    .map((url) => `  <url>\n    <loc>${escapeXml(url)}</loc>\n  </url>`)
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}
