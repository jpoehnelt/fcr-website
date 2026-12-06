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

The Maps tab in the member area loads every layer from the Ranch's public WMTS
at `ogc.fallscreekranch.org`, which caches USGS and La Plata County data within
5 km of the Ranch. The map opens on the 2025 county aerial with parcel lines; USGS
Topo, 5 ft contours, and public lands are also available.

Zoomed in, the parcel lines, contours, and public lands switch to the
county's vector tiles (`/vector/county-v1/tilejson.json`), which keep full
detail at every zoom; clicking public land shows its name. A 2D/3D switch tilts
the map over USGS 3DEP 1 m terrain (`/terrain/3dep-v1/tilejson.json`). If
either TileJSON fails to load, the map falls back to the WMTS overlays or stays
in 2D.

Signed-in members also see the Ranch archive layers, which QGIS Server
renders from the Ranch's GIS archive. The map reads them from the member WMS at
`/members/ogc/`, drawing the switched-on layers in one request per tile. A
separate Cloudflare Worker on that path checks the visitor's session with this
website before forwarding fixed WMS requests; if it is unavailable, the Ranch
layers section stays hidden. QGIS Server, Mergin Maps, the member WMS gateway,
and the public WMTS run in the `jpoehnelt/k8s` repository
(`argocd/manifests/gis`, `gis-public`, and `terraform/cloudflare`).
