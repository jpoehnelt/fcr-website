import assert from "node:assert/strict";
import test from "node:test";
import {
  legendImage,
  mapTiles,
  readCapabilities,
  type XmlElement,
} from "../src/lib/components/member-maps/memberWms.ts";

const node = (localName: string, children: XmlElement[] = [], textContent: string | null = null): XmlElement =>
  ({ localName, children, textContent });
const layer = (name: string | null, title: string, children: XmlElement[] = []) =>
  node("Layer", [
    ...(name === null ? [] : [node("Name", [], name)]),
    node("Title", [], title),
    ...children,
  ]);
const capabilities = (...layers: XmlElement[]) =>
  node("WMS_Capabilities", [node("Service"), node("Capability", [node("Request"), ...layers])]);

test("capabilities list leaf layers top first and skip groups", () => {
  const root = capabilities(
    layer("falls-creek-ranch", "Falls Creek Ranch", [
      layer("utilities", "Water system", [
        layer("water_mains", "Water mains"),
        layer("valves", "Valves and hydrants"),
      ]),
      layer("ranch_boundary", "Ranch boundary"),
      layer("lots", ""),
    ]),
  );
  assert.deepEqual(readCapabilities(root), [
    { name: "water_mains", title: "Water mains" },
    { name: "valves", title: "Valves and hydrants" },
    { name: "ranch_boundary", title: "Ranch boundary" },
    { name: "lots", title: "lots" },
  ]);
});

test("names that would break a WMS layer list are dropped", () => {
  const root = capabilities(layer(null, "Root", [
    layer("roads,trails", "Two names"),
    layer("", "No name"),
    layer("roads", "Roads"),
    layer("roads", "Duplicate"),
  ]));
  assert.deepEqual(readCapabilities(root), [{ name: "roads", title: "Roads" }]);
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
