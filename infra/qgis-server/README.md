# QGIS Server for member maps

The member Maps page (`/members/maps/`) can show a layer rendered by QGIS Server
from a Mergin Maps project, styled exactly as in QGIS desktop.

```text
QGIS desktop / Mergin Maps app
        │ sync
        ▼
Mergin Maps project ──► mergin-sync ──► ./data ──► qgis-server ──► cloudflared
                                                                       │ Cloudflare Tunnel
                                                                       ▼
                                          Cloudflare Access (service token only)
                                                                       │
Member's browser ──► /members/maps/tiles/{layer}/{z}/{x}/{y}.png ──► Worker ───┘
                     /members/maps/legend/{layer}.png       (fixed WMS GetMap,
                     (signed-in members only)                GetLegendGraphic)
```

- QGIS Server publishes no ports. It is reachable only through the tunnel, and
  Cloudflare Access admits only requests carrying the Worker's service token.
- The browser never talks to QGIS Server. It requests XYZ tiles and legend
  images from the Worker, which checks the member session and sends one fixed
  WMS `GetMap` or `GetLegendGraphic` request for one approved layer. GetFeatureInfo, GetCapabilities, other layers, and WFS
  are never requested on a member's behalf, and QGIS error bodies are not
  forwarded.
- Tiles are `Cache-Control: private, max-age=300`: a member's browser may reuse
  them briefly; shared caches may not store them.

## 1. Prepare the QGIS project

1. In QGIS desktop with the Mergin Maps plugin, create or open the project and
   sync it to Mergin Maps. Name the project file after its folder, for example
   `fcr-maps/fcr-maps.qgz`.
2. In **Project > Properties > QGIS Server**:
   - Under **WMS**, enable the service capabilities and publish only layers
     cleared for members. Use **Exclude layers** for anything else.
   - Leave **WFS**, **WCS**, and **OGC API** layers unpublished. The site only
     needs WMS images.
   - If CRS restrictions are on, include `EPSG:3857`.
3. Note the WMS names of the layers to show (the layer name, or its short name
   when one is set). They become `QGIS_SERVER_LAYERS`.

Layer attributes are not exposed by the Worker, but rendered labels are part of
the image. Do not label features with private information.

## 2. Create a read-only Mergin Maps account

Create a dedicated Mergin Maps user and give it **reader** access to this
project only. Its username and password go in `.env`. The sync container
downloads the project once, then pulls changes every 15 minutes.

## 3. Create the Cloudflare Tunnel and Access policy

In Cloudflare Zero Trust:

1. Create a **Cloudflare Tunnel** of type `cloudflared` and copy its token into
   `TUNNEL_TOKEN` in `.env`.
2. Add a public hostname to the tunnel, for example `qgis.fallscreekranch.org`,
   routed to the service `http://qgis-server:80`.
3. Create an Access **service token**. Keep its client ID and client secret for
   the Worker.
4. Create a self-hosted **Access application** for that hostname with a single
   policy whose action is **Service Auth** and which includes only that service
   token. Requests without the token get an Access login redirect, which the
   Worker treats as an error.

## 4. Run the stack

On any Linux host with Docker (about 2 GB RAM; the QGIS Server image is about
3 GB):

```bash
cd infra/qgis-server
cp .env.example .env   # then fill in the values
docker compose up -d --build
docker compose logs -f mergin-sync
```

Check the server through Access from any machine:

```bash
curl -H "CF-Access-Client-Id: $ID" -H "CF-Access-Client-Secret: $SECRET" \
  "https://qgis.fallscreekranch.org/ogc/fcr-maps/fcr-maps.qgz?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities"
```

## 5. Configure the Worker

Set these as Cloudflare Workers secrets with `wrangler secret put <NAME>`:

| Name | Example |
| --- | --- |
| `QGIS_SERVER_URL` | `https://qgis.fallscreekranch.org/ogc/fcr-maps/fcr-maps.qgz` |
| `QGIS_SERVER_LAYERS` | `Common property,Trails` (WMS names, comma-separated, drawn first to last) |
| `QGIS_ACCESS_CLIENT_ID` | Access service token client ID |
| `QGIS_ACCESS_CLIENT_SECRET` | Access service token client secret |

Once `QGIS_SERVER_URL` and `QGIS_SERVER_LAYERS` are set, the Maps page lists
each layer with its own toggle and its QGIS legend. Tiles are available from zoom 10 to 19.

For local development, run only QGIS Server and point `.dev.vars` at it.
Plain `http` is accepted only for `localhost`:

```bash
docker run -d -p 8010:80 -v "$PWD/data:/io/data:ro" qgis/qgis-server:ltr
```

```text
QGIS_SERVER_URL="http://localhost:8010/ogc/fcr-maps/fcr-maps.qgz"
QGIS_SERVER_LAYERS="Common property,Trails"
```

## Troubleshooting

- **Blank QGIS layer:** the Worker logs `QGIS Server returned …`. A `302` means
  Access rejected the service token. `text/xml` means QGIS returned a WMS
  exception, usually a layer name in `QGIS_SERVER_LAYERS` that the project does
  not publish.
- **`socket() [::]:80 failed (97: Address family not supported)`:** the image's
  Nginx also listens on IPv6. On hosts with IPv6 disabled, mount a copy of
  `/etc/nginx/nginx.conf` from the image without the `listen [::]:80` line.
- **Edits not showing:** check `docker compose logs mergin-sync`. QGIS Server
  reloads a project after its file changes on disk.
