<script lang="ts">
  import type { GeoJSON, Map as LeafletMap, PathOptions, TileLayer } from "leaflet";
  import "leaflet/dist/leaflet.css";
  import { Button } from "$lib/components/ui/button/index.js";
  import type { MemberMapLayer } from "$lib/server/member-map";

  let { layers }: { layers: MemberMapLayer[] } = $props();
  let target = $state<HTMLDivElement>();
  let view = $state<{
    map: LeafletMap;
    fit: (bounds?: GeoJSON) => void;
    topo: TileLayer;
    overlays: Map<string, GeoJSON>;
  }>();
  let hidden = $state<string[]>(["osm-roads", "osm-water"]);
  let showTopo = $state(true);
  let failed = $state(false);
  const fallbackColors = ["--fcr-creek-deep", "--fcr-cliff-deep", "--fcr-ponderosa", "--fcr-charcoal-soft"];
  const colorByLayer = new Map([
    ["ranch-common-land", "--fcr-ponderosa"],
    ["osm-nearby-paths", "--fcr-map-trail"],
    ["osm-restricted-paths", "--fcr-charcoal-soft"],
    ["osm-roads", "--fcr-cliff-deep"],
    ["osm-water", "--fcr-creek"],
  ]);
  const topoSource = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer";
  const hasOsm = $derived(layers.some(({ source }) => source === "openstreetmap"));
  const hasCounty = $derived(layers.some(({ source }) => source === "county-gis"));
  const ranchOutline = $derived(view?.overlays.get("ranch-common-land"));

  function colorToken(id: string, index: number) {
    return colorByLayer.get(id) ?? fallbackColors[index % fallbackColors.length];
  }

  $effect(() => {
    const container = target;
    const sourceLayers = layers;
    if (!container) return;

    let disposed = false;
    let map: LeafletMap | undefined;
    failed = false;

    void import("leaflet").then((leaflet) => {
      if (disposed) return;
      const styles = getComputedStyle(container);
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
        opacity: 0.78,
        referrerPolicy: "no-referrer",
      });
      leaflet.control.scale({ imperial: true, metric: false }).addTo(activeMap);
      const overlays = new Map<string, GeoJSON>();
      const bounds = leaflet.latLngBounds([]);

      for (const [index, layer] of sourceLayers.entries()) {
        const color = styles.getPropertyValue(colorToken(layer.id, index)).trim();
        const outline = layer.id === "ranch-common-land";
        const style: PathOptions = { color, weight: outline ? 1.6 : 3, fillOpacity: outline ? 0 : 0.17 };
        if (layer.id === "osm-restricted-paths") style.dashArray = "5 5";
        const overlay = leaflet.geoJSON(layer.data, {
          style,
          pointToLayer: (_feature, location) => leaflet.circleMarker(location, {
            ...style, radius: 6, fillOpacity: 0.82,
          }),
        });
        overlays.set(layer.id, overlay);
        bounds.extend(overlay.getBounds());
      }

      const fit = (overlay?: GeoJSON) => activeMap.fitBounds(overlay?.getBounds() ?? bounds, {
        padding: [24, 24], maxZoom: 17, animate: false,
      });
      fit();
      view = { map: activeMap, fit, overlays, topo };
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
    for (const [id, overlay] of view.overlays) {
      if (hidden.includes(id)) overlay.remove();
      else overlay.addTo(view.map);
    }
  });

  function toggleLayer(id: string, visible: boolean) {
    hidden = visible ? hidden.filter((value) => value !== id) : [...hidden, id];
  }
</script>

<div class="map-layout">
  <div class="map-grid">
    <div class="map-content">
      {#if failed}
        <p role="alert">The map could not load. Refresh the page to try again.</p>
      {:else}
        <div class="map-canvas" bind:this={target} role="region" aria-label="Interactive Ranch map"></div>
        <noscript>Enable JavaScript to use the interactive map.</noscript>
        {#if !view}
          <p class="loading" role="status">Loading map…</p>
        {/if}
      {/if}
    </div>

    <div class="map-tools">
      <fieldset disabled={!view}>
        <legend>Layers</legend>
        <label>
          <input type="checkbox" bind:checked={showTopo} />
          <span>USGS topo</span>
        </label>
        {#each layers as layer, index (layer.id)}
          <label>
            <input
              type="checkbox"
              checked={!hidden.includes(layer.id)}
              onchange={(event) => toggleLayer(layer.id, event.currentTarget.checked)}
            />
            <span
              class="swatch"
              class:dashed={layer.id === "osm-restricted-paths"}
              style:color={`var(${colorToken(layer.id, index)})`}
              aria-hidden="true"
            ></span>
            <span>{layer.title}</span>
          </label>
        {/each}
      </fieldset>
      <div class="view-buttons">
        <Button variant="outline" onclick={() => view?.fit()} disabled={!view}>Whole area</Button>
        {#if ranchOutline}
          <Button variant="outline" onclick={() => view?.fit(ranchOutline)}>Ranch view</Button>
        {/if}
      </div>
    </div>
  </div>
  <p class="map-credits">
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
  .map-layout {
    container-type: inline-size;
  }

  .map-grid {
    display: grid;
    gap: var(--space-4);
  }

  @container (min-width: 43rem) {
    .map-grid {
      grid-template-columns: minmax(0, 1fr) 14rem;
    }
  }

  .map-content {
    position: relative;
    min-width: 0;
  }

  .map-canvas {
    height: clamp(20rem, 60svh, 34rem);
    border: 1px solid var(--border);
    background: var(--fcr-aspen);
    isolation: isolate;
  }

  .loading {
    position: absolute;
    inset: var(--space-4) auto auto var(--space-4);
    margin: 0;
  }

  .map-tools {
    display: grid;
    gap: var(--space-3);
    align-content: start;
    justify-items: start;
  }

  fieldset {
    display: grid;
    width: 100%;
    gap: var(--space-2);
    margin: 0;
    padding: var(--space-3);
    border: 1px solid var(--border);
    background: var(--card);
  }

  legend {
    padding-inline: var(--space-1);
    font-weight: 700;
  }

  label {
    display: flex;
    min-width: 0;
    align-items: center;
    gap: var(--space-2);
  }

  label span:last-child {
    overflow-wrap: anywhere;
  }

  input {
    flex: none;
    accent-color: var(--primary);
  }

  .swatch {
    width: var(--space-4);
    flex: none;
    border-top: 3px solid currentColor;
  }

  .swatch.dashed {
    border-top-style: dashed;
  }

  .view-buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .map-credits {
    display: flex;
    flex-wrap: wrap;
    column-gap: var(--space-2);
    margin: var(--space-3) 0 0;
    font-size: var(--text-xs);
  }
</style>
