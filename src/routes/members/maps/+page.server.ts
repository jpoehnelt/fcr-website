import { redirect } from "@sveltejs/kit";
import { qgisConfig } from "$lib/server/qgis";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, platform, setHeaders }) => {
  if (!locals.user) redirect(302, "/login/?error=required");

  setHeaders({
    "cache-control": "private, no-store",
    "x-robots-tag": "noindex, nofollow",
  });

  return {
    email: locals.user.email,
    // Only the approved layer names reach the page; the QGIS Server address
    // and credentials stay on the server.
    qgisLayers: qgisConfig(platform?.env)?.layers ?? [],
  };
};
