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
