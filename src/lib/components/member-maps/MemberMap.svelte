<script lang="ts">
  import "maplibre-gl/dist/maplibre-gl.css";
  // MapLibre resolves its worker relative to its own module, which a bundle
  // breaks; give it the URL of the emitted worker file instead.
  import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
  import type {
    ExpressionSpecification,
    LayerSpecification,
    LngLatBoundsLike,
    Map as MapLibreMap,
    SourceSpecification,
  } from "maplibre-gl";
  import { untrack } from "svelte";
  import type { MemberMapLayer } from "$lib/server/member-map";

  type MapView = "ranch" | "all";
  type Basemap = "topo" | "imagery" | "none";
  type Bounds = [[number, number], [number, number]];
  type Position = number[];

  let { layers, qgisLayers = [] }: { layers: MemberMapLayer[]; qgisLayers?: string[] } = $props();

  let frame = $state<HTMLDivElement>();
  let target = $state<HTMLDivElement>();
  let map = $state.raw<MapLibreMap>();
  let ready = $state(false);
  let failed = $state<string>();
  let basemap = $state<Basemap>("topo");
  let hidden = $state<string[]>(["osm-roads", "osm-water"]);
  let qgisHidden = $state<number[]>([]);
  let activeView = $state<MapView>("ranch");

  const ranchId = "ranch-common-land";
  // Basemaps cached for the Ranch area by the site's public WMTS
  // (https://ogc.fallscreekranch.org/wmts/1.0.0/WMTSCapabilities.xml): USGS
  // Topo through zoom 16 and La Plata County's 2025 aerial from zoom 11 to 20.
  // TileMatrix identifiers are two digits, so {z} matches from zoom 10 up.
  const wmts = "https://ogc.fallscreekranch.org/wmts";
  const topoTiles = `${wmts}/ranch-topo-v1/webmercator/{z}/{x}/{y}.png`;
  const aerialTiles = `${wmts}/county-aerial-2025-v1/webmercator-aerial/{z}/{x}/{y}.jpeg`;
  const topoExtent: [number, number, number, number] = [-107.9159, 37.3336, -107.806035, 37.435774];
  // The county common-property parcel, used to frame the map when no
  // published geometry is available.
  const ranchFallback: Bounds = [[-107.8722, 37.3679], [-107.8498, 37.4013]];
  const fallbackColors = ["--fcr-creek-deep", "--fcr-cliff-deep", "--fcr-ponderosa", "--fcr-charcoal-soft"];
  const colorByLayer = new Map([
    ["ranch-common-land", "--fcr-ponderosa"],
    ["osm-nearby-paths", "--fcr-map-trail"],
    ["osm-restricted-paths", "--fcr-cliff-deep"],
    ["osm-roads", "--fcr-charcoal-soft"],
    ["osm-water", "--fcr-creek"],
  ]);
  const lineWidths = new Map([
    ["osm-nearby-paths", 3],
    ["osm-restricted-paths", 3],
    ["osm-roads", 2.5],
    ["osm-water", 2],
  ]);
  const credits = {
    usgs: '<a href="https://www.usgs.gov/programs/national-geospatial-program/national-map">USGS The National Map</a>',
    openstreetmap: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>',
    "county-gis": '<a href="https://gis.lpcgov.org/">La Plata County GIS</a>',
    aerial: '<a href="https://gis.lpcgov.org/">La Plata County 2025 aerial</a>',
  };

  const hasRanch = $derived(layers.some(({ id }) => id === ranchId));

  function colorToken(id: string, index: number) {
    return colorByLayer.get(id) ?? fallbackColors[index % fallbackColors.length];
  }

  function isArea(layer: MemberMapLayer) {
    return layer.data.features.every(({ geometry }) => geometry.type.endsWith("Polygon"));
  }

  function isDashed(layer: MemberMapLayer) {
    return layer.id === "osm-restricted-paths";
  }

  function outerRings(layer: MemberMapLayer): Position[][] {
    return layer.data.features.flatMap(({ geometry }) => {
      if (geometry.type === "Polygon") return [geometry.coordinates[0]];
      if (geometry.type === "MultiPolygon") return geometry.coordinates.map((polygon) => polygon[0]);
      return [];
    });
  }

  function extent(layerList: MemberMapLayer[]): Bounds | undefined {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const visit = (value: unknown): void => {
      if (!Array.isArray(value)) return;
      if (typeof value[0] === "number") {
        const [x, y] = value as number[];
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      } else value.forEach(visit);
    };
    for (const layer of layerList) for (const { geometry } of layer.data.features) visit(geometry.coordinates);
    return Number.isFinite(minX) ? [[minX, minY], [maxX, maxY]] : undefined;
  }

  function padded([[w, s], [e, n]]: Bounds, ratio: number): Bounds {
    const dx = (e - w) * ratio, dy = (n - s) * ratio;
    return [[w - dx, s - dy], [e + dx, n + dy]];
  }

  // Streams and roads can run for miles, so the wider view is a margin around
  // the Ranch rather than the extent of every feature.
  function viewBounds(next: MapView): LngLatBoundsLike {
    const ranch = layers.find(({ id }) => id === ranchId);
    const base = (ranch && extent([ranch])) ?? extent(layers) ?? ranchFallback;
    if (next === "ranch") return base;
    // Stay inside the cached topo so the edges of the view are never blank.
    const [[w, south], [e, north]] = padded(base, 1.25);
    const [minX, minY, maxX, maxY] = topoExtent;
    return [[Math.max(w, minX), Math.max(south, minY)], [Math.min(e, maxX), Math.min(north, maxY)]];
  }

  const visibility = (visible: boolean) => (visible ? "visible" : "none");
  const width = (base: number): ExpressionSpecification =>
    ["interpolate", ["linear"], ["zoom"], 11, base * 0.55, 15, base, 18, base * 1.6];
  const notPoints: ExpressionSpecification = ["!", ["in", ["geometry-type"], ["literal", ["Point", "MultiPoint"]]]];
  const points: ExpressionSpecification = ["in", ["geometry-type"], ["literal", ["Point", "MultiPoint"]]];

  function buildStyle(styles: CSSStyleDeclaration, origin: string) {
    const token = (name: string) => styles.getPropertyValue(name).trim();
    const halo = token("--fcr-snow");
    // Both basemaps are 256 px tiles at 96 dpi. On high-density screens, draw
    // each at half size so the next zoom level fills the pixels: lines, labels,
    // and photo detail stay sharp instead of being stretched twice over.
    const basemapTile = devicePixelRatio >= 1.5 ? 128 : 256;
    const sources: Record<string, SourceSpecification> = {
      topo: {
        type: "raster",
        tiles: [topoTiles],
        tileSize: basemapTile,
        bounds: topoExtent,
        minzoom: 10,
        maxzoom: 16,
        attribution: credits.usgs,
      },
      imagery: {
        type: "raster",
        tiles: [aerialTiles],
        tileSize: basemapTile,
        bounds: topoExtent,
        minzoom: 11,
        maxzoom: 20,
        attribution: credits.aerial,
      },
    };
    const style: LayerSpecification[] = [
      { id: "background", type: "background", paint: { "background-color": token("--fcr-aspen") } },
      { id: "topo", type: "raster", source: "topo" },
      { id: "imagery", type: "raster", source: "imagery", layout: { visibility: "none" } },
    ];

    // QGIS layers, drawn in the approved order, tiled by the Worker.
    qgisLayers.forEach((_name, index) => {
      sources[`qgis-${index}`] = {
        type: "raster",
        tiles: [`${origin}/members/maps/tiles/${index}/{z}/{x}/{y}.png`],
        tileSize: 256,
        minzoom: 10,
        maxzoom: 19,
      };
      style.push({ id: `qgis-${index}`, type: "raster", source: `qgis-${index}` });
    });

    const fills: LayerSpecification[] = [];
    const casings: LayerSpecification[] = [];
    const lines: LayerSpecification[] = [];
    const outlines: LayerSpecification[] = [];

    layers.forEach((layer, index) => {
      const color = token(colorToken(layer.id, index));
      const attribution = layer.source ? credits[layer.source] : undefined;
      sources[layer.id] = { type: "geojson", data: layer.data, attribution };

      if (isArea(layer)) {
        const outline = { type: "MultiLineString" as const, coordinates: outerRings(layer) };
        sources[`${layer.id}-outline`] = { type: "geojson", data: outline };
        if (layer.id === ranchId) {
          // Soften everything outside the Ranch so its boundary leads.
          const world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
          sources["ranch-mask"] = { type: "geojson", data: { type: "Polygon", coordinates: [world, ...outline.coordinates] } };
          fills.push({ id: "ranch-mask", type: "fill", source: "ranch-mask", metadata: { owner: layer.id }, paint: { "fill-color": halo, "fill-opacity": 0.5 } });
        }
        // Fill respects holes such as private lots; only the outer boundary
        // is stroked so the holes do not read as features.
        fills.push({ id: `${layer.id}-fill`, type: "fill", source: layer.id, metadata: { owner: layer.id }, paint: { "fill-color": color, "fill-opacity": 0.06 } });
        outlines.push(
          { id: `${layer.id}-casing`, type: "line", source: `${layer.id}-outline`, metadata: { owner: layer.id }, layout: { "line-join": "round" }, paint: { "line-color": halo, "line-width": width(6), "line-opacity": 0.9 } },
          { id: `${layer.id}-line`, type: "line", source: `${layer.id}-outline`, metadata: { owner: layer.id }, layout: { "line-join": "round" }, paint: { "line-color": color, "line-width": width(3) } },
        );
        return;
      }

      const base = lineWidths.get(layer.id) ?? 3;
      // A light casing keeps lines legible over contours, hillshade, and imagery.
      casings.push({ id: `${layer.id}-casing`, type: "line", source: layer.id, filter: notPoints, metadata: { owner: layer.id }, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": halo, "line-width": width(base + 3), "line-opacity": 0.9 } });
      lines.push(
        { id: `${layer.id}-line`, type: "line", source: layer.id, filter: notPoints, metadata: { owner: layer.id }, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": color, "line-width": width(base), ...(isDashed(layer) ? { "line-dasharray": [0.1, 2] } : {}) } },
        { id: `${layer.id}-point`, type: "circle", source: layer.id, filter: points, metadata: { owner: layer.id }, paint: { "circle-color": color, "circle-radius": 6, "circle-stroke-color": halo, "circle-stroke-width": 2 } },
      );
    });

    return { version: 8 as const, sources, layers: [...style, ...fills, ...casings, ...lines, ...outlines] };
  }

  $effect(() => {
    const container = target;
    if (!container) return;
    let disposed = false;
    let instance: MapLibreMap | undefined;
    failed = undefined;

    void import("maplibre-gl").then((maplibre) => {
      if (disposed) return;
      maplibre.setWorkerUrl(workerUrl);
      const created = new maplibre.Map({
        container,
        style: untrack(() => buildStyle(getComputedStyle(container), location.origin)),
        bounds: untrack(() => viewBounds(activeView)),
        fitBoundsOptions: { padding: 40, maxZoom: 17 },
        // The cached basemaps cover the Ranch and its surroundings; the county
        // aerial starts at zoom 11.
        minZoom: 11,
        maxZoom: 19,
        maxBounds: [[topoExtent[0], topoExtent[1]], [topoExtent[2], topoExtent[3]]],
        maxPitch: 0,
        // Page scrolling stays normal; zoom needs Ctrl/⌘ + scroll or two fingers.
        cooperativeGestures: true,
        attributionControl: false,
      });
      instance = created;
      created.addControl(new maplibre.NavigationControl({ visualizePitch: false }), "top-left");
      created.addControl(new maplibre.GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        trackUserLocation: true,
      }), "top-left");
      if (frame) created.addControl(new maplibre.FullscreenControl({ container: frame }), "top-left");
      // Credits stay written out on wide maps and fold behind ⓘ on narrow ones.
      const compact = container.clientWidth < 640;
      created.addControl(new maplibre.AttributionControl({ compact }), "bottom-right");
      created.addControl(new maplibre.ScaleControl({ unit: "imperial", maxWidth: 120 }), "bottom-left");
      created.on("load", () => {
        if (disposed) return;
        // Folded credits start closed instead of covering the scale bar
        // until the first drag.
        if (compact) {
          const credits = container.querySelector(".maplibregl-ctrl-attrib.maplibregl-compact");
          credits?.classList.remove("maplibregl-compact-show");
          credits?.removeAttribute("open");
        }
        map = created;
        ready = true;
      });
    }).catch(() => {
      if (disposed) return;
      instance?.remove();
      failed = "Your browser could not display the interactive map. Try another browser, or refresh to try again.";
    });

    return () => {
      disposed = true;
      instance?.remove();
      map = undefined;
      ready = false;
    };
  });

  // Keep layer visibility and the mask in step with the controls.
  $effect(() => {
    if (!map || !ready) return;
    const instance = map;
    instance.setLayoutProperty("topo", "visibility", visibility(basemap === "topo"));
    instance.setLayoutProperty("imagery", "visibility", visibility(basemap === "imagery"));
    qgisLayers.forEach((_name, index) => {
      instance.setLayoutProperty(`qgis-${index}`, "visibility", visibility(!qgisHidden.includes(index)));
    });
    for (const layer of instance.getStyle().layers) {
      const owner = (layer.metadata as { owner?: string } | undefined)?.owner;
      if (owner) instance.setLayoutProperty(layer.id, "visibility", visibility(!hidden.includes(owner)));
    }
    if (instance.getLayer("ranch-mask")) {
      // Over imagery, darken rather than whiten the land outside the Ranch,
      // and switch the boundary to a light color that reads on dark ground.
      const imagery = basemap === "imagery";
      const token = (name: string) => getComputedStyle(instance.getContainer()).getPropertyValue(name).trim();
      instance.setPaintProperty("ranch-mask", "fill-color", imagery ? "#000000" : token("--fcr-snow"));
      instance.setPaintProperty("ranch-mask", "fill-opacity", imagery ? 0.35 : 0.5);
      instance.setPaintProperty(`${ranchId}-line`, "line-color", token(imagery ? "--fcr-meadow" : "--fcr-ponderosa"));
      instance.setPaintProperty(`${ranchId}-casing`, "line-color", imagery ? "#000000" : token("--fcr-snow"));
      instance.setPaintProperty(`${ranchId}-casing`, "line-opacity", imagery ? 0.45 : 0.9);
    }
  });

  function toggle(list: string[], id: string, visible: boolean) {
    return visible ? list.filter((value) => value !== id) : [...list, id];
  }

  function toggleQgis(index: number, visible: boolean) {
    qgisHidden = visible ? qgisHidden.filter((value) => value !== index) : [...qgisHidden, index];
  }

  function showView(next: MapView) {
    activeView = next;
    map?.fitBounds(viewBounds(next), { padding: 40, maxZoom: 17 });
  }

  // QGIS legends are rendered at 192 DPI; show them at their 96 DPI size.
  function halveLegend(event: Event) {
    const image = event.currentTarget as HTMLImageElement;
    image.style.width = `${image.naturalWidth / 2}px`;
  }
</script>

<div class="member-map">
  {#if hasRanch}
    <div class="map-toolbar" role="group" aria-label="Map view">
      <button type="button" aria-pressed={activeView === "ranch"} disabled={!ready} onclick={() => showView("ranch")}>
        Ranch
      </button>
      <button type="button" aria-pressed={activeView === "all"} disabled={!ready} onclick={() => showView("all")}>
        Surrounding area
      </button>
    </div>
  {/if}

  <div class="map-frame" bind:this={frame}>
    {#if failed}
      <p class="map-message" role="alert">{failed}</p>
    {:else}
      <div class="map-canvas" bind:this={target} role="region" aria-label="Interactive Ranch map"></div>
      <noscript><p class="map-message">Enable JavaScript to use the interactive map.</p></noscript>
      {#if !ready}
        <p class="map-message" role="status">Loading map…</p>
      {/if}
    {/if}

    <details class="map-legend" open>
      <summary>Map layers</summary>
      <div class="legend-body">
        <fieldset class="basemaps" disabled={!ready}>
          <legend>Basemap</legend>
          <div class="segmented">
            {#each [["topo", "Topo"], ["imagery", "Satellite"], ["none", "None"]] as [value, label] (value)}
              <label>
                <input type="radio" name="basemap" {value} bind:group={basemap} />
                <span>{label}</span>
              </label>
            {/each}
          </div>
        </fieldset>

        <fieldset disabled={!ready}>
          <legend>Layers</legend>
          <ul>
            {#each layers as layer, index (layer.id)}
              <li>
                <label class="layer">
                  <input
                    type="checkbox"
                    checked={!hidden.includes(layer.id)}
                    onchange={(event) => (hidden = toggle(hidden, layer.id, event.currentTarget.checked))}
                  />
                  <span
                    class="swatch"
                    class:area={isArea(layer)}
                    class:dashed={isDashed(layer)}
                    style:color={`var(${colorToken(layer.id, index)})`}
                    aria-hidden="true"
                  ></span>
                  <span class="name">{layer.title}</span>
                </label>
              </li>
            {/each}
            {#each qgisLayers as name, index (index)}
              <li>
                <label class="layer">
                  <input
                    type="checkbox"
                    checked={!qgisHidden.includes(index)}
                    onchange={(event) => toggleQgis(index, event.currentTarget.checked)}
                  />
                  <span class="name">{name}</span>
                </label>
                {#if !qgisHidden.includes(index)}
                  <img
                    class="legend-image"
                    src={`/members/maps/legend/${index}.png`}
                    alt={`Legend for ${name}`}
                    loading="lazy"
                    onload={halveLegend}
                  />
                {/if}
              </li>
            {/each}
          </ul>
        </fieldset>
      </div>
    </details>
  </div>
</div>

<style>
  .member-map {
    container-type: inline-size;
  }

  /* View switch: a compact segmented control above the map. */
  .map-toolbar {
    display: inline-flex;
    margin-bottom: var(--space-3);
    padding: 3px;
    gap: 3px;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--card);
  }

  .map-toolbar button {
    padding: var(--space-1) var(--space-3);
    border-radius: calc(var(--radius-md) - 3px);
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--muted-foreground);
    transition: background-color 120ms, color 120ms;
  }

  .map-toolbar button:not([aria-pressed="true"]):hover:not(:disabled) {
    color: var(--foreground);
    background: var(--muted);
  }

  .map-toolbar button[aria-pressed="true"] {
    color: var(--primary-foreground);
    background: var(--primary);
  }

  .map-toolbar button:focus-visible {
    outline: 2px solid var(--ring);
    outline-offset: 2px;
  }

  .map-toolbar button:disabled {
    opacity: 0.6;
  }

  .map-frame {
    position: relative;
    display: grid;
    gap: var(--space-3);
  }

  .map-canvas {
    height: clamp(24rem, 68svh, 44rem);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--fcr-aspen);
    box-shadow: var(--shadow-sm);
    overflow: hidden;
  }

  /* Full screen covers the map and its layer panel together. */
  .map-frame:fullscreen {
    display: block;
    background: var(--fcr-aspen);
  }

  .map-frame:fullscreen .map-canvas {
    height: 100%;
    border: 0;
    border-radius: 0;
  }

  .map-message {
    position: absolute;
    inset: var(--space-4) auto auto 50%;
    z-index: 3;
    margin: 0;
    padding: var(--space-2) var(--space-3);
    transform: translateX(-50%);
    border-radius: var(--radius-md);
    background: var(--card);
    box-shadow: var(--shadow-sm);
    font-size: var(--text-sm);
  }

  /* Layer panel: below the map on narrow screens, floating over it on wide ones. */
  .map-legend {
    min-width: 0;
    padding: var(--space-3) var(--space-4) var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--card);
  }

  @container (min-width: 43rem) {
    .map-legend {
      position: absolute;
      top: var(--space-3);
      right: var(--space-3);
      z-index: 2;
      width: 17rem;
      max-height: calc(100% - 4rem);
      overflow-y: auto;
      background: color-mix(in srgb, var(--card) 94%, transparent);
      box-shadow: var(--shadow-md);
      backdrop-filter: blur(6px);
    }
  }

  .map-frame:fullscreen .map-legend {
    position: absolute;
    top: var(--space-3);
    right: var(--space-3);
    z-index: 2;
    width: min(17rem, calc(100% - 5rem));
    max-height: calc(100% - 4rem);
    overflow-y: auto;
    box-shadow: var(--shadow-md);
  }

  details:not([open]).map-legend {
    padding-bottom: var(--space-3);
  }

  /* Collapsible so the panel can be moved out of the way on the map. */
  summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    margin: calc(-1 * var(--space-1)) calc(-1 * var(--space-2));
    padding: var(--space-1) var(--space-2);
    border-radius: var(--radius-sm);
    cursor: pointer;
    list-style: none;
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted-foreground);
  }

  summary::-webkit-details-marker {
    display: none;
  }

  summary::after {
    content: "";
    width: 0.45rem;
    height: 0.45rem;
    border-right: 2px solid currentColor;
    border-bottom: 2px solid currentColor;
    transform: translateY(-2px) rotate(45deg);
    transition: transform 120ms;
  }

  details:not([open]) summary::after {
    transform: translateY(1px) rotate(-135deg);
  }

  summary:hover {
    color: var(--foreground);
  }

  summary:focus-visible {
    outline: 2px solid var(--ring);
    outline-offset: 2px;
  }

  .legend-body {
    display: grid;
    gap: var(--space-3);
    margin-top: var(--space-3);
  }

  fieldset {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  fieldset:disabled {
    opacity: 0.7;
  }

  legend {
    margin-bottom: var(--space-2);
    padding: 0;
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--muted-foreground);
  }

  .segmented {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    padding: 3px;
    gap: 3px;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--background);
  }

  .segmented label {
    position: relative;
    display: block;
    cursor: pointer;
  }

  .segmented input {
    position: absolute;
    opacity: 0;
    inset: 0;
    cursor: pointer;
  }

  .segmented span {
    display: block;
    padding: var(--space-1) var(--space-2);
    border-radius: calc(var(--radius-md) - 3px);
    text-align: center;
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--muted-foreground);
  }

  .segmented label:hover span {
    color: var(--foreground);
  }

  .segmented input:checked + span {
    background: var(--primary);
    color: var(--primary-foreground);
  }

  .segmented input:focus-visible + span {
    outline: 2px solid var(--ring);
    outline-offset: 1px;
  }

  ul {
    display: grid;
    gap: 1px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .layer {
    display: flex;
    min-width: 0;
    align-items: center;
    gap: var(--space-2);
    margin-inline: calc(-1 * var(--space-2));
    padding: var(--space-1) var(--space-2);
    border-radius: var(--radius-sm);
    font-size: var(--text-sm);
    line-height: 1.3;
    cursor: pointer;
  }

  .layer:hover {
    background: var(--muted);
  }

  fieldset:disabled .layer {
    cursor: default;
  }

  fieldset:disabled .layer:hover {
    background: none;
  }

  .name {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .layer:has(input:not(:checked)) .name,
  .layer:has(input:not(:checked)) .swatch {
    opacity: 0.55;
  }

  .layer input {
    flex: none;
    width: 1rem;
    height: 1rem;
    accent-color: var(--primary);
  }

  .swatch {
    width: 1.375rem;
    flex: none;
    border-top: 3px solid currentColor;
    border-radius: 2px;
  }

  .swatch.dashed {
    border-top-style: dotted;
  }

  .swatch.area {
    height: 0.875rem;
    border: 2px solid currentColor;
    background: color-mix(in srgb, currentColor 18%, transparent);
  }

  .legend-image {
    display: block;
    max-width: 100%;
    height: auto;
    margin: 0 0 var(--space-1) calc(1rem + var(--space-2));
  }

  /* Match MapLibre's controls to the site's buttons. */
  .map-frame :global(.maplibregl-ctrl-group) {
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-md);
    overflow: hidden;
  }

  .map-frame :global(.maplibregl-ctrl-group button) {
    width: 2.25rem;
    height: 2.25rem;
  }

  .map-frame :global(.maplibregl-ctrl-group button + button) {
    border-top-color: var(--border);
  }

  .map-frame :global(.maplibregl-ctrl-scale) {
    border-color: var(--fcr-charcoal-soft);
    background: color-mix(in srgb, var(--card) 85%, transparent);
    color: var(--foreground);
    font-size: 0.6875rem;
  }

  .map-frame :global(.maplibregl-ctrl-attrib) {
    font-size: 0.6875rem;
  }

  .map-frame :global(.maplibregl-cooperative-gesture-screen) {
    font-family: inherit;
  }
</style>
