import { z } from "zod";

const mapKey = "member-map.json";
const maxBytes = 2 * 1024 * 1024;

type MapObject = { size: number; json(): Promise<unknown> };

export type MemberMapStore = {
  get(key: string): Promise<MapObject | null>;
};

// GeoJSON coordinates use WGS 84 longitude and latitude. Strip altitude and
// feature attributes before sending the approved geometry to the browser.
const position = z
  .tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])
  .rest(z.number())
  .transform(([longitude, latitude]) => [longitude, latitude]);
const line = z.array(position).min(2);
const polygon = z.array(z.array(position).min(4)).min(1);

const geometry = z.discriminatedUnion("type", [
  z.object({ type: z.literal("Point"), coordinates: position }),
  z.object({ type: z.literal("MultiPoint"), coordinates: z.array(position).min(1) }),
  z.object({ type: z.literal("LineString"), coordinates: line }),
  z.object({ type: z.literal("MultiLineString"), coordinates: z.array(line).min(1) }),
  z.object({ type: z.literal("Polygon"), coordinates: polygon }),
  z.object({ type: z.literal("MultiPolygon"), coordinates: z.array(polygon).min(1) }),
]);

const layer = z.object({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(64),
  title: z.string().trim().min(1).max(100),
  source: z.enum(["openstreetmap", "county-gis"]).optional(),
  data: z.object({
    type: z.literal("FeatureCollection"),
    features: z.array(
      z.object({ type: z.literal("Feature"), geometry }).transform((feature) => ({
        ...feature,
        properties: {},
      })),
    ).min(1),
  }),
});

const publication = z.object({
  layers: z.array(layer).max(12).refine(
    (layers) => new Set(layers.map(({ id }) => id)).size === layers.length,
    "Duplicate map layer ID",
  ),
});

export type MemberMapLayer = z.output<typeof layer>;
export type MemberMap =
  | { state: "available"; layers: MemberMapLayer[] }
  | { state: "unpublished" }
  | { state: "unavailable" };

export async function readMemberMap(store: MemberMapStore | undefined): Promise<MemberMap> {
  if (!store) return { state: "unpublished" };

  try {
    const object = await store.get(mapKey);
    if (!object) return { state: "unpublished" };
    if (object.size > maxBytes) throw new Error("Map export exceeds size limit");

    const result = publication.safeParse(await object.json());
    if (!result.success) throw new Error("Map export has an invalid format");
    return result.data.layers.length
      ? { state: "available", layers: result.data.layers }
      : { state: "unpublished" };
  } catch {
    // Object contents or parser errors could contain private member data.
    console.error("Could not load the member map export");
    return { state: "unavailable" };
  }
}
