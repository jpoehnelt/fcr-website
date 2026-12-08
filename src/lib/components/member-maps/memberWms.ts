/**
 * The Ranch archive layers, served as WMS to signed-in members at
 * `/members/ogc/` by this site (`src/lib/server/member-ogc.ts`). The path is
 * same-origin, so the browser sends the member session cookie.
 */

export const memberWms = "/members/ogc/";

export type RanchLayer = {
  name: string;
  title: string;
};

/** The parts of a DOM element the capabilities reader needs. */
export type XmlElement = {
  localName: string;
  textContent: string | null;
  children: ArrayLike<XmlElement>;
};

// QGIS layer short names; a comma would split the WMS LAYERS list.
const layerName = /^[\p{L}\p{N} _.:-]{1,100}$/u;

const childrenNamed = (element: XmlElement, name: string) =>
  Array.from(element.children).filter((child) => child.localName === name);
const childText = (element: XmlElement, name: string) =>
  childrenNamed(element, name)[0]?.textContent?.trim() ?? "";

/**
 * A heading in the layer panel: a top-level QGIS group with the drawable
 * layers inside it, or a run of ungrouped layers with no title.
 */
export type RanchGroup = {
  title: string | null;
  layers: RanchLayer[];
};

/**
 * The drawable layers in a WMS capabilities document, top of the QGIS layer
 * tree first, under the project's top-level groups. Nested groups fold into
 * the top-level group that holds them; a group with nothing to draw is left
 * out.
 */
export function readCapabilities(root: XmlElement): RanchGroup[] {
  const capability = childrenNamed(root, "Capability")[0];
  if (root.localName !== "WMS_Capabilities" || !capability) return [];
  const seen = new Set<string>();
  const leaves = (layer: XmlElement): RanchLayer[] => {
    const nested = childrenNamed(layer, "Layer");
    if (nested.length) return nested.flatMap(leaves);
    const name = childText(layer, "Name");
    // Tables without geometry, such as inspection records and attachments,
    // are listed with no extent and draw nothing.
    const spatial = childrenNamed(layer, "EX_GeographicBoundingBox").length > 0;
    if (!spatial || !layerName.test(name) || seen.has(name)) return [];
    seen.add(name);
    return [{ name, title: childText(layer, "Title") || name }];
  };
  const groups: RanchGroup[] = [];
  const add = (title: string | null, layers: RanchLayer[]) => {
    if (!layers.length) return;
    const last = groups.at(-1);
    if (title === null && last && last.title === null) last.layers.push(...layers);
    else groups.push({ title, layers });
  };
  // QGIS wraps the whole project in one root layer; its children are the
  // top level of the layer tree.
  for (const project of childrenNamed(capability, "Layer")) {
    const top = childrenNamed(project, "Layer");
    if (!top.length) add(null, leaves(project));
    for (const child of top) {
      const grouped = childrenNamed(child, "Layer").length > 0;
      add(grouped ? childText(child, "Title") || childText(child, "Name") || null : null, leaves(child));
    }
  }
  return groups;
}

/** Loads the archive layers, or none when the member WMS is unavailable. */
export async function loadRanchLayers(): Promise<RanchGroup[]> {
  try {
    const query = new URLSearchParams({ SERVICE: "WMS", REQUEST: "GetCapabilities", VERSION: "1.3.0" });
    const response = await fetch(`${memberWms}?${query}`, { credentials: "same-origin", redirect: "error" });
    const type = response.headers.get("Content-Type") ?? "";
    if (!response.ok || !/^(text|application)\/xml\b/.test(type)) return [];
    const document = new DOMParser().parseFromString(await response.text(), "application/xml");
    if (document.getElementsByTagName("parsererror").length) return [];
    return readCapabilities(document.documentElement);
  } catch {
    return [];
  }
}

/**
 * A MapLibre raster tile URL that draws the given layers in one WMS request
 * per tile. `layers` is listed top first; WMS draws the first name lowest.
 * Tiles are drawn at `scale` times 256 px and DPI so labels stay sharp.
 */
export function mapTiles(layers: string[], scale: 1 | 2): string {
  const size = String(256 * scale);
  const query = new URLSearchParams({
    SERVICE: "WMS",
    REQUEST: "GetMap",
    VERSION: "1.3.0",
    LAYERS: layers.toReversed().join(","),
    STYLES: "",
    FORMAT: "image/png",
    TRANSPARENT: "TRUE",
    CRS: "EPSG:3857",
    WIDTH: size,
    HEIGHT: size,
    DPI: String(96 * scale),
  });
  // MapLibre fills in the tile's bounding box; it must stay unencoded.
  return `${memberWms}?${query}&BBOX={bbox-epsg-3857}`;
}

/** The QGIS legend image for one layer. */
export function legendImage(layer: string): string {
  const query = new URLSearchParams({
    SERVICE: "WMS",
    REQUEST: "GetLegendGraphic",
    VERSION: "1.3.0",
    LAYER: layer,
    FORMAT: "image/png",
    TRANSPARENT: "TRUE",
  });
  return `${memberWms}?${query}`;
}

// The trail layer is the one Ranch layer that answers clicks; the gateway
// refuses feature queries for any other. The name gains a version with each
// republished release (trails_v6, trails_v7, ...).
const trailLayerName = /^trails_v\d{1,3}$/;

export const isTrailLayer = (name: string) => trailLayerName.test(name);

// Web Mercator metres across the world, and MapLibre's 512 px zoom-0 tile.
const worldMetres = 2 * Math.PI * 6378137;
const clickBox = 21;

/**
 * A GetFeatureInfo URL for the trail under a click: a small image centred on
 * the click, at the map's scale, so the line tolerance is in screen pixels.
 * `x` and `y` are Web Mercator metres.
 */
export function trailInfoUrl(layer: string, x: number, y: number, zoom: number): string {
  const half = (clickBox / 2) * (worldMetres / (512 * 2 ** zoom));
  const centre = String((clickBox - 1) / 2);
  const query = new URLSearchParams({
    SERVICE: "WMS",
    REQUEST: "GetFeatureInfo",
    VERSION: "1.3.0",
    LAYERS: layer,
    QUERY_LAYERS: layer,
    STYLES: "",
    CRS: "EPSG:3857",
    BBOX: [x - half, y - half, x + half, y + half].map((value) => value.toFixed(2)).join(","),
    WIDTH: String(clickBox),
    HEIGHT: String(clickBox),
    I: centre,
    J: centre,
    INFO_FORMAT: "application/json",
    FEATURE_COUNT: "1",
    FI_LINE_TOLERANCE: "8",
  });
  return `${memberWms}?${query}`;
}

/** Web Mercator metres for a MapLibre MercatorCoordinate (0-1 across the world). */
export const mercatorMetres = (unit: { x: number; y: number }) => ({
  x: (unit.x - 0.5) * worldMetres,
  y: (0.5 - unit.y) * worldMetres,
});

export type TrailInfo = {
  id: string;
  kind: "trail" | "connector" | "spur";
  name: string | null;
  section: number;
  // Connectors and spurs carry no grade or elevation.
  gradePct: number | null;
  lowFt: number | null;
  highFt: number | null;
  lengthFt: number;
};

const kinds = new Set(["trail", "connector", "spur"]);
const whole = (value: unknown): value is number => Number.isInteger(value);
const wholeOrNull = (value: unknown): value is number | null => value === null || whole(value);

/** The first well-formed trail in a GetFeatureInfo GeoJSON answer. */
export function readTrailInfo(answer: unknown): TrailInfo | undefined {
  const features = (answer as { features?: unknown })?.features;
  if (!Array.isArray(features)) return;
  for (const feature of features) {
    const p = (feature as { properties?: Record<string, unknown> })?.properties;
    if (!p) continue;
    const { trail_id: id, kind, name, section, grade_pct: grade, elev_from: from, elev_to: to, length_ft: length } = p;
    if (
      typeof id !== "string" || !/^[A-Z]\d{1,3}$/.test(id) ||
      typeof kind !== "string" || !kinds.has(kind) ||
      !(name === null || (typeof name === "string" && name.length <= 80)) ||
      !whole(section) || !whole(length) || !wholeOrNull(grade) ||
      !wholeOrNull(from) || !wholeOrNull(to) || (from === null) !== (to === null)
    ) continue;
    return {
      id,
      kind: kind as TrailInfo["kind"],
      name: name?.trim() || null,
      section,
      gradePct: grade,
      lowFt: from === null || to === null ? null : Math.min(from, to),
      highFt: from === null || to === null ? null : Math.max(from, to),
      lengthFt: length,
    };
  }
}

/** The trail under a click, or nothing when there is none or the query fails. */
export async function loadTrailInfo(url: string, signal?: AbortSignal): Promise<TrailInfo | undefined> {
  try {
    const response = await fetch(url, { credentials: "same-origin", redirect: "error", signal });
    if (!response.ok || !/^application\/json\b/.test(response.headers.get("Content-Type") ?? "")) return;
    return readTrailInfo(await response.json());
  } catch {
    return;
  }
}
