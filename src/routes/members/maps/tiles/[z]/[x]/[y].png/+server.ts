import { error } from "@sveltejs/kit";
import { parseTile, qgisConfig, qgisTile } from "$lib/server/qgis";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ locals, params, platform }) => {
  // hooks.server.ts guards /members, but each handler rechecks the session.
  if (!locals.user) error(401, "Sign in to view Ranch maps.");
  return qgisTile(qgisConfig(platform?.env), parseTile(params.z, params.x, params.y));
};
