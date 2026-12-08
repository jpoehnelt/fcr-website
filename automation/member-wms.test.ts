import assert from "node:assert/strict";
import test from "node:test";
import {
  isTrailLayer,
  legendImage,
  mapTiles,
  mercatorMetres,
  readCapabilities,
  readTrailInfo,
  trailInfoUrl,
  type XmlElement,
} from "../src/lib/components/member-maps/memberWms.ts";

const node = (localName: string, children: XmlElement[] = [], textContent: string | null = null): XmlElement =>
  ({ localName, children, textContent });
const layer = (name: string | null, title: string, children: XmlElement[] = [], extent = true) =>
  node("Layer", [
    ...(name === null ? [] : [node("Name", [], name)]),
    node("Title", [], title),
    ...(extent ? [node("EX_GeographicBoundingBox")] : []),
    ...children,
  ]);
const capabilities = (...layers: XmlElement[]) =>
  node("WMS_Capabilities", [node("Service"), node("Capability", [node("Request"), ...layers])]);

test("capabilities keep the top-level groups, top first", () => {
  const root = capabilities(
    layer("falls-creek-ranch", "Falls Creek Ranch", [
      layer("ranch_boundary", "Ranch boundary"),
      layer("roads", "Roads"),
      layer("water-system", "Water system", [
        layer("water_mains", "Water mains"),
        layer("hydrants", "Hydrants", [layer("fire_hydrants", "Fire hydrants")]),
      ]),
      layer(null, "Untitled group without a name", [layer("lots", "")]),
      layer("empty", "Empty group", [layer("bad,name", "Bad")]),
      layer("wells", "Wells"),
    ]),
  );
  assert.deepEqual(readCapabilities(root), [
    { title: null, layers: [{ name: "ranch_boundary", title: "Ranch boundary" }, { name: "roads", title: "Roads" }] },
    {
      title: "Water system",
      layers: [{ name: "water_mains", title: "Water mains" }, { name: "fire_hydrants", title: "Fire hydrants" }],
    },
    { title: "Untitled group without a name", layers: [{ name: "lots", title: "lots" }] },
    { title: null, layers: [{ name: "wells", title: "Wells" }] },
  ]);
});

test("a project without groups is one untitled list", () => {
  const root = capabilities(layer(null, "Root", [layer("roads", "Roads"), layer("wells", "Wells")]));
  assert.deepEqual(readCapabilities(root), [
    { title: null, layers: [{ name: "roads", title: "Roads" }, { name: "wells", title: "Wells" }] },
  ]);
  assert.deepEqual(readCapabilities(capabilities(layer("only", "Only"))), [
    { title: null, layers: [{ name: "only", title: "Only" }] },
  ]);
});

test("tables without geometry are left out with their group", () => {
  const root = capabilities(layer(null, "Root", [
    layer("Recreation", "Recreation", [layer("trails", "Trails")]),
    layer("Inspections and attachments", "Inspections and attachments", [
      layer("inspections", "Inspections", [], false),
      layer("attachments", "Attachments", [], false),
    ], false),
    layer("notes", "Notes", [], false),
  ]));
  assert.deepEqual(readCapabilities(root), [
    { title: "Recreation", layers: [{ name: "trails", title: "Trails" }] },
  ]);
});

test("names that would break a WMS layer list are dropped", () => {
  const root = capabilities(layer(null, "Root", [
    layer("roads,trails", "Two names"),
    layer("", "No name"),
    layer("roads", "Roads"),
    layer("roads", "Duplicate"),
  ]));
  assert.deepEqual(readCapabilities(root), [{ title: null, layers: [{ name: "roads", title: "Roads" }] }]);
});

test("other XML documents yield no layers", () => {
  assert.deepEqual(readCapabilities(node("ServiceExceptionReport", [node("Capability", [layer("x", "X")])])), []);
  assert.deepEqual(readCapabilities(node("WMS_Capabilities")), []);
});

test("one GetMap per tile draws the first-listed layer on top", () => {
  const url = mapTiles(["water_mains", "ranch_boundary"], 2);
  assert.ok(url.startsWith("/members/ogc/?"));
  assert.ok(url.endsWith("&BBOX={bbox-epsg-3857}"));
  const query = new URLSearchParams(url.slice(url.indexOf("?") + 1).replace("&BBOX={bbox-epsg-3857}", ""));
  assert.equal(query.get("REQUEST"), "GetMap");
  assert.equal(query.get("LAYERS"), "ranch_boundary,water_mains");
  assert.equal(query.get("CRS"), "EPSG:3857");
  assert.equal(query.get("WIDTH"), "512");
  assert.equal(query.get("DPI"), "192");
  // The gateway accepts at most 18 parameters.
  assert.ok([...query.keys()].length + 1 <= 18);
});

test("legend requests name one layer", () => {
  const query = new URLSearchParams(legendImage("Ranch boundary").split("?")[1]);
  assert.equal(query.get("REQUEST"), "GetLegendGraphic");
  assert.equal(query.get("LAYER"), "Ranch boundary");
  assert.equal(query.get("FORMAT"), "image/png");
});

test("only versioned trail layers answer clicks", () => {
  assert.ok(isTrailLayer("trails_v6"));
  assert.ok(isTrailLayer("trails_v12"));
  for (const name of ["trails", "trails_v", "trails_v6,parcels", "parcels", "Trails_v6"]) assert.ok(!isTrailLayer(name), name);
});

test("a trail query is a small box centred on the click, in gateway limits", () => {
  const { x, y } = mercatorMetres({ x: 0.5, y: 0.5 });
  assert.equal(x, 0);
  assert.equal(y, 0);
  const query = new URLSearchParams(trailInfoUrl("trails_v6", 1000, -2000, 17).split("?")[1]);
  // The gateway allows exactly these parameters for a feature query.
  assert.deepEqual([...query.keys()].sort(), [
    "BBOX", "CRS", "FEATURE_COUNT", "FI_LINE_TOLERANCE", "HEIGHT", "I", "INFO_FORMAT", "J",
    "LAYERS", "QUERY_LAYERS", "REQUEST", "SERVICE", "STYLES", "VERSION", "WIDTH",
  ]);
  assert.equal(query.get("VERSION"), "1.3.0");
  assert.equal(query.get("LAYERS"), "trails_v6");
  assert.equal(query.get("QUERY_LAYERS"), "trails_v6");
  assert.equal(query.get("INFO_FORMAT"), "application/json");
  const [minX, minY, maxX, maxY] = query.get("BBOX")!.split(",").map(Number);
  assert.ok(Math.abs((minX + maxX) / 2 - 1000) < 0.01 && Math.abs((minY + maxY) / 2 + 2000) < 0.01);
  // MapLibre zoom 17 is about 0.6 m per pixel, so 21 px is about 12.5 m.
  assert.ok(Math.abs(maxX - minX - 12.54) < 0.05, String(maxX - minX));
  assert.equal(query.get("I"), "10");
  assert.equal(Number(query.get("I")) * 2 + 1, Number(query.get("WIDTH")));
});

test("trail answers keep well-formed trails only", () => {
  const properties = {
    fid: 3, trail_id: "T9", kind: "trail", name: " Sample Loop ", section: 2,
    grade_pct: -5, elev_from: 7400, elev_to: 7300, uses: 1, length_ft: 2000,
  };
  assert.deepEqual(readTrailInfo({ features: [{ properties: { ...properties, kind: "road" } }, { properties }] }), {
    id: "T9", kind: "trail", name: "Sample Loop", section: 2, gradePct: -5,
    lowFt: 7300, highFt: 7400, lengthFt: 2000,
  });
  assert.equal(readTrailInfo({ features: [{ properties: { ...properties, name: null } }] })?.name, null);
  const spur = { ...properties, trail_id: "S3", kind: "spur", grade_pct: null, elev_from: null, elev_to: null };
  assert.deepEqual(readTrailInfo({ features: [{ properties: spur }] }), {
    id: "S3", kind: "spur", name: "Sample Loop", section: 2, gradePct: null,
    lowFt: null, highFt: null, lengthFt: 2000,
  });
  assert.equal(readTrailInfo({ features: [{ properties: { ...properties, elev_to: null } }] }), undefined);
  assert.equal(readTrailInfo({ features: [{ properties: { ...properties, length_ft: "2000" } }] }), undefined);
  assert.equal(readTrailInfo({ features: [{ properties: { ...properties, trail_id: "<b>" } }] }), undefined);
  assert.equal(readTrailInfo({ features: [] }), undefined);
  assert.equal(readTrailInfo(null), undefined);
});
