import { memberOgc } from "$lib/server/member-ogc";
import type { RequestHandler } from "./$types";

export const trailingSlash = "always";

export const GET: RequestHandler = ({ locals, platform, request, url }) => memberOgc({
  signedIn: Boolean(locals.user),
  method: request.method,
  search: url.search,
  token: platform?.env.MEMBER_OGC_ORIGIN_TOKEN,
  caches: typeof caches === "undefined" ? undefined : caches,
  waitUntil: platform ? (work) => platform.context.waitUntil(work) : undefined,
});

export const HEAD = GET;
