import assert from "node:assert/strict";
import { test } from "node:test";
import { memberOgc } from "../src/lib/server/member-ogc.ts";

const token = "a".repeat(64);
const tile =
  "?SERVICE=WMS&REQUEST=GetMap&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&BBOX=0,0,1,1&LAYERS=roads";

test("requires a member on a warmed tile and keeps client responses private", async (ctx) => {
  let stored: Response | undefined;
  const match = ctx.mock.fn(async () => stored?.clone());
  const put = ctx.mock.fn(async (_key: string, response: Response) => {
    stored = response;
  });
  const open = ctx.mock.fn(async () => ({ match, put }));
  const fetcher = ctx.mock.fn(async (url: string | URL | Request, options?: RequestInit) => {
    assert.equal(url, "https://ogc.fallscreekranch.org/_member-wms" + tile);
    assert.deepEqual(options?.headers, { Authorization: `Bearer ${token}` });
    assert.equal(options?.redirect, "manual");
    return new Response("map image", {
      headers: { "Content-Type": "image/png", "Set-Cookie": "ignored=x" },
    });
  });
  const args = { signedIn: true, method: "GET", search: tile, token, caches: { open } };
  const miss = await memberOgc(args, fetcher);
  assert.equal(miss.headers.get("X-OGC-Cache"), "MISS");
  assert.equal(await miss.text(), "map image");
  assert.equal(stored?.headers.get("Cache-Control"), "max-age=3600");

  const hit = await memberOgc(args, fetcher);
  assert.equal(hit.headers.get("X-OGC-Cache"), "HIT");
  assert.equal(hit.headers.get("Cache-Control"), "private, no-store");
  assert.equal(hit.headers.get("Set-Cookie"), null);
  assert.equal(await hit.text(), "map image");

  const denied = await memberOgc({ ...args, signedIn: false }, fetcher);
  assert.equal(denied.status, 401);
  assert.equal(await denied.text(), "");
  assert.equal(open.mock.callCount(), 2);
  assert.equal(match.mock.callCount(), 2);
  assert.equal(fetcher.mock.callCount(), 1);
  assert.equal(put.mock.callCount(), 1);
});

test("capabilities bypass tile cache and unexpected upstream content is discarded", async (ctx) => {
  const open = ctx.mock.fn(async () => { throw new Error("Unexpected cache open"); });
  const args = { signedIn: true, method: "GET", search: "", token, caches: { open } };
  const xml = await memberOgc(args, async () => new Response("<WMS_Capabilities/>", {
    headers: { "Content-Type": "text/xml; charset=utf-8" },
  }));
  assert.equal(xml.headers.get("Content-Type"), "text/xml");
  assert.equal(xml.headers.get("X-OGC-Cache"), "BYPASS");
  const error = await memberOgc(args, async () => new Response("untrusted content", {
    headers: { "Content-Type": "text/html" },
  }));
  assert.equal(error.status, 502);
  assert.equal(await error.text(), "");
  assert.equal(open.mock.callCount(), 0);
});

test("a missing origin credential prevents access", async () => {
  const response = await memberOgc({ signedIn: true, method: "GET", search: tile, token: undefined },
    async () => assert.fail("Unexpected origin request"));
  assert.equal(response.status, 503);
});

test("trail feature info passes through private and uncached", async (ctx) => {
  const open = ctx.mock.fn(async () => { throw new Error("Unexpected cache open"); });
  const search = "?SERVICE=WMS&REQUEST=GetFeatureInfo&QUERY_LAYERS=trails_v6&INFO_FORMAT=application/json";
  const answer = await memberOgc({ signedIn: true, method: "GET", search, token, caches: { open } }, async () =>
    new Response('{"type":"FeatureCollection","features":[]}', {
      headers: { "Content-Type": "application/json; charset=utf-8" },
    }));
  assert.equal(answer.status, 200);
  assert.equal(answer.headers.get("Content-Type"), "application/json");
  assert.equal(answer.headers.get("Cache-Control"), "private, no-store");
  assert.equal(open.mock.callCount(), 0);
});
