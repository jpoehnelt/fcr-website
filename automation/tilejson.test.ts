import assert from "node:assert/strict";
import test from "node:test";
import { readTileJson } from "../src/lib/components/member-maps/tilejson.ts";

const bounds = [-107.9285875, 37.32282105, -107.79337998, 37.4463172];

test("terrain TileJSON becomes a tile set", () => {
  assert.deepEqual(readTileJson({
    tilejson: "3.0.0",
    scheme: "xyz",
    tiles: ["https://ogc.fallscreekranch.org/terrain/3dep-v1/{z}/{x}/{y}.png"],
    bounds,
    minzoom: 13,
    maxzoom: 17,
    attribution: "USGS 3D Elevation Program (3DEP)",
  }), {
    tiles: ["https://ogc.fallscreekranch.org/terrain/3dep-v1/{z}/{x}/{y}.png"],
    bounds,
    minzoom: 13,
    maxzoom: 17,
    attribution: "USGS 3D Elevation Program (3DEP)",
    layers: {},
  });
});

test("vector layers keep their own zoom ranges", () => {
  const set = readTileJson({
    tiles: ["https://ogc.fallscreekranch.org/vector/county-v1/{z}/{x}/{y}.pbf"],
    minzoom: 12,
    maxzoom: 19,
    vector_layers: [
      { id: "public_lands", fields: {}, minzoom: 12, maxzoom: 19 },
      { id: "parcel_outlines", fields: {}, minzoom: 14 },
    ],
  });
  assert.deepEqual(set?.layers, {
    public_lands: { minzoom: 12, maxzoom: 19 },
    parcel_outlines: { minzoom: 14, maxzoom: 19 },
  });
});

test("tiles from another host or malformed documents are rejected", () => {
  assert.equal(readTileJson({ tiles: ["https://elsewhere.example/{z}/{x}/{y}.png"] }), undefined);
  assert.equal(readTileJson({ tiles: ["https://ogc.fallscreekranch.org.evil.example/{z}/{x}/{y}.png"] }), undefined);
  assert.equal(readTileJson({ tiles: [] }), undefined);
  assert.equal(readTileJson({ tiles: ["https://ogc.fallscreekranch.org/t/{z}/{x}/{y}.png"], minzoom: 15, maxzoom: 12 }), undefined);
  assert.equal(readTileJson("not json"), undefined);
});
