<script lang="ts">
  import "maplibre-gl/dist/maplibre-gl.css";
  // MapLibre resolves its worker relative to its own module, which a bundle
  // breaks; give it the URL of the emitted worker file instead.
  import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
  import type { LayerSpecification, Map as MapLibreMap, SourceSpecification } from "maplibre-gl";
  import { untrack } from "svelte";
  import { findDemLayer, type DemLayer } from "./wmts";

  type Basemap = "imagery" | "topo" | "none";
  type OverlayId = "public-lands" | "contours" | "parcels";
  type Overlay = {
    id: OverlayId;
    title: string;
    layer: string;
    credit: string;
    // Zoom at which the county starts drawing the layer.
    minzoom: number;
    visible: boolean;
  };

  let { qgisLayers = [] }: { qgisLayers?: string[] } = $props();

  let frame = $state<HTMLDivElement>();
  let target = $state<HTMLDivElement>();
  let map = $state.raw<MapLibreMap>();
  let ready = $state(false);
  let failed = $state<string>();
  let zoom = $state(0);
  let basemap = $state<Basemap>("imagery");
  let qgisHidden = $state<number[]>([]);
  // Set once the WMTS publishes an elevation layer; until then there is no 3D.
  let dem = $state.raw<DemLayer>();
  let view3d = $state(false);

  // Every layer comes from the Ranch's public WMTS, which caches USGS and
  // La Plata County data for the Ranch area:
  // https://ogc.fallscreekranch.org/wmts/1.0.0/WMTSCapabilities.xml
  // TileMatrix identifiers are two digits, so {z} matches from zoom 10 up.
  const wmts = "https://ogc.fallscreekranch.org/wmts";
  const extent: [number, number, number, number] = [-107.9159, 37.3336, -107.806035, 37.435774];
  // The Ranch's common property, where the map opens.
  const ranch: [[number, number], [number, number]] = [[-107.8722, 37.3679], [-107.8498, 37.4013]];
  const county = (name: string) => `<a href="https://gis.lpcgov.org/">La Plata County ${name}</a>`;
  const basemaps: [Basemap, string][] = [["imagery", "Aerial"], ["topo", "Topo"], ["none", "None"]];
  const views: [boolean, string][] = [[false, "2D"], [true, "3D"]];
  // Hills read best a little taller than life at the Ranch's scale.
  const terrain = { source: "dem", exaggeration: 1.5 };

  // Drawn bottom to top; listed in the panel top to bottom.
  let overlays = $state<Overlay[]>([
    { id: "public-lands", title: "Public lands", layer: "county-public-lands-v1", credit: county("public lands"), minzoom: 0, visible: false },
    { id: "contours", title: "5 ft contours", layer: "county-contours-5ft-v1", credit: county("contours"), minzoom: 15.5, visible: false },
    { id: "parcels", title: "Parcel lines", layer: "county-parcel-outlines-v1", credit: county("parcels"), minzoom: 0, visible: true },
  ]);

  const visibility = (visible: boolean) => (visible ? "visible" : "none");
  // Topo has nothing finer than zoom 16; the aerial and overlays go further.
  const maxZoomFor = (choice: Basemap) => (choice === "topo" ? 17 : 19);
  // County parcel lines are black; over the aerial they are drawn white.
  const parcelPaint = (choice: Basemap) => ({
    "raster-brightness-min": choice === "imagery" ? 1 : 0,
    "raster-opacity": choice === "imagery" ? 0.75 : 0.55,
  });

  function buildStyle(styles: CSSStyleDeclaration, origin: string, initial: Basemap) {
    // WMTS tiles are 256 px at 96 dpi. On high-density screens, draw each at
    // half size so the next zoom level fills the pixels: lines, labels, and
    // photo detail stay sharp instead of being stretched twice over.
    const tileSize = devicePixelRatio >= 1.5 ? 128 : 256;
    const raster = (path: string, minzoom: number, maxzoom: number, attribution: string): SourceSpecification =>
      ({ type: "raster", tiles: [`${wmts}/${path}`], tileSize, bounds: extent, minzoom, maxzoom, attribution });

    const sources: Record<string, SourceSpecification> = {
      topo: raster("ranch-topo-v1/webmercator/{z}/{x}/{y}.png", 10, 16,
        '<a href="https://www.usgs.gov/programs/national-geospatial-program/national-map">USGS The National Map</a>'),
      imagery: raster("county-aerial-2025-v1/webmercator-aerial/{z}/{x}/{y}.jpeg", 11, 20, county("2025 aerial")),
    };
    const layers: LayerSpecification[] = [
      { id: "background", type: "background", paint: { "background-color": styles.getPropertyValue("--fcr-aspen").trim() } },
      { id: "topo", type: "raster", source: "topo", layout: { visibility: visibility(initial === "topo") } },
      { id: "imagery", type: "raster", source: "imagery", layout: { visibility: visibility(initial === "imagery") } },
    ];
    for (const overlay of overlays) {
      sources[overlay.id] = raster(`${overlay.layer}/webmercator-overlay/{z}/{x}/{y}.png`, Math.floor(overlay.minzoom), 19, overlay.credit);
      layers.push({
        id: overlay.id,
        type: "raster",
        source: overlay.id,
        layout: { visibility: visibility(overlay.visible) },
        ...(overlay.id === "parcels" ? { paint: parcelPaint(initial) } : {}),
        // The county's public-land fill is opaque enough to hide the aerial.
        ...(overlay.id === "public-lands" ? { paint: { "raster-opacity": 0.6 } } : {}),
      });
    }

    // QGIS layers, drawn in the approved order, tiled by the Worker.
    qgisLayers.forEach((_name, index) => {
      sources[`qgis-${index}`] = {
        type: "raster",
        tiles: [`${origin}/members/maps/tiles/${index}/{z}/{x}/{y}.png`],
        tileSize: 256,
        minzoom: 10,
        maxzoom: 19,
      };
      layers.push({ id: `qgis-${index}`, type: "raster", source: `qgis-${index}` });
    });

    // Only visible once the map is tilted for 3D.
    const sky = {
      "sky-color": "#9fc1d6",
      "horizon-color": "#e6ece9",
      "fog-color": "#e6ece9",
      "sky-horizon-blend": 0.6,
      "atmosphere-blend": 0.4,
    };
    return { version: 8 as const, sources, layers, sky };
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
        style: untrack(() => buildStyle(getComputedStyle(container), location.origin, basemap)),
        bounds: ranch,
        fitBoundsOptions: { padding: 40, maxZoom: 17 },
        // The cached layers cover the Ranch and its surroundings; the county
        // aerial starts at zoom 11.
        minZoom: 11,
        maxZoom: untrack(() => maxZoomFor(basemap)),
        maxBounds: [[extent[0], extent[1]], [extent[2], extent[3]]],
        maxPitch: 0,
        // Page scrolling stays normal; zoom needs Ctrl/⌘ + scroll or two fingers.
        cooperativeGestures: true,
        attributionControl: false,
      });
      instance = created;
      created.addControl(new maplibre.NavigationControl({ visualizePitch: true }), "top-left");
      created.addControl(new maplibre.GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        trackUserLocation: true,
      }), "top-left");
      if (frame) created.addControl(new maplibre.FullscreenControl({ container: frame }), "top-left");
      // Credits stay written out on wide maps and fold behind ⓘ on narrow ones.
      const compact = container.clientWidth < 640;
      created.addControl(new maplibre.AttributionControl({ compact }), "bottom-right");
      created.addControl(new maplibre.ScaleControl({ unit: "imperial", maxWidth: 120 }), "bottom-left");
      created.on("zoomend", () => (zoom = created.getZoom()));
      created.on("load", () => {
        if (disposed) return;
        // Folded credits start closed instead of covering the scale bar
        // until the first drag.
        if (compact) {
          const credits = container.querySelector(".maplibregl-ctrl-attrib.maplibregl-compact");
          credits?.classList.remove("maplibregl-compact-show");
          credits?.removeAttribute("open");
        }
        zoom = created.getZoom();
        map = created;
        ready = true;
        void addTerrain(created, () => disposed);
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

  // Offers 3D once the WMTS lists an elevation layer. A missing or failed
  // capabilities document leaves the map in 2D.
  async function addTerrain(instance: MapLibreMap, disposed: () => boolean) {
    let found: DemLayer | undefined;
    try {
      const response = await fetch(`${wmts}/1.0.0/WMTSCapabilities.xml`);
      found = response.ok ? findDemLayer(await response.text(), wmts) : undefined;
    } catch {
      return;
    }
    if (!found || disposed()) return;
    const { id: _id, ...source } = found;
    instance.addSource("dem", { type: "raster-dem", encoding: "terrarium", ...source, attribution: county("elevation") });
    // Shaded relief sits under the overlays and gives Topo and None depth.
    instance.addLayer({
      id: "hillshade",
      type: "hillshade",
      source: "dem",
      layout: { visibility: "none" },
      paint: { "hillshade-exaggeration": 0.35 },
    }, overlays[0].id);
    dem = found;
  }

  // Keep the map in step with the basemap choice and layer toggles.
  $effect(() => {
    if (!map || !ready) return;
    const instance = map;
    instance.setLayoutProperty("topo", "visibility", visibility(basemap === "topo"));
    instance.setLayoutProperty("imagery", "visibility", visibility(basemap === "imagery"));
    for (const overlay of overlays) instance.setLayoutProperty(overlay.id, "visibility", visibility(overlay.visible));
    const parcels = parcelPaint(basemap);
    instance.setPaintProperty("parcels", "raster-brightness-min", parcels["raster-brightness-min"]);
    instance.setPaintProperty("parcels", "raster-opacity", parcels["raster-opacity"]);
    qgisLayers.forEach((_name, index) => {
      instance.setLayoutProperty(`qgis-${index}`, "visibility", visibility(!qgisHidden.includes(index)));
    });
    if (dem) {
      instance.setLayoutProperty("hillshade", "visibility", visibility(basemap === "none" || (view3d && basemap === "topo")));
    }
  });

  // Tilt into 3D over the terrain, and back to a flat, north-up map.
  $effect(() => {
    if (!map || !ready || !dem) return;
    const instance = map;
    const on = view3d;
    untrack(() => {
      if (on) {
        instance.setMaxPitch(75);
        instance.setTerrain(terrain);
        instance.easeTo({ pitch: 60, duration: 900 });
      } else {
        instance.setTerrain(null);
        instance.easeTo({ pitch: 0, bearing: 0, duration: 600 });
        instance.once("moveend", () => {
          if (!view3d) instance.setMaxPitch(0);
        });
      }
    });
  });

  $effect(() => {
    if (!map || !ready) return;
    map.setMaxZoom(maxZoomFor(basemap));
    // The zoom buttons refresh only on a move, so nudge one in place.
    untrack(() => map?.jumpTo({ zoom: map.getZoom() }));
  });

  function toggleQgis(index: number, visible: boolean) {
    qgisHidden = visible ? qgisHidden.filter((value) => value !== index) : [...qgisHidden, index];
  }

  // QGIS legends are rendered at 192 DPI; show them at their 96 DPI size.
  function halveLegend(event: Event) {
    const image = event.currentTarget as HTMLImageElement;
    image.style.width = `${image.naturalWidth / 2}px`;
  }
</script>

<div class="member-map">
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
            {#each basemaps as [value, label] (value)}
              <label>
                <input type="radio" name="basemap" {value} bind:group={basemap} />
                <span>{label}</span>
              </label>
            {/each}
          </div>
        </fieldset>

        {#if dem}
          <fieldset class="basemaps" disabled={!ready}>
            <legend>View</legend>
            <div class="segmented">
              {#each views as [value, label] (label)}
                <label>
                  <input type="radio" name="view" {value} bind:group={view3d} />
                  <span>{label}</span>
                </label>
              {/each}
            </div>
            {#if view3d}
              <p class="tip">Right-drag, or drag with two fingers, to tilt and turn.</p>
            {/if}
          </fieldset>
        {/if}

        <fieldset disabled={!ready}>
          <legend>Layers</legend>
          <ul>
            {#each overlays.toReversed() as overlay (overlay.id)}
              <li>
                <label class="layer">
                  <input type="checkbox" bind:checked={overlay.visible} />
                  <span class="swatch {overlay.id}" aria-hidden="true"></span>
                  <span class="name">{overlay.title}</span>
                  {#if overlay.visible && ready && zoom < overlay.minzoom}
                    <span class="hint">Zoom in to see</span>
                  {/if}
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

  /* Swatches echo how the county draws each layer. */
  .swatch {
    width: 1.375rem;
    height: 0.875rem;
    flex: none;
    border-radius: 2px;
  }

  .swatch.parcels {
    border: 1px solid var(--fcr-charcoal-soft);
    background: linear-gradient(var(--fcr-charcoal-soft), var(--fcr-charcoal-soft)) 45% 0 / 1px 100% no-repeat;
  }

  .swatch.contours {
    background:
      linear-gradient(#ffaa00, #ffaa00) 0 25% / 100% 1.5px no-repeat,
      linear-gradient(#ffaa00, #ffaa00) 0 75% / 100% 1.5px no-repeat;
  }

  .swatch.public-lands {
    border: 1px solid rgb(113 168 0);
    background: rgb(113 168 0 / 0.4);
  }

  .tip {
    margin-top: var(--space-2);
    font-size: var(--text-xs);
    color: var(--muted-foreground);
  }

  .hint {
    margin-left: auto;
    font-size: var(--text-xs);
    color: var(--muted-foreground);
    white-space: nowrap;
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
