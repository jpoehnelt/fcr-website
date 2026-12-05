# Falls Creek Ranch Website

The Falls Creek Ranch community website is built with SvelteKit, Tailwind CSS, and shadcn-svelte. It runs on Cloudflare Workers.

## Project structure

```text
.
├── src/
│   ├── lib/
│   │   ├── components/
│   │   ├── data/
│   │   ├── layouts/
│   │   └── server/
│   └── routes/
├── static/
│   └── uploads/
├── .storybook/
├── svelte.config.js
├── vite.config.ts
└── wrangler.jsonc
```

Content pages are Markdown files named `+page.md` under `src/routes/`. Svelte pages and server routes use SvelteKit's standard `+page.svelte`, `+page.server.ts`, and `+server.ts` conventions.

Static files belong in `static/`. Their public URLs omit that directory name; for example, `static/uploads/document.pdf` is served at `/uploads/document.pdf`.

## Editorial publishing

Pages CMS manages homepage events, notices, and the seasonal field guide from
`src/content/editorial/`. Events and notices are stored as individual JSON files;
the four seasonal entries live in `src/content/editorial/seasons.json`.

Use `status: draft` while preparing an event or notice. Published notices appear
only between `startsAt` and `expiresAt`. Published events appear until their end
or expiry, so old entries disappear from the homepage without a code change.
Editorial preview requires a valid member session. After signing in, append
`?preview=editorial` to a branch's Cloudflare preview URL to include draft,
scheduled, and expired entries. Preview responses are private, uncached, and
excluded from search indexing. The **Validate editorial preview** action in Pages
CMS runs the same content validation and production build used by CI.

Run `pnpm content:check` before publishing. It rejects invalid dates, incomplete
links, duplicate filenames, and missing or overlapping seasonal months.

## Member directory

The protected `/members/directory/` page reads `Directory!A:K` from the same
Google spreadsheet used for member sign-in. The header row must be:

```text
lot,email,email_share,name,last,first,phone_mobile,phone_home,phone_share,address,role
```

Only rows whose role is `Resident` or `Tenant` appear. Email and phone values
leave the server only when their corresponding share flag is checked. Directory
responses are private, uncached, excluded from search indexing, and available
only to authenticated members.

## Commands

Run commands from the repository root:

| Command | Action |
| --- | --- |
| `pnpm install` | Install dependencies |
| `pnpm dev` | Start the local development server |
| `pnpm build` | Build the Cloudflare Worker application |
| `pnpm check` | Type-check Svelte and TypeScript files |
| `pnpm test` | Run server-side privacy and diagnostic tests |
| `pnpm content:check` | Validate scheduled editorial content |
| `pnpm preview` | Build and preview with Wrangler |
| `pnpm storybook` | Start Storybook on port 6006 |
| `pnpm build-storybook` | Build the component catalog |
| `pnpm deploy` | Build and deploy with Wrangler |

Copy `.dev.vars.example` to `.dev.vars` to configure local authentication and external services. Production secrets are managed in Cloudflare.

### Member maps

The Maps tab in the member area reads a single published release from a
private `fcr-member-maps` R2 bucket, bound as `MEMBER_MAPS`. It shows the
county common-property outline and surrounding OpenStreetMap layers over the
the 2025 La Plata County aerial and parcel lines, or USGS Topo, all cached by
the public WMTS at `ogc.fallscreekranch.org`. Keep bucket public access disabled. The page
shows an empty state if the bucket has no release.

It can also show layers rendered by QGIS Server from a member export of a
Mergin Maps project, styled as in QGIS desktop. The Worker proxies tiles and
legends for signed-in members; QGIS Server stays private behind a Cloudflare
Tunnel and Access. QGIS Server, Mergin Maps, and the public WMTS run in the
`jpoehnelt/k8s` repository (`argocd/manifests/gis` and `gis-public`).

Export just the approved layer geometries from QGIS as WGS 84 GeoJSON. Upload
`member-map.json` with this structure, using the selected layer name and the
contents of its exported FeatureCollection.

```json
{
  "layers": [
    {
      "id": "layer-id",
      "title": "Layer title",
      "source": "openstreetmap",
      "data": {
        "type": "FeatureCollection",
        "features": [
          {
            "type": "Feature",
            "geometry": { "type": "Point", "coordinates": [0, 0] },
            "properties": {}
          }
        ]
      }
    }
  ]
}
```

The release can contain up to 12 layers and 2 MiB. The optional `source`
field shows the matching credit for `openstreetmap` or `county-gis`. Use
geometry cleared for member sharing. Activity tracks ingested through the
Strava API belong in the activity owner's private project. The server strips feature properties before
returning the map and requires the existing member session on the page and its
data response.
