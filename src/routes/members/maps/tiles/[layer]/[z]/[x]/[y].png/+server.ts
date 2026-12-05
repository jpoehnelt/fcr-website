import { error } from "@sveltejs/kit";
import { parseLayer, parseTile, qgisConfig, qgisTile } from "$lib/server/qgis";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ locals, params, platform }) => {
  // hooks.server.ts guards /members, but each handler rechecks the session.
  if (!locals.user) error(401, "Sign in to view Ranch maps.");
  const config = qgisConfig(platform?.env);
  return qgisTile(config, parseLayer(config, params.layer), parseTile(params.z, params.x, params.y));
};
