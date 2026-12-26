import type { RequestHandler } from "./$types";

// Legacy Astro sitemap path; keep a permanent redirect so previously submitted
// Search Console entries and crawlers land on the active sitemap.
export const GET: RequestHandler = () =>
  new Response(null, {
    status: 301,
    headers: {
      location: "/sitemap.xml",
      "cache-control": "public, max-age=3600",
    },
  });
