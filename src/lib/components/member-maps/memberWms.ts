/**
 * The Ranch archive layers, served to signed-in members as WMS at
 * `/members/ogc/` on this site. A separate Cloudflare Worker on that path
 * checks the visitor's member session with this website and forwards only
 * fixed WMS operations to QGIS Server (jpoehnelt/k8s, `gis-public`). The
 * browser sends the session cookie because the path is same-origin.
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
 * The drawable layers in a WMS capabilities document, top of the QGIS layer
 * tree first. Groups are skipped in favour of the layers inside them.
 */
export function readCapabilities(root: XmlElement): RanchLayer[] {
  const capability = childrenNamed(root, "Capability")[0];
  if (root.localName !== "WMS_Capabilities" || !capability) return [];
  const layers: RanchLayer[] = [];
  const seen = new Set<string>();
  const visit = (layer: XmlElement) => {
    const nested = childrenNamed(layer, "Layer");
    if (nested.length) {
      nested.forEach(visit);
      return;
    }
    const name = childText(layer, "Name");
    if (!layerName.test(name) || seen.has(name)) return;
    seen.add(name);
    layers.push({ name, title: childText(layer, "Title") || name });
  };
  childrenNamed(capability, "Layer").forEach(visit);
  return layers;
}

/** Loads the archive layers, or none when the member WMS is unavailable. */
export async function loadRanchLayers(): Promise<RanchLayer[]> {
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
