/**
 * Finds an elevation layer in the Ranch WMTS capabilities document so the
 * member map can offer 3D terrain as soon as one is published, with no site
 * change.
 *
 * Contract for the OGC server: a layer whose identifier ends in `-dem-v<N>`
 * (for example `ranch-dem-v1`) serving Terrarium-encoded PNG tiles
 * (elevation in metres = R × 256 + G + B / 256 − 32768) on a Web Mercator
 * tile matrix set with two-digit TileMatrix identifiers. The highest version
 * wins, so a new release can be staged under a new name.
 */

export type DemLayer = {
  id: string;
  tiles: string[];
  tileSize: number;
  minzoom: number;
  maxzoom: number;
  bounds?: [number, number, number, number];
};

const demName = /^[a-z0-9]+(?:-[a-z0-9]+)*-dem-v(\d+)$/;

const blocks = (xml: string, tag: string) =>
  [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "g"))].map((match) => match[1]);
const first = (xml: string, pattern: RegExp) => xml.match(pattern)?.[1]?.trim();
const identifier = (xml: string) => first(xml, /<ows:Identifier>([^<]*)<\/ows:Identifier>/);

/** Returns the newest DEM layer in `xml`, or undefined when none is usable. */
export function findDemLayer(xml: string, base: string): DemLayer | undefined {
  const matrixSets = new Map(
    blocks(xml, "TileMatrixSet")
      .filter((set) => set.includes("<TileMatrix>"))
      .map((set) => [identifier(set), set] as const),
  );

  const candidates: (DemLayer & { version: number })[] = [];
  for (const layer of blocks(xml, "Layer")) {
    const id = identifier(layer);
    const version = id?.match(demName)?.[1];
    if (!id || !version) continue;

    const setName = first(layer, /<TileMatrixSet>([^<]*)<\/TileMatrixSet>/);
    const template = first(layer, /<ResourceURL[^>]*format="image\/png"[^>]*template="([^"]+)"/);
    const set = setName ? matrixSets.get(setName) : undefined;
    // Only tiles from the same WMTS, never another host named in the document.
    if (!setName || !template || !set || !template.startsWith(`${base}/`)) continue;

    const matrices = blocks(set, "TileMatrix");
    const zooms = matrices.map((matrix) => Number(identifier(matrix)));
    const tileSize = Number(first(matrices[0] ?? "", /<TileWidth>(\d+)<\/TileWidth>/));
    if (!zooms.length || zooms.some((zoom) => !Number.isInteger(zoom)) || ![256, 512].includes(tileSize)) continue;

    const lower = first(layer, /<ows:LowerCorner>([^<]*)</)?.split(/\s+/).map(Number);
    const upper = first(layer, /<ows:UpperCorner>([^<]*)</)?.split(/\s+/).map(Number);
    const corners = [...(lower ?? []), ...(upper ?? [])];
    candidates.push({
      id,
      version: Number(version),
      tiles: [
        template
          .replace("{TileMatrixSet}", setName)
          .replace("{TileMatrix}", "{z}")
          .replace("{TileCol}", "{x}")
          .replace("{TileRow}", "{y}"),
      ],
      tileSize,
      minzoom: Math.min(...zooms),
      maxzoom: Math.max(...zooms),
      ...(corners.length === 4 && corners.every(Number.isFinite)
        ? { bounds: corners as [number, number, number, number] }
        : {}),
    });
  }

  const newest = candidates.sort((a, b) => b.version - a.version)[0];
  if (!newest) return undefined;
  const { version: _version, ...layer } = newest;
  return layer;
}
