import { z } from "zod";

/**
 * The Ranch OGC server publishes MapLibre terrain and county vector tiles as
 * TileJSON next to its WMTS (see `argocd/manifests/gis-public` in
 * jpoehnelt/k8s). Terrain tiles are Terrarium-encoded PNG:
 * elevation in metres = R × 256 + G + B / 256 − 32768.
 */
export const ogc = "https://ogc.fallscreekranch.org";
export const terrainTileJson = `${ogc}/terrain/3dep-v1/tilejson.json`;
export const vectorTileJson = `${ogc}/vector/county-v1/tilejson.json`;

export type TileSet = {
  tiles: string[];
  bounds?: [number, number, number, number];
  minzoom: number;
  maxzoom: number;
  attribution?: string;
  layers: Record<string, { minzoom: number; maxzoom: number }>;
};

const zoom = z.number().int().min(0).max(24);
const schema = z.object({
  tiles: z.array(z.string()).min(1),
  bounds: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
  minzoom: zoom.default(0),
  maxzoom: zoom.default(22),
  attribution: z.string().optional(),
  vector_layers: z
    .array(z.object({ id: z.string(), minzoom: zoom.optional(), maxzoom: zoom.optional() }))
    .default([]),
});

/**
 * Validates a TileJSON document from the Ranch OGC server. Returns undefined
 * when it is malformed or names tiles on any other host, so the map falls
 * back to its WMTS layers.
 */
export function readTileJson(json: unknown, base = ogc): TileSet | undefined {
  const parsed = schema.safeParse(json);
  if (!parsed.success) return undefined;
  const { tiles, bounds, minzoom, maxzoom, attribution, vector_layers } = parsed.data;
  if (minzoom > maxzoom || !tiles.every((tile) => tile.startsWith(`${base}/`))) return undefined;
  const layers = Object.fromEntries(
    vector_layers.map((layer) => [layer.id, { minzoom: layer.minzoom ?? minzoom, maxzoom: layer.maxzoom ?? maxzoom }]),
  );
  return { tiles, ...(bounds ? { bounds } : {}), minzoom, maxzoom, ...(attribution ? { attribution } : {}), layers };
}

/** Fetches and validates a TileJSON document; undefined on any failure. */
export async function loadTileJson(url: string): Promise<TileSet | undefined> {
  try {
    const response = await fetch(url);
    return response.ok ? readTileJson(await response.json()) : undefined;
  } catch {
    return undefined;
  }
}
