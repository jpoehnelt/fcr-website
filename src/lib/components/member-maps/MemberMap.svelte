<script lang="ts">
  import type { FeatureGroup, LatLngBounds, Layer, Map as LeafletMap, PathOptions, TileLayer } from "leaflet";
  import "leaflet/dist/leaflet.css";
  import { untrack } from "svelte";
  import type { MemberMapLayer } from "$lib/server/member-map";

  type MapView = "ranch" | "all";

  let { layers, qgisTiles = false }: { layers: MemberMapLayer[]; qgisTiles?: boolean } = $props();
  let target = $state<HTMLDivElement>();
  let view = $state<{
    map: LeafletMap;
    fit: (target: MapView) => void;
    topo: TileLayer;
    qgis?: TileLayer;
    overlays: Map<string, FeatureGroup>;
  }>();
  let hidden = $state<string[]>(["osm-roads", "osm-water"]);
  let showTopo = $state(true);
  let showQgis = $state(true);
  let failed = $state(false);
  let activeView = $state<MapView>("ranch");
  const fallbackColors = ["--fcr-creek-deep", "--fcr-cliff-deep", "--fcr-ponderosa", "--fcr-charcoal-soft"];
  const colorByLayer = new Map([
    ["ranch-common-land", "--fcr-ponderosa"],
    ["osm-nearby-paths", "--fcr-map-trail"],
    ["osm-restricted-paths", "--fcr-cliff-deep"],
    ["osm-roads", "--fcr-charcoal-soft"],
    ["osm-water", "--fcr-creek"],
  ]);
  const ranchId = "ranch-common-land";
  // The county common-property parcel, used to frame the map when no
  // published geometry is available.
  const ranchFallback: [[number, number], [number, number]] = [[37.3679, -107.8722], [37.4013, -107.8498]];
  const topoSource = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer";
  const hasOsm = $derived(layers.some(({ source }) => source === "openstreetmap"));
  const hasCounty = $derived(layers.some(({ source }) => source === "county-gis"));
  const hasRanch = $derived(layers.some(({ id }) => id === ranchId));

  function colorToken(id: string, index: number) {
    return colorByLayer.get(id) ?? fallbackColors[index % fallbackColors.length];
  }

  function isArea(layer: MemberMapLayer) {
    return layer.data.features.every(({ geometry }) => geometry.type.endsWith("Polygon"));
  }

  const lineWeights = new Map([
    ["osm-nearby-paths", 3],
    ["osm-restricted-paths", 3],
    ["osm-roads", 2.5],
    ["osm-water", 2],
  ]);

  function outerRings(layer: MemberMapLayer) {
    return layer.data.features.flatMap(({ geometry }) => {
      if (geometry.type === "Polygon") return [geometry.coordinates[0]];
      if (geometry.type === "MultiPolygon") return geometry.coordinates.map((polygon) => polygon[0]);
      return [];
    });
  }

  function isDashed(layer: MemberMapLayer) {
    return layer.id === "osm-restricted-paths";
  }

  $effect(() => {
    const container = target;
    const sourceLayers = layers;
    const withQgis = qgisTiles;
    if (!container) return;

    let disposed = false;
    let map: LeafletMap | undefined;
    failed = false;

    void import("leaflet").then((leaflet) => {
      if (disposed) return;
      const styles = getComputedStyle(container);
      const halo = styles.getPropertyValue("--fcr-snow").trim();
      const activeMap = leaflet.map(container, {
        attributionControl: false,
        maxZoom: 20,
        scrollWheelZoom: false,
        zoomAnimation: false,
        fadeAnimation: false,
        markerZoomAnimation: false,
      });
      map = activeMap;
      const topo = leaflet.tileLayer(`${topoSource}/tile/{z}/{y}/{x}`, {
        maxNativeZoom: 16,
        maxZoom: 20,
        noWrap: true,
        referrerPolicy: "no-referrer",
      });
      // Rendered by QGIS Server and proxied by the Worker for signed-in members.
      const qgis = withQgis
        ? leaflet.tileLayer("/members/maps/tiles/{z}/{x}/{y}.png", {
          minZoom: 10, maxNativeZoom: 19, maxZoom: 20, noWrap: true,
        })
        : undefined;
      leaflet.control.scale({ imperial: true, metric: false, position: "bottomright" }).addTo(activeMap);
      const overlays = new Map<string, FeatureGroup>();
      const bounds = leaflet.latLngBounds([]);
      let ranchBounds: LatLngBounds | undefined;

      // Fixed stacking: mask and fills, then line casings, lines, and the
      // Ranch boundary on top, whatever order layers are toggled in.
      for (const [pane, zIndex] of [["fcr-fill", 350], ["fcr-casing", 410], ["fcr-line", 420], ["fcr-boundary", 430]] as const) {
        activeMap.createPane(pane).style.zIndex = String(zIndex);
      }
      const casingStyle = (weight: number): PathOptions => ({
        color: halo, weight: weight + 3, opacity: 0.9, fill: false, lineCap: "round", lineJoin: "round",
      });

      for (const [index, layer] of sourceLayers.entries()) {
        const color = styles.getPropertyValue(colorToken(layer.id, index)).trim();
        const parts: Layer[] = [];
        let extent: LatLngBounds;

        if (isArea(layer)) {
          // Fill respects holes such as private lots, but only the outer
          // boundary gets a stroke so the holes do not read as features.
          const outer = outerRings(layer).map((ring) => ring.map(([lng, lat]) => leaflet.latLng(lat, lng)));
          if (layer.id === ranchId) {
            // Soften everything outside the Ranch so its boundary leads.
            const world = [[-90, -180], [-90, 180], [90, 180], [90, -180]].map(([lat, lng]) => leaflet.latLng(lat, lng));
            parts.push(leaflet.polygon([world, ...outer], {
              stroke: false, fillColor: halo, fillOpacity: 0.5, interactive: false, pane: "fcr-fill",
            }));
          }
          const outline = leaflet.polyline(outer, { color, weight: 3, lineJoin: "round", interactive: false, pane: "fcr-boundary" });
          extent = outline.getBounds();
          parts.push(
            leaflet.geoJSON(layer.data, {
              style: { stroke: false, fillColor: color, fillOpacity: 0.06 }, interactive: false, pane: "fcr-fill",
            }),
            leaflet.polyline(outer, { ...casingStyle(3), interactive: false, pane: "fcr-boundary" }),
            outline,
          );
          if (layer.id === ranchId) ranchBounds = extent;
        } else {
          const weight = lineWeights.get(layer.id) ?? 3;
          const style: PathOptions = { color, weight, fill: false, lineCap: "round", lineJoin: "round" };
          if (isDashed(layer)) style.dashArray = "1 6";
          // A light casing keeps lines legible over topo contours and hillshade.
          const line = leaflet.geoJSON(layer.data, {
            style,
            interactive: false,
            pane: "fcr-line",
            pointToLayer: (_feature, location) => leaflet.circleMarker(location, {
              color: halo, weight: 2, fillColor: color, radius: 6, fillOpacity: 1, pane: "fcr-line",
            }),
          });
          extent = line.getBounds();
          parts.push(
            leaflet.geoJSON(layer.data, {
              style: casingStyle(weight),
              filter: ({ geometry }) => !geometry.type.endsWith("Point"),
              interactive: false,
              pane: "fcr-casing",
            }),
            line,
          );
        }

        const group = leaflet.featureGroup(parts);
        overlays.set(layer.id, group);
        // Measure drawn features, not the world-sized Ranch mask.
        bounds.extend(extent);
      }

      // Streams and roads can run for miles, so the wider view is a margin
      // around the Ranch rather than the extent of every feature.
      const fit = (target: MapView) => {
        const frame = ranchBounds ?? (bounds.isValid() ? bounds : leaflet.latLngBounds(ranchFallback));
        const area = target === "ranch" ? frame : frame.pad(1.25);
        activeMap.fitBounds(area, { padding: [32, 32], maxZoom: 17, animate: false });
      };
      fit(untrack(() => activeView));
      view = { map: activeMap, fit, overlays, topo, qgis };
    }).catch(() => {
      if (disposed) return;
      map?.remove();
      map = undefined;
      view = undefined;
      failed = true;
    });

    return () => {
      disposed = true;
      map?.remove();
      view = undefined;
    };
  });

  $effect(() => {
    if (!view) return;
    if (showTopo) view.topo.addTo(view.map);
    else view.topo.remove();
    if (view.qgis && showQgis) view.qgis.addTo(view.map);
    else view.qgis?.remove();
    for (const [id, overlay] of view.overlays) {
      if (hidden.includes(id)) overlay.remove();
      else overlay.addTo(view.map);
    }
  });

  function toggleLayer(id: string, visible: boolean) {
    hidden = visible ? hidden.filter((value) => value !== id) : [...hidden, id];
  }

  function showView(next: MapView) {
    activeView = next;
    view?.fit(next);
  }
</script>

<div class="member-map">
  {#if hasRanch}
    <div class="map-toolbar" role="group" aria-label="Map view">
      <button type="button" aria-pressed={activeView === "ranch"} disabled={!view} onclick={() => showView("ranch")}>
        Ranch
      </button>
      <button type="button" aria-pressed={activeView === "all"} disabled={!view} onclick={() => showView("all")}>
        Surrounding area
      </button>
    </div>
  {/if}

  <div class="map-frame">
    {#if failed}
      <p class="map-message" role="alert">The map could not load. Refresh the page to try again.</p>
    {:else}
      <div class="map-canvas" class:no-topo={!showTopo} bind:this={target} role="region" aria-label="Interactive Ranch map"></div>
      <noscript><p class="map-message">Enable JavaScript to use the interactive map.</p></noscript>
      {#if !view}
        <p class="map-message" role="status">Loading map…</p>
      {/if}
    {/if}

    <details class="map-legend" open>
      <summary>Layers</summary>
      <fieldset disabled={!view}>
      <legend class="sr-only">Map layers</legend>
      <ul>
        {#each layers as layer, index (layer.id)}
          <li>
            <label>
              <input
                type="checkbox"
                checked={!hidden.includes(layer.id)}
                onchange={(event) => toggleLayer(layer.id, event.currentTarget.checked)}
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
      </ul>
      {#if qgisTiles}
        <label class="qgis">
          <input type="checkbox" bind:checked={showQgis} />
          <span class="swatch area tiles" aria-hidden="true"></span>
          <span class="name">Ranch map (QGIS)</span>
        </label>
      {/if}
      <label class="basemap">
        <input type="checkbox" bind:checked={showTopo} />
        <span class="name">Topographic basemap</span>
      </label>
      </fieldset>
    </details>
  </div>

  <p class="map-credits">
    <span>Sources:</span>
    <a href={topoSource}>USGS The National Map</a>
    {#if hasOsm}
      <span aria-hidden="true">·</span>
      <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors, ODbL</a>
    {/if}
    {#if hasCounty}
      <span aria-hidden="true">·</span>
      <a href="https://gis.lpcgov.org/arcgis/rest/services/Operational_Layers/Parcels_Search_and_Select/MapServer/0">La Plata County GIS</a>
    {/if}
  </p>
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

  .map-toolbar button:hover:not(:disabled) {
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
    height: clamp(22rem, 62svh, 38rem);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--fcr-aspen);
    box-shadow: var(--shadow-sm);
    overflow: hidden;
    isolation: isolate;
  }

  .map-canvas.no-topo {
    background:
      radial-gradient(circle, var(--fcr-aspen-line) 1px, transparent 1px) 0 0 / 18px 18px,
      var(--fcr-aspen);
  }

  .map-message {
    position: absolute;
    inset: var(--space-4) auto auto var(--space-4);
    z-index: 1;
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
    background: var(--card);
    box-shadow: var(--shadow-sm);
    font-size: var(--text-sm);
  }

  /* Legend: below the map on narrow screens, floating over it on wide ones. */
  .map-legend {
    min-width: 0;
    margin: 0;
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
      z-index: 1;
      width: 16rem;
      background: color-mix(in srgb, var(--card) 92%, transparent);
      box-shadow: var(--shadow-md);
      backdrop-filter: blur(6px);
    }
  }

  fieldset {
    min-width: 0;
    margin: var(--space-2) 0 0;
    padding: 0;
    border: 0;
  }

  fieldset:disabled {
    opacity: 0.7;
  }

  /* Collapsible so the legend can be moved out of the way on the map. */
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

  details:not([open]).map-legend {
    padding-bottom: var(--space-3);
  }

  ul {
    display: grid;
    gap: 1px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  label {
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

  label:hover {
    background: var(--muted);
  }

  fieldset:disabled label {
    cursor: default;
  }

  fieldset:disabled label:hover {
    background: none;
  }

  .name {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  label:has(input:not(:checked)) .name,
  label:has(input:not(:checked)) .swatch {
    opacity: 0.55;
  }

  input {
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
    border-top-style: dashed;
  }

  .swatch.area {
    height: 0.875rem;
    border: 2px solid currentColor;
    background: color-mix(in srgb, currentColor 18%, transparent);
  }

  .swatch.tiles {
    color: var(--fcr-ponderosa);
    background:
      linear-gradient(135deg, transparent 45%, var(--fcr-map-trail) 45% 60%, transparent 60%),
      color-mix(in srgb, currentColor 18%, transparent);
  }

  .basemap {
    margin-top: var(--space-2);
    padding-top: var(--space-2);
    border-top: 1px solid var(--border);
    border-radius: 0 0 var(--radius-sm) var(--radius-sm);
  }

  .map-credits {
    display: flex;
    flex-wrap: wrap;
    column-gap: var(--space-2);
    margin: var(--space-3) 0 0;
    font-size: var(--text-xs);
    color: var(--muted-foreground);
  }

  /* Match Leaflet's built-in controls to the site's buttons. */
  .map-canvas :global(.leaflet-bar) {
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-md);
    overflow: hidden;
  }

  .map-canvas :global(.leaflet-bar a) {
    width: 2.25rem;
    height: 2.25rem;
    border-color: var(--border);
    background: var(--card);
    color: var(--foreground);
    font: 600 1.25rem/2.25rem system-ui, sans-serif;
  }

  .map-canvas :global(.leaflet-bar a:hover) {
    background: var(--muted);
  }

  .map-canvas :global(.leaflet-control-scale-line) {
    border-color: var(--fcr-charcoal-soft);
    background: color-mix(in srgb, var(--card) 85%, transparent);
    color: var(--foreground);
    font-size: 0.6875rem;
  }
</style>
