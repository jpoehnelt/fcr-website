import assert from "node:assert/strict";
import test from "node:test";
import { findDemLayer } from "../src/lib/components/member-maps/wmts.ts";

const base = "https://ogc.fallscreekranch.org/wmts";

function matrixSet(name: string, levels: number, size = 256) {
  const matrices = Array.from({ length: levels }, (_, zoom) => `
      <TileMatrix>
        <ows:Identifier>${String(zoom).padStart(2, "0")}</ows:Identifier>
        <TileWidth>${size}</TileWidth>
        <TileHeight>${size}</TileHeight>
      </TileMatrix>`).join("");
  return `<TileMatrixSet><ows:Identifier>${name}</ows:Identifier>${matrices}</TileMatrixSet>`;
}

function layer(id: string, set: string, template = `${base}/${id}/{TileMatrixSet}/{TileMatrix}/{TileCol}/{TileRow}.png`) {
  return `
    <Layer>
      <ows:Title>${id}</ows:Title>
      <ows:WGS84BoundingBox>
        <ows:LowerCorner>-107.9159 37.3336</ows:LowerCorner>
        <ows:UpperCorner>-107.806035 37.435774</ows:UpperCorner>
      </ows:WGS84BoundingBox>
      <ows:Identifier>${id}</ows:Identifier>
      <Format>image/png</Format>
      <TileMatrixSetLink>
        <TileMatrixSet>${set}</TileMatrixSet>
      </TileMatrixSetLink>
      <ResourceURL format="image/png" resourceType="tile"
        template="${template}"/>
    </Layer>`;
}

const capabilities = (...parts: string[]) => `<?xml version="1.0"?><Capabilities><Contents>${parts.join("")}</Contents></Capabilities>`;

test("no DEM layer means no terrain", () => {
  assert.equal(findDemLayer(capabilities(layer("ranch-topo-v1", "webmercator"), matrixSet("webmercator", 17)), base), undefined);
  assert.equal(findDemLayer("not xml", base), undefined);
});

test("a published DEM layer becomes a raster-dem source", () => {
  const dem = findDemLayer(capabilities(
    layer("ranch-topo-v1", "webmercator"),
    layer("ranch-dem-v1", "webmercator-dem"),
    matrixSet("webmercator", 17),
    matrixSet("webmercator-dem", 16, 512),
  ), base);
  assert.deepEqual(dem, {
    id: "ranch-dem-v1",
    tiles: [`${base}/ranch-dem-v1/webmercator-dem/{z}/{x}/{y}.png`],
    tileSize: 512,
    minzoom: 0,
    maxzoom: 15,
    bounds: [-107.9159, 37.3336, -107.806035, 37.435774],
  });
});

test("the newest DEM release wins", () => {
  const dem = findDemLayer(capabilities(
    layer("ranch-dem-v2", "webmercator"),
    layer("ranch-dem-v10", "webmercator"),
    layer("ranch-dem-v3", "webmercator"),
    matrixSet("webmercator", 16),
  ), base);
  assert.equal(dem?.id, "ranch-dem-v10");
});

test("DEM tiles from another host or an unknown matrix set are ignored", () => {
  assert.equal(findDemLayer(capabilities(
    layer("ranch-dem-v1", "webmercator", "https://elsewhere.example/{TileMatrix}/{TileCol}/{TileRow}.png"),
    matrixSet("webmercator", 16),
  ), base), undefined);
  assert.equal(findDemLayer(capabilities(layer("ranch-dem-v1", "missing"), matrixSet("webmercator", 16)), base), undefined);
  assert.equal(findDemLayer(capabilities(layer("ranch-dem-v1", "webmercator"), matrixSet("webmercator", 16, 300)), base), undefined);
});
