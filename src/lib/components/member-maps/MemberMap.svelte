<script lang="ts">
  import "maplibre-gl/dist/maplibre-gl.css";
  // MapLibre resolves its worker relative to its own module, which a bundle
  // breaks; give it the URL of the emitted worker file instead.
  import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
  import type {
    ExpressionSpecification,
    LayerSpecification,
    Map as MapLibreMap,
    MapLayerMouseEvent,
    MapMouseEvent,
    Popup,
    RasterTileSource,
    SourceSpecification,
  } from "maplibre-gl";
  import { untrack } from "svelte";
  import {
    isTrailLayer,
    legendImage,
    loadRanchLayers,
    loadTrailInfo,
    mapTiles,
    mercatorMetres,
    trailInfoUrl,
    type RanchGroup,
    type RanchLayer,
    type TrailInfo,
  } from "./memberWms";
  import { loadTileJson, ogc, terrainTileJson, vectorTileJson, type TileSet } from "./tilejson";

  type MapLibre = typeof import("maplibre-gl");
  type Basemap = "imagery" | "topo" | "none";
  type OverlayId = "public-lands" | "contours" | "parcels";
  type Overlay = {
    id: OverlayId;
    title: string;
    // WMTS layer, drawn until the vector tiles take over.
    layer: string;
    // Layer in the county vector tiles.
    vector: string;
    credit: string;
    // One line under the name in the layer panel.
    detail: string;
    // Zoom from which the layer is drawn.
    minzoom: number;
    visible: boolean;
  };

  let frame = $state<HTMLDivElement>();
  let target = $state<HTMLDivElement>();
  let map = $state.raw<MapLibreMap>();
  let ready = $state(false);
  let failed = $state<string>();
  let zoom = $state(0);
  let basemap = $state<Basemap>("imagery");
  // The Ranch archive layers members may draw, under their QGIS groups, the
  // names switched on, and the group headings opened.
  let ranchGroups = $state.raw<RanchGroup[]>([]);
  const ranchLayers = $derived(ranchGroups.flatMap((group) => group.layers));
  let ranchShown = $state<string[]>([]);
  let ranchOpen = $state<string[]>([]);
  // Set once the terrain TileJSON loads; until then there is no 3D.
  let dem = $state.raw<TileSet>();
  let vectors = $state(false);
  let view3d = $state(false);
  // A short how-to shown over the map, such as how to tilt in 3D.
  let tip = $state<string>();
  let tipTimer: ReturnType<typeof setTimeout> | undefined;
  // Height from the map's top edge to the bottom of the window, in pixels.
  let fillHeight = $state<number>();
  // The on-map 3D button, kept in step with `view3d`.
  let viewButton: HTMLButtonElement | undefined;
  // The one open click popup; a newer click replaces it.
  let popup: Popup | undefined;

  // Every layer comes from the Ranch's public OGC server, which caches USGS
  // and La Plata County data within 5 km of the Ranch:
  // https://ogc.fallscreekranch.org/wmts/1.0.0/WMTSCapabilities.xml
  // WMTS TileMatrix identifiers are two digits, so {z} matches from zoom 10 up.
  const wmts = `${ogc}/wmts`;
  const extent: [number, number, number, number] = [-107.92858747, 37.32282105, -107.79337998, 37.4463172];
  // The USGS Topo extract is a little smaller than the county buffer.
  const topoExtent: [number, number, number, number] = [-107.9159, 37.3336, -107.806035, 37.435774];
  // The Ranch's common property, where the map opens.
  const ranch: [[number, number], [number, number]] = [[-107.8722, 37.3679], [-107.8498, 37.4013]];
  const minZoom = 11;
  const county = (name: string) => `<a href="https://gis.lpcgov.org/">La Plata County ${name}</a>`;
  const usgs3dep = '<a href="https://www.usgs.gov/3d-elevation-program">USGS 3DEP</a>';
  // A tile over the Ranch's common property previews each basemap.
  const preview = "15/6566/12710";
  const basemaps: { value: Basemap; label: string; image: string }[] = [
    { value: "imagery", label: "Aerial", image: `${wmts}/county-aerial-2025-v1/webmercator-aerial/${preview}.jpeg` },
    { value: "topo", label: "Topo", image: `${wmts}/ranch-topo-v1/webmercator/${preview}.png` },
    { value: "none", label: "Plain", image: `${wmts}/county-parcel-outlines-v1/webmercator-overlay/${preview}.png` },
  ];
  // Hills read best a little taller than life at the Ranch's scale.
  const terrain = { source: "dem", exaggeration: 1.5 };
  const landGreen = "rgb(113, 168, 0)";
  const contourOrange = "#ffaa00";

  // Drawn bottom to top; listed in the panel top to bottom.
  let overlays = $state<Overlay[]>([
    { id: "public-lands", title: "Public land", layer: "county-public-lands-v1", vector: "public_lands", credit: county("public lands"), detail: "Tap or click an area to see its name", minzoom: 0, visible: false },
    { id: "contours", title: "Elevation lines", layer: "county-contours-5ft-v1", vector: "contours_5ft", credit: county("contours"), detail: "A line every 5 ft of height", minzoom: 15.5, visible: false },
    { id: "parcels", title: "Property lines", layer: "county-parcel-outlines-v1", vector: "parcel_outlines", credit: county("parcels"), detail: "County parcel boundaries", minzoom: 0, visible: true },
  ]);

  // MapLibre layers drawn from the county vector tiles, per overlay.
  const vectorIds: Record<OverlayId, string[]> = {
    "public-lands": ["public-lands-fill", "public-lands-line"],
    contours: ["contours-line"],
    parcels: ["parcels-line"],
  };

  const visibility = (visible: boolean) => (visible ? "visible" : "none");
  // Topo has nothing finer than zoom 16; the aerial and overlays go further.
  const maxZoomFor = (choice: Basemap) => (choice === "topo" ? 17 : 19);
  // County parcel lines are black; over the aerial they are drawn white.
  const parcelPaint = (choice: Basemap) => ({
    "raster-brightness-min": choice === "imagery" ? 1 : 0,
    "raster-opacity": choice === "imagery" ? 0.75 : 0.55,
  });
  const titleCase = (text: string) => text.toLowerCase().replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());
  const parcelColor =(choice: Basemap) => (choice === "imagery" ? "rgba(255, 255, 255, 0.85)" : "rgba(38, 38, 38, 0.7)");

  function buildStyle(styles: CSSStyleDeclaration, initial: Basemap) {
    // WMTS tiles are 256 px at 96 dpi. On high-density screens, draw each at
    // half size so the next zoom level fills the pixels: lines, labels, and
    // photo detail stay sharp instead of being stretched twice over.
    const tileSize = devicePixelRatio >= 1.5 ? 128 : 256;
    const raster = (path: string, minzoom: number, maxzoom: number, attribution: string, bounds = extent): SourceSpecification =>
      ({ type: "raster", tiles: [`${wmts}/${path}`], tileSize, bounds, minzoom, maxzoom, attribution });

    const sources: Record<string, SourceSpecification> = {
      topo: raster("ranch-topo-v1/webmercator/{z}/{x}/{y}.png", 10, 16,
        '<a href="https://www.usgs.gov/programs/national-geospatial-program/national-map">USGS The National Map</a>', topoExtent),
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
        style: untrack(() => buildStyle(getComputedStyle(container), basemap)),
        bounds: ranch,
        fitBoundsOptions: { padding: 40, maxZoom: 17 },
        // The cached layers cover the Ranch and 5 km around it; the county
        // aerial starts at zoom 11.
        minZoom,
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
      created.addControl(buttonControl([controlButton({
        label: "Back to the Ranch",
        content: homeIcon,
        onclick: () => created.fitBounds(ranch, { padding: 40, maxZoom: 17, bearing: 0, pitch: view3d ? 60 : 0 }),
      })]), "top-left");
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
        void addVectors(maplibre, created, () => disposed);
        void addTerrain(created, () => disposed);
        void addRanchLayers(maplibre, created, () => disposed);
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
      dem = undefined;
      vectors = false;
      ranchGroups = [];
      popup = undefined;
    };
  });

  // On wide screens the map fills the window below the page header. Measure
  // from the top of the page so scrolling does not change the height.
  $effect(() => {
    const canvas = target;
    if (!canvas) return;
    const measure = () => {
      const top = canvas.getBoundingClientRect().top + scrollY;
      fillHeight = Math.round(innerHeight - top - 16);
    };
    measure();
    void document.fonts?.ready.then(measure);
    addEventListener("resize", measure);
    return () => removeEventListener("resize", measure);
  });

  // County vector tiles keep the county's full detail at every zoom, so lines
  // stay crisp and drape cleanly over 3D terrain. The WMTS overlays still draw
  // below the zoom where each vector layer starts, and everywhere if the
  // vector tiles are unavailable.
  async function addVectors(maplibre: MapLibre, instance: MapLibreMap, disposed: () => boolean) {
    const set = await loadTileJson(vectorTileJson);
    if (!set || disposed()) return;
    if (!overlays.every((overlay) => set.layers[overlay.vector])) return;
    instance.addSource("county", {
      type: "vector",
      tiles: set.tiles,
      minzoom: set.minzoom,
      maxzoom: set.maxzoom,
      ...(set.bounds ? { bounds: set.bounds } : {}),
      attribution: county("GIS"),
    });

    // True for contours on a multiple of `feet`.
    const every = (feet: number): ExpressionSpecification => ["==", ["%", ["round", ["get", "elevation_ft"]], feet], 0];
    const specs: Record<OverlayId, (minzoom: number, visible: boolean) => LayerSpecification[]> = {
      "public-lands": (minzoom, visible) => [
        { id: "public-lands-fill", type: "fill", source: "county", "source-layer": "public_lands", minzoom, layout: { visibility: visibility(visible) }, paint: { "fill-color": landGreen, "fill-opacity": 0.28 } },
        { id: "public-lands-line", type: "line", source: "county", "source-layer": "public_lands", minzoom, layout: { visibility: visibility(visible) }, paint: { "line-color": landGreen, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 1, 18, 2.5] } },
      ],
      contours: (minzoom, visible) => [
        {
          id: "contours-line",
          type: "line",
          source: "county",
          "source-layer": "contours_5ft",
          minzoom,
          layout: { visibility: visibility(visible), "line-join": "round" },
          paint: {
            "line-color": contourOrange,
            // 5 ft lines are a solid wall on the Ranch's slopes when zoomed
            // out: show every 50 ft first, then every 25 ft, then all.
            "line-opacity": [
              "interpolate", ["linear"], ["zoom"],
              15, ["case", every(50), 0.9, 0],
              16, ["case", every(50), 0.9, every(25), 0.8, 0],
              17, ["case", every(25), 0.9, 0],
              17.5, ["case", every(25), 0.9, 0.6],
            ],
            "line-width": ["interpolate", ["linear"], ["zoom"], 15, ["case", every(25), 1.2, 0.5], 19, ["case", every(25), 2, 1]],
          },
        },
      ],
      parcels: (minzoom, visible) => [
        {
          id: "parcels-line",
          type: "line",
          source: "county",
          "source-layer": "parcel_outlines",
          minzoom,
          layout: { visibility: visibility(visible), "line-join": "round" },
          paint: { "line-color": parcelColor(basemap), "line-width": ["interpolate", ["linear"], ["zoom"], 14, 0.75, 19, 2] },
        },
      ],
    };

    overlays.forEach((overlay, index) => {
      const minzoom = set.layers[overlay.vector].minzoom;
      // Draw each vector layer just above its WMTS counterpart.
      const before = overlays[index + 1]?.id ?? (instance.getLayer("ranch") ? "ranch" : undefined);
      for (const spec of specs[overlay.id](minzoom, overlay.visible)) instance.addLayer(spec, before);
      instance.setLayerZoomRange(overlay.id, 0, minzoom);
      overlay.minzoom = Math.min(overlay.minzoom, minzoom);
    });

    // Name of the public land, on click. The county stores names in capitals
    // and the land type as an agency code, so only the name is shown.
    instance.on("click", "public-lands-fill", (event: MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      if (!feature) return;
      const content = document.createElement("strong");
      content.className = "land-popup";
      content.textContent = titleCase(String(feature.properties.name || "Public land"));
      popup?.remove();
      popup = new maplibre.Popup({ closeButton: false, maxWidth: "16rem" }).setLngLat(event.lngLat).setDOMContent(content).addTo(instance);
    });
    instance.on("mouseenter", "public-lands-fill", () => (instance.getCanvas().style.cursor = "pointer"));
    instance.on("mouseleave", "public-lands-fill", () => (instance.getCanvas().style.cursor = ""));
    vectors = true;
  }

  // USGS 3DEP 1 m bare-earth terrain. If it is unavailable the map stays 2D.
  async function addTerrain(instance: MapLibreMap, disposed: () => boolean) {
    const set = await loadTileJson(terrainTileJson);
    if (!set || disposed()) return;
    instance.addSource("dem", {
      type: "raster-dem",
      encoding: "terrarium",
      tileSize: 256,
      tiles: set.tiles,
      minzoom: set.minzoom,
      maxzoom: set.maxzoom,
      ...(set.bounds ? { bounds: set.bounds } : {}),
      attribution: usgs3dep,
    });
    // Shaded relief sits under the overlays and gives Topo and Plain depth.
    instance.addLayer({
      id: "hillshade",
      type: "hillshade",
      source: "dem",
      layout: { visibility: "none" },
      paint: { "hillshade-exaggeration": 0.35 },
    }, overlays[0].id);
    dem = set;
    viewButton = controlButton({ label: "Show in 3D", content: "3D", onclick: () => (view3d = !view3d) });
    viewButton.setAttribute("aria-pressed", String(view3d));
    instance.addControl(buttonControl([viewButton]), "top-left");
  }

  // The Ranch archive, drawn above the county layers in one WMS request per
  // tile. Without a member WMS the section stays hidden.
  async function addRanchLayers(maplibre: MapLibre, instance: MapLibreMap, disposed: () => boolean) {
    const groups = await loadRanchLayers();
    const layers = groups.flatMap((group) => group.layers);
    if (!layers.length || disposed()) return;
    instance.addSource("ranch", {
      type: "raster",
      tiles: [mapTiles([layers[0].name], devicePixelRatio >= 1.5 ? 2 : 1)],
      tileSize: 256,
      bounds: extent,
      minzoom: minZoom,
      maxzoom: 20,
      attribution: "Falls Creek Ranch",
    });
    instance.addLayer({ id: "ranch", type: "raster", source: "ranch", layout: { visibility: "none" } });
    ranchGroups = groups;

    // A click on a switched-on trail asks the member WMS which trail it is.
    let asking: AbortController | undefined;
    instance.on("click", async (event: MapMouseEvent) => {
      const layer = ranchShown.findLast(isTrailLayer);
      asking?.abort();
      if (!layer) return;
      asking = new AbortController();
      const { x, y } = mercatorMetres(maplibre.MercatorCoordinate.fromLngLat(event.lngLat));
      const trail = await loadTrailInfo(trailInfoUrl(layer, x, y, instance.getZoom()), asking.signal);
      if (!trail || disposed() || !ranchShown.includes(layer)) return;
      popup?.remove();
      popup = new maplibre.Popup({ closeButton: false, maxWidth: "16rem" })
        .setLngLat(event.lngLat)
        .setDOMContent(trailPopup(trail))
        .addTo(instance);
    });
  }

  const kindNames = { trail: "Trail", connector: "Connector", spur: "Spur" } as const;
  const feet = new Intl.NumberFormat("en-US");

  // Trail details from the WMS, written as text so nothing in them is markup.
  function trailPopup(trail: TrailInfo) {
    const content = document.createElement("div");
    content.className = "trail-popup";
    const kind = `${kindNames[trail.kind]} ${trail.id}`;
    const lines = [
      trail.name ?? kind,
      [trail.name ? kind : null, trail.kind === "trail" ? `section ${trail.section}` : null].filter(Boolean).join(" · "),
      [`${feet.format(trail.lengthFt)} ft`, trail.gradePct === null ? null : `${Math.abs(trail.gradePct)}% grade`]
        .filter(Boolean).join(" · "),
      trail.lowFt === null || trail.highFt === null
        ? null
        : `${feet.format(trail.lowFt)}–${feet.format(trail.highFt)} ft elevation`,
    ];
    lines.filter(Boolean).forEach((text, index) => {
      const line = document.createElement(index ? "span" : "strong");
      line.textContent = text;
      content.append(line);
    });
    return content;
  }

  type ControlButton = { label: string; content: string; onclick: () => void };

  // A MapLibre control group of buttons styled like the built-in ones.
  function buttonControl(buttons: HTMLButtonElement[]) {
    let group: HTMLDivElement | undefined;
    return {
      onAdd() {
        group = document.createElement("div");
        group.className = "maplibregl-ctrl maplibregl-ctrl-group";
        group.append(...buttons);
        return group;
      },
      onRemove() {
        group?.remove();
      },
    };
  }

  function controlButton({ label, content, onclick }: ControlButton) {
    const button = document.createElement("button");
    button.type = "button";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.className = "map-button";
    // `content` is a fixed icon or label from this file, never user data.
    button.innerHTML = content;
    button.addEventListener("click", onclick);
    return button;
  }

  const homeIcon =
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11 12 4l9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/></svg>';

  function showTip(text: string) {
    clearTimeout(tipTimer);
    tip = text;
    tipTimer = setTimeout(() => (tip = undefined), 6000);
  }

  // Zoom just far enough for a layer that is switched on but not drawn yet.
  function zoomTo(level: number) {
    map?.easeTo({ zoom: level + 0.25 });
  }

  // Keep the map in step with the basemap choice and layer toggles.
  $effect(() => {
    if (!map || !ready) return;
    const instance = map;
    instance.setLayoutProperty("topo", "visibility", visibility(basemap === "topo"));
    instance.setLayoutProperty("imagery", "visibility", visibility(basemap === "imagery"));
    for (const overlay of overlays) {
      instance.setLayoutProperty(overlay.id, "visibility", visibility(overlay.visible));
      if (vectors) {
        for (const id of vectorIds[overlay.id]) instance.setLayoutProperty(id, "visibility", visibility(overlay.visible));
      }
    }
    const parcels = parcelPaint(basemap);
    instance.setPaintProperty("parcels", "raster-brightness-min", parcels["raster-brightness-min"]);
    instance.setPaintProperty("parcels", "raster-opacity", parcels["raster-opacity"]);
    if (vectors) instance.setPaintProperty("parcels-line", "line-color", parcelColor(basemap));
    if (dem) {
      instance.setLayoutProperty("hillshade", "visibility", visibility(basemap === "none" || (view3d && basemap === "topo")));
    }
  });

  // Tilt into 3D over the terrain, and back to a flat, north-up map.
  $effect(() => {
    if (!map || !ready || !dem) return;
    const instance = map;
    const on = view3d;
    const terrainMin = dem.minzoom;
    if (viewButton) {
      viewButton.textContent = on ? "2D" : "3D";
      viewButton.title = on ? "Show flat map" : "Show in 3D";
      viewButton.setAttribute("aria-label", viewButton.title);
      viewButton.setAttribute("aria-pressed", String(on));
    }
    untrack(() => {
      if (on) {
        showTip(matchMedia("(pointer: coarse)").matches
          ? "Drag with two fingers to tilt and turn the map."
          : "Right-drag, or Ctrl + drag, to tilt and turn the map.");
        instance.setMaxPitch(75);
        // Elevation starts at its own minimum zoom; any further out is flat.
        instance.setMinZoom(Math.max(minZoom, terrainMin));
        instance.setTerrain(terrain);
        instance.easeTo({ pitch: 60, duration: 900 });
      } else {
        if (tip?.includes("tilt")) tip = undefined;
        instance.setTerrain(null);
        instance.setMinZoom(minZoom);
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

  // Redraw the FCR layers whenever the switched-on set changes.
  $effect(() => {
    if (!map || !ready || !ranchLayers.length) return;
    const shown = ranchLayers.filter((layer) => ranchShown.includes(layer.name)).map((layer) => layer.name);
    map.setLayoutProperty("ranch", "visibility", visibility(shown.length > 0));
    if (shown.length) map.getSource<RasterTileSource>("ranch")?.setTiles([mapTiles(shown, devicePixelRatio >= 1.5 ? 2 : 1)]);
  });

  function toggleRanch(names: string[], visible: boolean) {
    const rest = ranchShown.filter((value) => !names.includes(value));
    ranchShown = visible ? [...rest, ...names] : rest;
  }

  function toggleGroup(title: string) {
    ranchOpen = ranchOpen.includes(title) ? ranchOpen.filter((value) => value !== title) : [...ranchOpen, title];
  }
</script>

{#snippet ranchRows(layers: RanchLayer[])}
  <ul>
    {#each layers as layer (layer.name)}
      {@const shown = ranchShown.includes(layer.name)}
      <li>
        <label class="row">
          <span class="text"><span class="name">{layer.title}</span></span>
          <input
            class="switch"
            type="checkbox"
            role="switch"
            checked={shown}
            onchange={(event) => toggleRanch([layer.name], event.currentTarget.checked)}
          />
        </label>
        {#if shown}
          <img class="legend-image" src={legendImage(layer.name)} alt={`Key for ${layer.title}`} loading="lazy" />
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

<div class="member-map">
  <div class="map-frame" bind:this={frame}>
    {#if failed}
      <p class="map-message" role="alert">{failed}</p>
    {:else}
      <div
        class="map-canvas"
        bind:this={target}
        role="region"
        aria-label="Interactive Ranch map"
        style:--map-fill={fillHeight ? `${fillHeight}px` : undefined}
      ></div>
      <noscript><p class="map-message">Enable JavaScript to use the interactive map.</p></noscript>
      {#if !ready}
        <p class="map-message" role="status">Loading map…</p>
      {:else if tip}
        <p class="map-message tip" role="status">{tip}</p>
      {/if}
    {/if}

    <details class="map-legend" open>
      <summary>Map layers</summary>
      <div class="legend-body">
        <fieldset disabled={!ready}>
          <legend>Basemap</legend>
          <div class="basemaps">
            {#each basemaps as option (option.value)}
              <label class="basemap {option.value}">
                <input type="radio" name="basemap" value={option.value} bind:group={basemap} />
                <img src={option.image} alt="" width="256" height="256" />
                <span>{option.label}</span>
              </label>
            {/each}
          </div>
        </fieldset>


        <fieldset disabled={!ready}>
          <legend>Show on map</legend>
          <ul>
            {#each overlays.toReversed() as overlay (overlay.id)}
              {@const hidden = overlay.visible && ready && zoom < overlay.minzoom}
              <li>
                <label class="row">
                  <span class="icon swatch {overlay.id}" aria-hidden="true"></span>
                  <span class="text">
                    <span class="name">{overlay.title}</span>
                    <span class="detail">{overlay.detail}</span>
                  </span>
                  <input class="switch" type="checkbox" role="switch" bind:checked={overlay.visible} />
                </label>
                {#if hidden}
                  <button type="button" class="zoom-in" onclick={() => zoomTo(overlay.minzoom)}>
                    Zoom in to see {overlay.title.toLowerCase()}
                  </button>
                {/if}
              </li>
            {/each}
          </ul>
        </fieldset>

        {#if ranchLayers.length}
          <fieldset disabled={!ready}>
            <legend>FCR layers</legend>
            {#each ranchGroups as group, index (group.title ?? `ungrouped-${index}`)}
              {#if group.title === null}
                {@render ranchRows(group.layers)}
              {:else}
                {@const names = group.layers.map((layer) => layer.name)}
                {@const on = names.filter((name) => ranchShown.includes(name)).length}
                {@const open = ranchOpen.includes(group.title)}
                {@const id = `ranch-group-${index}`}
                <div class="group">
                  <div class="group-head">
                    <button type="button" class="group-toggle" aria-expanded={open} aria-controls={id} onclick={() => toggleGroup(group.title!)}>
                      <span class="text">
                        <span class="name">{group.title}</span>
                        <span class="detail">
                          {on ? `${on} of ${names.length} on` : `${names.length} ${names.length === 1 ? "layer" : "layers"}`}
                        </span>
                      </span>
                    </button>
                    <input
                      class="switch"
                      type="checkbox"
                      role="switch"
                      aria-label={`Show all ${group.title}`}
                      checked={on === names.length}
                      indeterminate={on > 0 && on < names.length}
                      onchange={(event) => toggleRanch(names, event.currentTarget.checked)}
                    />
                  </div>
                  <div {id} hidden={!open}>
                    {@render ranchRows(group.layers)}
                  </div>
                </div>
              {/if}
            {/each}
          </fieldset>
        {/if}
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
    /* Fill the window below the header, but never shorter than on phones. */
    .map-canvas {
      height: max(24rem, var(--map-fill, 68svh));
    }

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

  @media (pointer: coarse) {
    summary {
      min-height: 2.75rem;
    }
  }

  .legend-body {
    display: grid;
    gap: var(--space-4);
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

  /* Basemaps: a picture of each, over the Ranch's common property. */
  .basemaps {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--space-2);
  }

  .basemap {
    position: relative;
    display: grid;
    gap: var(--space-1);
    cursor: pointer;
    text-align: center;
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--muted-foreground);
  }

  .basemap input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }

  .basemap img {
    display: block;
    width: 100%;
    height: auto;
    aspect-ratio: 4 / 3;
    object-fit: cover;
    border-radius: var(--radius-md);
    outline: 1px solid var(--border);
    background: var(--fcr-aspen);
    transition: outline-color 120ms;
  }

  /* Plain shows only the overlays, over the map's background colour. */
  .basemap.none img {
    opacity: 0.6;
  }

  .basemap:hover {
    color: var(--foreground);
  }

  .basemap:hover img {
    outline-color: var(--muted-foreground);
  }

  .basemap:has(input:checked) {
    color: var(--foreground);
  }

  .basemap:has(input:checked) img {
    outline: 2px solid var(--primary);
    outline-offset: 1px;
  }

  .basemap:has(input:focus-visible) img {
    outline: 2px solid var(--ring);
    outline-offset: 2px;
  }

  fieldset:disabled .basemap {
    cursor: default;
  }

  ul {
    display: grid;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* Overlay rows: what it looks like, what it is, and a switch. */
  .row {
    display: flex;
    min-width: 0;
    align-items: center;
    gap: var(--space-3);
    margin-inline: calc(-1 * var(--space-2));
    padding: var(--space-2);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .row:hover {
    background: var(--muted);
  }

  fieldset:disabled .row {
    cursor: default;
  }

  fieldset:disabled .row:hover {
    background: none;
  }

  .text {
    display: grid;
    min-width: 0;
    flex: 1;
    line-height: 1.25;
  }

  .name {
    overflow-wrap: anywhere;
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .detail {
    font-size: var(--text-xs);
    color: var(--muted-foreground);
  }

  /* Zooms the map to where the layer appears. */
  .zoom-in {
    display: block;
    margin: calc(-1 * var(--space-1)) 0 var(--space-1) calc(2rem + var(--space-3));
    padding: 0;
    border: 0;
    background: none;
    color: var(--fcr-cliff-deep);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 2px;
    cursor: pointer;
  }

  .zoom-in::before {
    content: "+ ";
  }

  .zoom-in:focus-visible {
    outline: 2px solid var(--ring);
    outline-offset: 2px;
    border-radius: 2px;
  }

  .map-message.tip {
    inset: auto auto var(--space-7) 50%;
    max-width: calc(100% - 2rem);
    text-align: center;
    pointer-events: none;
  }

  .row:has(.switch:not(:checked)) .icon {
    opacity: 0.45;
  }

  .switch {
    appearance: none;
    position: relative;
    flex: none;
    width: 2.25rem;
    height: 1.25rem;
    margin: 0;
    border-radius: 999px;
    background: var(--border);
    cursor: inherit;
    transition: background-color 150ms;
  }

  .switch::after {
    content: "";
    position: absolute;
    top: 2px;
    left: 2px;
    width: calc(1.25rem - 4px);
    height: calc(1.25rem - 4px);
    border-radius: 50%;
    background: var(--card);
    box-shadow: var(--shadow-sm);
    transition: transform 150ms;
  }

  .switch:checked {
    background: var(--primary);
  }

  .switch:checked::after {
    transform: translateX(1rem);
  }

  /* Some of a group's layers are on. */
  .switch:indeterminate {
    background: color-mix(in srgb, var(--primary) 55%, var(--border));
  }

  .switch:indeterminate::after {
    transform: translateX(0.5rem);
  }

  .switch:focus-visible {
    outline: 2px solid var(--ring);
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    .switch,
    .switch::after {
      transition: none;
    }
  }

  /* Icons echo how each layer is drawn. */
  .icon {
    width: 2rem;
    height: 1.5rem;
    flex: none;
    border-radius: var(--radius-sm);
    background: var(--fcr-aspen);
    outline: 1px solid var(--border);
    transition: opacity 120ms;
  }

  .swatch.parcels {
    background:
      linear-gradient(var(--fcr-charcoal-soft), var(--fcr-charcoal-soft)) 40% 0 / 1.5px 100% no-repeat,
      linear-gradient(var(--fcr-charcoal-soft), var(--fcr-charcoal-soft)) 0 55% / 100% 1.5px no-repeat,
      var(--fcr-aspen);
  }

  .swatch.contours {
    background:
      radial-gradient(ellipse 70% 60% at 50% 110%, transparent 55%, #ffaa00 56% 62%, transparent 63%),
      radial-gradient(ellipse 110% 95% at 50% 110%, transparent 63%, #ffaa00 64% 68%, transparent 69%),
      var(--fcr-aspen);
  }

  .swatch.public-lands {
    background: rgb(113 168 0 / 0.35);
    outline: 1.5px solid rgb(113 168 0);
    outline-offset: -1.5px;
  }

  /* Ranch layer groups: a heading that opens the group, and a switch for
     every layer in it. */
  .group + .group,
  ul + .group,
  .group + ul {
    margin-top: var(--space-1);
  }

  .group-head {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-inline: calc(-1 * var(--space-2));
    padding-right: var(--space-2);
    border-radius: var(--radius-md);
  }

  .group-head:hover {
    background: var(--muted);
  }

  fieldset:disabled .group-head:hover {
    background: none;
  }

  .group-toggle {
    display: flex;
    min-width: 0;
    flex: 1;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2);
    border: 0;
    border-radius: var(--radius-md);
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .group-toggle::before {
    content: "";
    flex: none;
    width: 0.4rem;
    height: 0.4rem;
    margin-inline: 0.2rem 0.1rem;
    border-right: 2px solid currentColor;
    border-bottom: 2px solid currentColor;
    transform: rotate(-45deg);
    transition: transform 120ms;
  }

  .group-toggle[aria-expanded="true"]::before {
    transform: rotate(45deg);
  }

  .group-toggle:focus-visible {
    outline: 2px solid var(--ring);
    outline-offset: -2px;
  }

  fieldset:disabled .group-toggle {
    cursor: default;
  }

  .group > div:last-child {
    padding-left: var(--space-4);
  }

  @media (prefers-reduced-motion: reduce) {
    .group-toggle::before {
      transition: none;
    }
  }

  .legend-image {
    display: block;
    max-width: 100%;
    height: auto;
    margin: 0 0 var(--space-1);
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

  .map-frame :global(.map-button) {
    display: grid;
    place-items: center;
    color: var(--fcr-charcoal);
    font: 700 0.8125rem/1 var(--font-body);
  }

  .map-frame :global(.map-button[aria-pressed="true"]) {
    background: var(--primary);
    color: var(--primary-foreground);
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

  .map-frame :global(.maplibregl-popup-content) {
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-md);
    font-family: var(--font-body);
  }

  .map-frame :global(.trail-popup) {
    display: grid;
    gap: 0.125rem;
    font-size: var(--text-xs);
    color: var(--muted-foreground);
  }

  .map-frame :global(.trail-popup strong) {
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--foreground);
  }

  .map-frame :global(.land-popup) {
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .map-frame :global(.maplibregl-cooperative-gesture-screen) {
    font-family: inherit;
  }
</style>
