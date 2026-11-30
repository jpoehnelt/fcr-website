<script lang="ts">
  import type { GeoJSON, Map as LeafletMap } from "leaflet";
  import "leaflet/dist/leaflet.css";
  import { Button } from "$lib/components/ui/button/index.js";
  import type { MemberMapLayer } from "$lib/server/member-map";

  let { layers }: { layers: MemberMapLayer[] } = $props();
  let target = $state<HTMLDivElement>();
  let view = $state<{
    map: LeafletMap;
    fit: () => void;
    overlays: Map<string, GeoJSON>;
  }>();
  let hidden = $state<string[]>([]);
  let failed = $state(false);
  const colors = ["--fcr-creek-deep", "--fcr-cliff-deep", "--fcr-ponderosa", "--fcr-charcoal-soft"];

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
      const overlays = new Map<string, GeoJSON>();
      const bounds = leaflet.latLngBounds([]);

      for (const [index, layer] of sourceLayers.entries()) {
        const color = styles.getPropertyValue(colors[index % colors.length]).trim();
        const style = { color, weight: 3, fillOpacity: 0.22 };
        const overlay = leaflet.geoJSON(layer.data, {
          style,
          pointToLayer: (_feature, location) => leaflet.circleMarker(location, {
            ...style, radius: 6, fillOpacity: 0.82,
          }),
        }).addTo(activeMap);
        overlays.set(layer.id, overlay);
        bounds.extend(overlay.getBounds());
      }

      const fit = () => activeMap.fitBounds(bounds, { padding: [24, 24], maxZoom: 17, animate: false });
      fit();
      view = { map: activeMap, fit, overlays };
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
        {#each layers as layer, index (layer.id)}
          <label>
            <input
              type="checkbox"
              checked={!hidden.includes(layer.id)}
              onchange={(event) => toggleLayer(layer.id, event.currentTarget.checked)}
            />
            <span class="swatch" style:background={`var(${colors[index % colors.length]})`} aria-hidden="true"></span>
            <span>{layer.title}</span>
          </label>
        {/each}
      </fieldset>
      <Button variant="outline" onclick={() => view?.fit()} disabled={!view}>Reset view</Button>
    </div>
  </div>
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
    width: var(--space-3);
    height: var(--space-3);
    flex: none;
  }
</style>
