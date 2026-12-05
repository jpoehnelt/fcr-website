/// <reference types="@cloudflare/workers-types" />
/// <reference types="@sveltejs/adapter-cloudflare" />

import type { MemberMapStore } from "./lib/server/member-map";
import type { SnapshotArchiveStore } from "./lib/server/snapshot-store";

declare global {
  namespace App {
    interface Locals {
      /** Authenticated member, set by hooks.server.ts when a valid session cookie exists. */
      user?: { email: string };
    }
    interface Platform {
      env: {
        AUTH_SECRET?: string;
        RESEND_API_KEY?: string;
        GOOGLE_SERVICE_ACCOUNT_EMAIL?: string;
        GOOGLE_PRIVATE_KEY?: string;
        GOOGLE_SHEET_ID?: string;
        GOOGLE_SHEET_RANGE?: string;
        UNIFI_API_KEY?: string;
        UNIFI_SITE_ID?: string;
        UNIFI_HOST?: string;
        UNIFI_PROTECT_API_KEY?: string;
        SPILLWAY_SNAPSHOTS?: SnapshotArchiveStore;
        MEMBER_MAPS?: MemberMapStore;
        QGIS_SERVER_URL?: string;
        QGIS_SERVER_LAYERS?: string;
        QGIS_ACCESS_CLIENT_ID?: string;
        QGIS_ACCESS_CLIENT_SECRET?: string;
        [key: string]: unknown;
      };
    }
  }
}

export {};
