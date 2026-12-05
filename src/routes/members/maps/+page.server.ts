import { redirect } from "@sveltejs/kit";
import { readMemberMap } from "$lib/server/member-map";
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
    publication: await readMemberMap(platform?.env.MEMBER_MAPS),
    // Only a flag reaches the page; the QGIS Server address and credentials stay on the server.
    qgisTiles: qgisConfig(platform?.env) !== null,
  };
};
