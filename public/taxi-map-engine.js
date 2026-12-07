"use strict";
(() => {
  const ml = window.maplibregl;
  const leafletFallback = window.L;
  if (!ml || !ml.Map || (typeof ml.supported === "function" && !ml.supported({ failIfMajorPerformanceCaveat: false }))) {
    window.ULUGBEK_TAXI_MAP_ENGINE = "leaflet-fallback";
    return;
  }
  const STYLE = "https://tiles.openfreemap.org/styles/liberty";
  const SATELLITE = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
  const TERRAIN = "https://tiles.mapterhorn.com/tilejson.json";
  const DEFAULT_MODE = "3d";
  let sequence = 0;

  function makeMarkerElement(options = {}) {
    const el = document.createElement("div");
    el.className = options.radius ? "taxi-map-dot-marker" : "taxi-map-pin-marker";
    if (options.radius) {
      el.style.width = Math.max(12, Number(options.radius) * 2) + "px";
      el.style.height = el.style.width;
      el.style.background = options.fillColor || options.color || "#e3a12f";
      el.style.borderColor = options.color || "#fff";
    }
    return el;
  }

  class MapAdapter {
    constructor(node, options = {}) {
      this.node = node;
      this.handlers = {};
      this.mode = localStorage.getItem("ulugbek-taxi-map-mode") || DEFAULT_MODE;
      if (this.mode !== "2d" && this.mode !== "3d") this.mode = DEFAULT_MODE;
      this.map = new ml.Map({
        container: node,
        style: STYLE,
        center: [64.4286, 39.7747],
        zoom: 13,
        pitch: this.mode === "3d" ? 56 : 0,
        bearing: this.mode === "3d" ? -14 : 0,
        maxPitch: 78,
        minZoom: 3,
        maxZoom: 20,
        antialias: false,
        attributionControl: { compact: true },
        cooperativeGestures: true,
        fadeDuration: 180
      });
      this.map.addControl(new ml.NavigationControl({ showCompass: true, visualizePitch: true }), "top-right");
      this.map.on("load", () => {
        this.addSatelliteLayer();
        this.addBuildings();
        this.applyMode(false);
        this.addModeControl();
        node.dataset.mapState = "ready";
      });
      this.map.on("error", event => {
        if (event && event.error) {
          node.dataset.mapError = "tile";
          console.warn("Taxi 3D map resource:", event.error.message || event.error);
        }
      });
    }
    addSatelliteLayer() {
      try {
        if (this.map.getSource("taxi-satellite")) return;
        this.map.addSource("taxi-satellite", {
          type: "raster",
          tiles: [SATELLITE],
          tileSize: 256,
          maxzoom: 19,
          attribution: "Imagery © Esri, Maxar, Earthstar Geographics"
        });
        const layers = this.map.getStyle().layers || [];
        const overlay = layers.find(layer => ["line", "symbol", "fill-extrusion"].includes(layer.type));
        this.map.addLayer({
          id: "taxi-satellite-imagery",
          type: "raster",
          source: "taxi-satellite",
          paint: { "raster-opacity": 1, "raster-fade-duration": 150 }
        }, overlay && overlay.id);
      } catch (error) {
        console.warn("Satellite imagery is unavailable; vector map remains active.", error);
      }
    }
    addBuildings() {
      try {
        if (!this.map.getSource("openmaptiles") || this.map.getLayer("building-3d")) return;
        const firstLabel = this.map.getStyle().layers.find(layer => layer.type === "symbol");
        this.map.addLayer({
          id: "taxi-buildings-3d",
          type: "fill-extrusion",
          source: "openmaptiles",
          "source-layer": "building",
          minzoom: 14,
          filter: ["has", "render_height"],
          paint: {
            "fill-extrusion-color": "#d7cfc0",
            "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
            "fill-extrusion-height": ["coalesce", ["get", "render_height"], 8],
            "fill-extrusion-opacity": 0.88
          }
        }, firstLabel && firstLabel.id);
      } catch (error) {
        console.warn("Taxi 3D building layer:", error);
      }
    }
    applyMode(animate = true) {
      const is3d = this.mode === "3d";
      try {
        if (is3d && !this.map.getSource("taxi-terrain")) {
          this.map.addSource("taxi-terrain", {
            type: "raster-dem",
            url: TERRAIN,
            tileSize: 512,
            encoding: "terrarium",
            attribution: '<a href="https://mapterhorn.com/attribution" target="_blank" rel="noopener">© Mapterhorn</a>'
          });
        }
        if (is3d) this.map.setTerrain({ source: "taxi-terrain", exaggeration: 1.12 });
        else this.map.setTerrain(null);
      } catch (error) {
        console.warn("Taxi terrain is unavailable; buildings and street map remain active.", error);
      }
      const camera = {
        pitch: is3d ? 56 : 0,
        bearing: is3d ? -14 : 0,
        duration: animate ? 850 : 0,
        essential: true
      };
      if (animate) this.map.easeTo(camera);
      else this.map.jumpTo(camera);
      this.node.dataset.viewMode = this.mode;
      const control = this.node.querySelector(".taxi-map-mode-control");
      if (control) {
        control.querySelectorAll("button").forEach(button => {
          const active = button.dataset.mode === this.mode;
          button.classList.toggle("active", active);
          button.setAttribute("aria-pressed", String(active));
        });
      }
    }
    addModeControl() {
      const adapter = this;
      const control = {
        onAdd() {
          const root = document.createElement("div");
          root.className = "maplibregl-ctrl taxi-map-mode-control";
          root.setAttribute("aria-label", "Xarita ko‘rinishi");
          root.innerHTML = '<button type="button" data-mode="2d" aria-label="2D xarita">2D</button><button type="button" data-mode="3d" aria-label="3D xarita">3D</button>';
          root.addEventListener("click", event => {
            const button = event.target.closest("button[data-mode]");
            if (!button) return;
            event.preventDefault();
            event.stopPropagation();
            adapter.mode = button.dataset.mode;
            localStorage.setItem("ulugbek-taxi-map-mode", adapter.mode);
            adapter.applyMode(true);
          });
          return root;
        },
        onRemove() {}
      };
      this.map.addControl(control, "top-right");
      this.applyMode(false);
    }
    setView(center, zoom) {
      const options = { center: [Number(center[1]), Number(center[0])], duration: 650, essential: true };
      if (Number.isFinite(Number(zoom))) options.zoom = Number(zoom);
      options.pitch = this.mode === "3d" ? 56 : 0;
      options.bearing = this.mode === "3d" ? -14 : 0;
      this.map.easeTo(options);
      return this;
    }
    on(name, callback) {
      if (name === "click") this.map.on("click", event => callback({ latlng: { lat: event.lngLat.lat, lng: event.lngLat.lng } }));
      else this.map.on(name, callback);
      return this;
    }
    invalidateSize() { this.map.resize(); return this; }
    fitBounds(bounds, options = {}) {
      const raw = options.padding || 24;
      const padding = Array.isArray(raw) ? { top: Number(raw[0]) || 24, right: Number(raw[1]) || 24, bottom: Number(raw[0]) || 24, left: Number(raw[1]) || 24 } : raw;
      this.map.fitBounds(bounds, { padding, duration: 700, maxZoom: 17 });
      return this;
    }
    removeLayer(layer) { if (layer && layer.remove) layer.remove(); return this; }
    remove() { this.map.remove(); }
  }

  class MarkerAdapter {
    constructor(position, options = {}) {
      this.position = position;
      this.element = makeMarkerElement(options);
      this.marker = new ml.Marker({ element: this.element, anchor: "bottom" }).setLngLat([Number(position[1]), Number(position[0])]);
      this.popup = null;
    }
    addTo(adapter) { this.adapter = adapter; this.marker.addTo(adapter._map || adapter.map || adapter); return this; }
    setLatLng(position) {
      const from = this.marker.getLngLat();
      const to = { lng: Number(position[1]), lat: Number(position[0]) };
      this.position = position;
      const start = performance.now();
      const duration = 420;
      const step = now => {
        const t = Math.min(1, (now - start) / duration);
        const eased = t * (2 - t);
        this.marker.setLngLat([from.lng + (to.lng - from.lng) * eased, from.lat + (to.lat - from.lat) * eased]);
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
      return this;
    }
    bindPopup(content) {
      this.popup = new ml.Popup({ offset: 18, closeButton: true, maxWidth: "220px" }).setText(String(content));
      this.marker.setPopup(this.popup);
      return this;
    }
    openPopup() { if (this.popup) this.marker.togglePopup(); return this; }
    remove() { this.marker.remove(); }
  }

  class GroupAdapter {
    constructor(items = []) { this.items = items; }
    addTo(adapter) { this.adapter = adapter; this.items.forEach(item => item.addTo(adapter)); return this; }
    remove() { this.items.forEach(item => item.remove()); }
  }

  class RouteAdapter {
    constructor(geometry, options = {}) {
      this.geometry = geometry;
      this.options = options;
      this.id = "taxi-route-" + (++sequence);
    }
    addTo(adapter) {
      this.adapter = adapter;
      const map = adapter._map || adapter.map || adapter;
      const add = () => {
        if (map.getSource(this.id)) return;
        map.addSource(this.id, { type: "geojson", data: { type: "Feature", properties: {}, geometry: this.geometry } });
        map.addLayer({
          id: this.id,
          type: "line",
          source: this.id,
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": (this.options.style && this.options.style.color) || "#e8b72f",
            "line-width": (this.options.style && this.options.style.weight) || 6,
            "line-opacity": 0.95
          }
        });
      };
      if (map.isStyleLoaded()) add(); else map.once("load", add);
      return this;
    }
    getBounds() {
      const bounds = new ml.LngLatBounds();
      const visit = value => {
        if (Array.isArray(value) && value.length >= 2 && typeof value[0] === "number") bounds.extend(value);
        else if (Array.isArray(value)) value.forEach(visit);
      };
      visit(this.geometry.coordinates);
      return bounds;
    }
    remove() {
      if (!this.adapter) return;
      const map = this.adapter.map;
      if (map.getLayer(this.id)) map.removeLayer(this.id);
      if (map.getSource(this.id)) map.removeSource(this.id);
    }
  }

  const mapApi = {
    map(node) {
      const adapter = new MapAdapter(node);
      return {
        _adapter: adapter,
        setView: (center, zoom) => (adapter.setView(center, zoom), thisMap),
        on: (name, callback) => (adapter.on(name, callback), thisMap),
        invalidateSize: () => (adapter.invalidateSize(), thisMap),
        fitBounds: (bounds, options) => (adapter.fitBounds(bounds, options), thisMap),
        removeLayer: layer => adapter.removeLayer(layer),
        remove: () => adapter.remove(),
        get _map() { return adapter.map; }
      };
      function thisMap() {}
    },
    marker: (position, options) => new MarkerAdapter(position, options),
    circleMarker: (position, options) => new MarkerAdapter(position, options || {}),
    layerGroup: items => new GroupAdapter(items),
    geoJSON: (geometry, options) => new RouteAdapter(geometry, options),
    tileLayer: () => ({ on() { return this; }, addTo() { return this; } })
  };

  // A small Leaflet-compatible surface keeps existing taxi GPS, route and marker logic intact.
  const originalMap = mapApi.map;
  mapApi.map = function(node, options) {
    try {
      const adapter = new MapAdapter(node, options);
      const result = {
        setView(center, zoom) { adapter.setView(center, zoom); return result; },
        on(name, callback) { adapter.on(name, callback); return result; },
        invalidateSize() { adapter.invalidateSize(); return result; },
        fitBounds(bounds, settings) { adapter.fitBounds(bounds, settings); return result; },
        removeLayer(layer) { adapter.removeLayer(layer); return result; },
        remove() { adapter.remove(); },
        get _map() { return adapter.map; }
      };
      return result;
    } catch (error) {
      console.warn("MapLibre could not start; switching to Leaflet.", error);
      if (leafletFallback && typeof leafletFallback.map === "function") {
        window.L = leafletFallback;
        node.dataset.mapState = "leaflet-fallback";
        return leafletFallback.map(node, options);
      }
      throw error;
    }
  };
  window.L = mapApi;
  window.ULUGBEK_TAXI_MAP_ENGINE = "maplibre-3d";
})();
