import assert from "node:assert/strict";
import test from "node:test";
import { getMapUrl, legendUrl, parseLayer, parseTile, qgisConfig, qgisLegend, qgisTile, tileBounds } from "../src/lib/server/qgis.ts";

const env = {
  QGIS_SERVER_URL: "https://qgis.example.org/ogc/fcr-maps/fcr-maps.qgz",
  QGIS_SERVER_LAYERS: "Trails, Common property",
  QGIS_ACCESS_CLIENT_ID: "client-id.access",
  QGIS_ACCESS_CLIENT_SECRET: "client-secret",
};
const tile = { z: 14, x: 3372, y: 6328 };

function png(status = 200, type = "image/png") {
  return new Response(new Uint8Array([137, 80, 78, 71]), { status, headers: { "content-type": type } });
}

test("QGIS tiles stay off until the endpoint and layers are configured", (context) => {
  context.mock.method(console, "error", () => {});
  assert.equal(qgisConfig(undefined), null);
  assert.equal(qgisConfig({ QGIS_SERVER_URL: env.QGIS_SERVER_URL }), null);
  assert.equal(qgisConfig({ ...env, QGIS_SERVER_URL: "http://qgis.example.org/ogc/fcr" }), null);
  assert.equal(qgisConfig({ ...env, QGIS_SERVER_URL: `${env.QGIS_SERVER_URL}?MAP=/etc/passwd` }), null);
  assert.equal(qgisConfig({ ...env, QGIS_SERVER_LAYERS: "Trails&REQUEST=GetFeatureInfo" }), null);
  assert.equal(qgisConfig({ ...env, QGIS_ACCESS_CLIENT_SECRET: "" }), null);
  assert.ok(qgisConfig({ ...env, QGIS_SERVER_URL: "http://localhost:8010/ogc/fcr-maps/fcr-maps.qgz" }));
  assert.deepEqual(qgisConfig(env)?.layers, ["Trails", "Common property"]);
});

test("tile addresses are limited to whole numbers inside the member zoom range", () => {
  assert.deepEqual(parseTile("14", "3372", "6328"), tile);
  assert.equal(parseTile("9", "0", "0"), null);
  assert.equal(parseTile("20", "0", "0"), null);
  assert.equal(parseTile("14", "16384", "0"), null);
  assert.equal(parseTile("14", "-1", "0"), null);
  assert.equal(parseTile("14", "1.5", "0"), null);
});

test("tile bounds match Web Mercator XYZ tiles", () => {
  const [minX, minY, maxX, maxY] = tileBounds({ z: 1, x: 0, y: 0 });
  assert.equal(minX, -20037508.342789244);
  assert.equal(maxY, 20037508.342789244);
  assert.equal(maxX, 0);
  assert.equal(minY, 0);
});

test("layers are chosen by position in the approved list only", () => {
  const config = qgisConfig(env);
  assert.equal(parseLayer(config, "0"), 0);
  assert.equal(parseLayer(config, "1"), 1);
  assert.equal(parseLayer(config, "2"), null);
  assert.equal(parseLayer(config, "Trails"), null);
  assert.equal(parseLayer(config, "-1"), null);
  assert.equal(parseLayer(null, "0"), null);
});

test("GetMap and legend requests use fixed parameters and one approved layer", () => {
  const config = qgisConfig(env);
  assert.ok(config);
  const url = getMapUrl(config, 1, tile);
  assert.equal(url.origin + url.pathname, env.QGIS_SERVER_URL);
  assert.equal(url.searchParams.get("REQUEST"), "GetMap");
  assert.equal(url.searchParams.get("LAYERS"), "Common property");
  const legend = legendUrl(config, 0);
  assert.equal(legend.searchParams.get("REQUEST"), "GetLegendGraphic");
  assert.equal(legend.searchParams.get("LAYERS"), "Trails");
  assert.equal(legend.searchParams.get("FORMAT"), "image/png");
  assert.equal(url.searchParams.get("CRS"), "EPSG:3857");
  assert.equal(url.searchParams.get("FORMAT"), "image/png");
  assert.equal(url.searchParams.get("BBOX")?.split(",").length, 4);
});

test("tiles are fetched with the Access service token and returned privately", async () => {
  const config = qgisConfig(env);
  let headers = new Headers();
  let redirect: RequestRedirect | undefined;
  const response = await qgisTile(config, 0, tile, async (_url, init) => {
    headers = new Headers(init?.headers);
    redirect = init?.redirect;
    return png();
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/png");
  assert.equal(response.headers.get("cache-control"), "private, max-age=300");
  assert.equal(headers.get("cf-access-client-id"), env.QGIS_ACCESS_CLIENT_ID);
  assert.equal(headers.get("cf-access-client-secret"), env.QGIS_ACCESS_CLIENT_SECRET);
  assert.equal(redirect, "manual");
});

test("upstream errors, WMS exceptions, and Access redirects never reach the browser", async (context) => {
  context.mock.method(console, "error", () => {});
  const config = qgisConfig(env);
  const cases: [Response | Error, string][] = [
    [png(200, "text/xml"), "not-an-image"],
    [png(500), "upstream-500"],
    [new Response(null, { status: 302, headers: { location: "https://example.cloudflareaccess.com/" } }), "upstream-302"],
    [new Error("connection refused"), "unreachable"],
  ];
  for (const [upstream, reason] of cases) {
    const response = await qgisTile(config, 0, tile, async () => {
      if (upstream instanceof Error) throw upstream;
      return upstream;
    });
    assert.equal(response.status, 502);
    assert.equal(response.headers.get("x-map-image-status"), reason);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(await response.text(), "");
  }
});

test("unconfigured servers and out-of-range tiles do not call upstream", async () => {
  const fail = async () => assert.fail("Upstream called");
  assert.equal((await qgisTile(null, 0, tile, fail)).status, 404);
  assert.equal((await qgisTile(qgisConfig(env), 0, null, fail)).status, 404);
  assert.equal((await qgisTile(qgisConfig(env), null, tile, fail)).status, 404);
  assert.equal((await qgisLegend(qgisConfig(env), null, fail)).status, 404);
});

test("legends are fetched privately like tiles", async () => {
  let requested: URL | undefined;
  const response = await qgisLegend(qgisConfig(env), 1, async (url) => {
    requested = new URL(String(url));
    return png();
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, max-age=300");
  assert.equal(requested?.searchParams.get("LAYERS"), "Common property");
});
