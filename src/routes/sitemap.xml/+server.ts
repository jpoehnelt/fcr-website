import type { RequestHandler } from "./$types";
import { buildSitemapXml, routeFileToPath } from "$lib/sitemap";

export const prerender = true;

const pageModules = import.meta.glob("/src/routes/**/+page.{md,svelte}");

export const GET: RequestHandler = () => {
  const paths = Object.keys(pageModules)
    .map((file) => routeFileToPath(file))
    .filter((path): path is string => path !== null);

  return new Response(buildSitemapXml(paths), {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
};
