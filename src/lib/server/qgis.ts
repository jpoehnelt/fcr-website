/**
 * Member map tiles rendered by QGIS Server.
 *
 * The browser asks for `/members/maps/tiles/{layer}/{z}/{x}/{y}.png` and
 * `/members/maps/legend/{layer}.png`, where `{layer}` is a position in the
 * approved `QGIS_SERVER_LAYERS` list. This module turns those into fixed WMS
 * GetMap and GetLegendGraphic requests. Clients never choose the service,
 * request type, layer names, or other WMS parameters, so they cannot reach
 * GetFeatureInfo, GetCapabilities, or layers that were not approved for members.
 *
 * QGIS Server stays private behind a Cloudflare Tunnel protected by Cloudflare
 * Access. The Worker authenticates with an Access service token.
 */

export type QgisEnv = {
  QGIS_SERVER_URL?: unknown;
  QGIS_SERVER_LAYERS?: unknown;
  QGIS_ACCESS_CLIENT_ID?: unknown;
  QGIS_ACCESS_CLIENT_SECRET?: unknown;
};

export type QgisConfig = {
  endpoint: URL;
  layers: string[];
  accessClientId?: string;
  accessClientSecret?: string;
};

export const QGIS_MIN_ZOOM = 10;
export const QGIS_MAX_ZOOM = 19;
// Tiles are drawn at twice the displayed size so labels stay sharp on
// high-density screens; the map shows them at 256 CSS pixels.
const TILE_PIXELS = 512;
const TILE_DPI = 192;
const EARTH_HALF_CIRCUMFERENCE = 20037508.342789244;
const layerName = /^[\p{L}\p{N} _.-]{1,100}$/u;

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** Returns the tile configuration, or null while QGIS Server is not set up. */
export function qgisConfig(env: QgisEnv | undefined): QgisConfig | null {
  const url = text(env?.QGIS_SERVER_URL);
  const layers = text(env?.QGIS_SERVER_LAYERS).split(",").map((layer) => layer.trim()).filter(Boolean);
  if (!url || !layers.length) return null;

  let endpoint: URL;
  try {
    endpoint = new URL(url);
  } catch {
    console.error("QGIS_SERVER_URL is not a valid URL");
    return null;
  }
  // Plain http is accepted only for a QGIS Server container on this machine.
  const local = endpoint.protocol === "http:" && ["localhost", "127.0.0.1"].includes(endpoint.hostname);
  if ((endpoint.protocol !== "https:" && !local) || endpoint.search || endpoint.hash) {
    console.error("QGIS_SERVER_URL must be an https URL without a query string");
    return null;
  }
  if (!layers.every((layer) => layerName.test(layer))) {
    console.error("QGIS_SERVER_LAYERS contains an invalid layer name");
    return null;
  }

  const accessClientId = text(env?.QGIS_ACCESS_CLIENT_ID);
  const accessClientSecret = text(env?.QGIS_ACCESS_CLIENT_SECRET);
  if (Boolean(accessClientId) !== Boolean(accessClientSecret)) {
    console.error("Set both QGIS_ACCESS_CLIENT_ID and QGIS_ACCESS_CLIENT_SECRET, or neither");
    return null;
  }
  return {
    endpoint,
    layers,
    ...(accessClientId ? { accessClientId, accessClientSecret } : {}),
  };
}

/** Parses a route parameter into a position in the approved layer list. */
export function parseLayer(config: QgisConfig | null, value: string) {
  if (!config || !/^\d{1,2}$/.test(value)) return null;
  const index = Number(value);
  return index < config.layers.length ? index : null;
}

/** Parses route parameters into a tile address inside the allowed zoom range. */
export function parseTile(z: string, x: string, y: string) {
  if (![z, x, y].every((value) => /^\d{1,7}$/.test(value))) return null;
  const tile = { z: Number(z), x: Number(x), y: Number(y) };
  const count = 2 ** tile.z;
  if (tile.z < QGIS_MIN_ZOOM || tile.z > QGIS_MAX_ZOOM || tile.x >= count || tile.y >= count) return null;
  return tile;
}

/** Web Mercator (EPSG:3857) bounds of an XYZ tile as minX, minY, maxX, maxY. */
export function tileBounds({ z, x, y }: { z: number; x: number; y: number }) {
  const size = (2 * EARTH_HALF_CIRCUMFERENCE) / 2 ** z;
  const minX = -EARTH_HALF_CIRCUMFERENCE + x * size;
  const maxY = EARTH_HALF_CIRCUMFERENCE - y * size;
  return [minX, maxY - size, minX + size, maxY];
}

function wmsUrl(config: QgisConfig, params: Record<string, string>) {
  const url = new URL(config.endpoint);
  for (const [key, value] of Object.entries({ SERVICE: "WMS", VERSION: "1.3.0", ...params })) {
    url.searchParams.set(key, value);
  }
  return url;
}

export function getMapUrl(config: QgisConfig, layer: number, tile: { z: number; x: number; y: number }) {
  return wmsUrl(config, {
    REQUEST: "GetMap",
    LAYERS: config.layers[layer],
    STYLES: "",
    CRS: "EPSG:3857",
    BBOX: tileBounds(tile).map((value) => value.toFixed(3)).join(","),
    WIDTH: String(TILE_PIXELS),
    HEIGHT: String(TILE_PIXELS),
    DPI: String(TILE_DPI),
    FORMAT: "image/png",
    TRANSPARENT: "TRUE",
  });
}

/** Symbols for one layer, without its title; rule labels only when there are several. */
export function legendUrl(config: QgisConfig, layer: number) {
  return wmsUrl(config, {
    REQUEST: "GetLegendGraphic",
    LAYERS: config.layers[layer],
    SLD_VERSION: "1.1.0",
    FORMAT: "image/png",
    TRANSPARENT: "TRUE",
    LAYERTITLE: "FALSE",
    RULELABEL: "AUTO",
    // Millimetres of margin around the symbols; QGIS's default is generous.
    BOXSPACE: "0.5",
    DPI: String(TILE_DPI),
  });
}

const failure = (status: number, reason: string) =>
  new Response(null, {
    status,
    headers: { "Cache-Control": "private, no-store", "X-Map-Image-Status": reason },
  });

/**
 * Fetches one rendered image. Upstream bodies are forwarded only when they are
 * PNG images; WMS exceptions and Access login pages never reach the browser.
 */
async function qgisImage(config: QgisConfig, url: URL, fetcher: typeof fetch): Promise<Response> {
  const headers: Record<string, string> = { Accept: "image/png" };
  if (config.accessClientId && config.accessClientSecret) {
    headers["CF-Access-Client-Id"] = config.accessClientId;
    headers["CF-Access-Client-Secret"] = config.accessClientSecret;
  }

  let upstream: Response;
  try {
    upstream = await fetcher(url, {
      headers,
      signal: AbortSignal.timeout(15_000),
      // Workers does not implement redirect: "error". An Access login redirect
      // is rejected below instead of being followed with the service token.
      redirect: "manual",
    });
  } catch {
    console.error("QGIS Server request failed");
    return failure(502, "unreachable");
  }

  const type = upstream.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (!upstream.ok || type !== "image/png") {
    await upstream.body?.cancel();
    console.error(`QGIS Server returned ${upstream.status} ${type || "without a content type"}`);
    return failure(502, upstream.ok ? "not-an-image" : `upstream-${upstream.status}`);
  }

  return new Response(upstream.body, {
    headers: {
      "Content-Type": "image/png",
      // Member-only imagery: browsers may reuse it briefly, shared caches may not.
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

/** One map tile for one approved layer. */
export async function qgisTile(
  config: QgisConfig | null,
  layer: number | null,
  tile: { z: number; x: number; y: number } | null,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (!config) return failure(404, "unconfigured");
  if (layer === null || !tile) return failure(404, "out-of-range");
  return qgisImage(config, getMapUrl(config, layer, tile), fetcher);
}

/** The legend image for one approved layer. */
export async function qgisLegend(
  config: QgisConfig | null,
  layer: number | null,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (!config) return failure(404, "unconfigured");
  if (layer === null) return failure(404, "out-of-range");
  return qgisImage(config, legendUrl(config, layer), fetcher);
}
