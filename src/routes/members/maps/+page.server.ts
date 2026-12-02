import { redirect } from "@sveltejs/kit";
import { readMemberMap } from "$lib/server/member-map";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, platform, setHeaders }) => {
  if (!locals.user) redirect(302, "/login/?error=required");

  setHeaders({
    "cache-control": "private, no-store",
    "x-robots-tag": "noindex, nofollow",
  });

  return { email: locals.user.email, publication: await readMemberMap(platform?.env.MEMBER_MAPS) };
};
