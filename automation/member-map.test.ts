import assert from "node:assert/strict";
import test from "node:test";
import { readMemberMap, type MemberMapStore } from "../src/lib/server/member-map.ts";

const fixture = {
  layers: [{
    id: "trails",
    title: "Trails",
    source: "openstreetmap",
    data: {
      type: "FeatureCollection",
      features: [{
        type: "Feature",
        id: "internal-feature-id",
        geometry: { type: "Point", coordinates: [-107, 37, 2000] },
        properties: { owner: "private attribute" },
      }],
    },
  }],
};

function storeWith(value: unknown): MemberMapStore {
  return {
    async get(key) {
      assert.equal(key, "member-map.json");
      return { size: 100, async json() { return value; } };
    },
  };
}

test("member maps read only the selected release and discard feature attributes", async () => {
  const map = await readMemberMap(storeWith(fixture));
  assert.deepEqual(map, {
    state: "available",
    layers: [{
      id: "trails",
      title: "Trails",
      source: "openstreetmap",
      data: {
        type: "FeatureCollection",
        features: [{
          type: "Feature",
          geometry: { type: "Point", coordinates: [-107, 37] },
          properties: {},
        }],
      },
    }],
  });
});

test("missing releases produce the unpublished state", async () => {
  assert.deepEqual(await readMemberMap(undefined), { state: "unpublished" });
  assert.deepEqual(await readMemberMap({ async get() { return null; } }), { state: "unpublished" });
});

test("invalid or oversized releases fail closed", async (context) => {
  context.mock.method(console, "error", () => {});
  assert.deepEqual(await readMemberMap(storeWith({ layers: [fixture.layers[0], fixture.layers[0]] })),
    { state: "unavailable" });
  assert.deepEqual(await readMemberMap({ async get() {
    return { size: 2 * 1024 * 1024 + 1, async json() { assert.fail("Oversized release parsed"); } };
  } }), { state: "unavailable" });
});
