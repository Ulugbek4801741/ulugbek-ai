/* ULUGBEK AI shared 3D satellite map layer.
 * MapLibre renders satellite imagery, OSM-derived 3D buildings and terrain.
 * Leaflet remains as a transparent interaction overlay for existing markers,
 * routes, GPS and address selection. If WebGL is unavailable, Leaflet tiles stay visible.
 */
(() => {
  "use strict";
  const instances = new WeakMap();
  if (window.L && window.L.Icon && window.L.Icon.Default) window.L.Icon.Default.mergeOptions({iconRetinaUrl:"https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/images/marker-icon-2x.png",iconUrl:"https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/images/marker-icon.png",shadowUrl:"https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/images/marker-shadow.png"});
  const SATELLITE = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
  const OSM = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
  const TERRAIN = "https://tiles.mapterhorn.com/tilejson.json";

  function attach(leafletMap, leafletNode, options = {}) {
    if (!leafletMap || !leafletNode || !window.maplibregl ||
        !window.maplibregl.supported({ failIfMajorPerformanceCaveat: false })) {
      return null;
    }
    if (instances.has(leafletNode)) return instances.get(leafletNode);

    const bg = document.createElement("div");
    bg.className = "ulugbek-3d-map-bg";
    bg.setAttribute("aria-hidden", "true");
    const z = Number.parseInt(getComputedStyle(leafletNode).zIndex, 10);
    bg.style.cssText = "position:fixed;inset:0;width:100vw;height:100dvh;overflow:hidden;" +
      "pointer-events:none;z-index:" + (Number.isFinite(z) ? Math.max(0, z - 1) : 9) + ";" +
      "background:#dce5e8;touch-action:none;";
    leafletNode.parentNode.insertBefore(bg, leafletNode);
    leafletNode.style.setProperty("background", "transparent", "important");
    const tilePane = leafletNode.querySelector(".leaflet-tile-pane");
    const originalTileDisplay = tilePane ? tilePane.style.display : "";

    const dock = document.createElement("div");
    dock.className = "ulugbek-3d-map-controls ulugbek-map-menu-dock";
    dock.style.cssText = "position:absolute;top:50%;right:12px;left:auto;transform:translateY(-50%);" +
      "z-index:1000000;display:flex;flex-direction:column;align-items:flex-end;gap:8px;" +
      "pointer-events:auto;font:700 12px system-ui,sans-serif;touch-action:none;";
    const buttonStyle = "min-width:150px;min-height:42px;padding:0 12px;border:1px solid #d8dee7;" +
      "border-radius:12px;background:#fff;color:#17212b;box-shadow:0 2px 12px #10203030;" +
      "font:800 12px system-ui,sans-serif;";
    const menuPanel = document.createElement("div");
    menuPanel.style.cssText = "display:none;flex-direction:column;gap:8px;align-items:stretch;max-height:65vh;overflow:auto;" + "padding:9px;background:#10283eeF;border:1px solid #ffffff66;border-radius:16px;box-shadow:0 8px 26px #06142166;backdrop-filter:blur(12px);";
    const layerButton = document.createElement("button");
    layerButton.type = "button";
    layerButton.textContent = "🛰 Sun’iy yo‘ldosh";
    layerButton.setAttribute("aria-label", "Yo‘l va sun’iy yo‘ldosh xaritasini almashtirish");
    layerButton.style.cssText = buttonStyle;
    const roadButton = document.createElement("button");
    roadButton.type = "button";
    roadButton.textContent = "🗺 Yo‘l xaritasi";
    roadButton.setAttribute("aria-label", "Oddiy yo‘l xaritasini ko‘rsat");
    roadButton.style.cssText = buttonStyle;
    const viewButton = document.createElement("button");
    viewButton.type = "button";
    viewButton.textContent = "3D: YOQIQ";
    viewButton.setAttribute("aria-label", "3D ko‘rinishni yoqish yoki o‘chirish");
    viewButton.style.cssText = buttonStyle + "background:#173b5e;color:#fff;border-color:#173b5e;";
    menuPanel.append(layerButton, roadButton);
    {
      const gpsButton = document.createElement("button");
      gpsButton.type = "button";
      gpsButton.textContent = "◎ Jonli GPS";
      gpsButton.setAttribute("aria-label", "GPS orqali joylashuvimni ko‘rsat");
      gpsButton.style.cssText = buttonStyle;
      gpsButton.onclick = () => {
        if (!navigator.geolocation) {
          gpsButton.textContent = "GPS mavjud emas";
          return;
        }
        gpsButton.textContent = "GPS aniqlanmoqda…";
        navigator.geolocation.getCurrentPosition(position => {
          const lat = position.coords.latitude, lng = position.coords.longitude;
          leafletMap.setView([lat, lng], 17);
          if (window.L && window.L.circleMarker) {
            if (leafletNode._ulugbekGpsMarker) leafletNode._ulugbekGpsMarker.setLatLng([lat, lng]);
            else leafletNode._ulugbekGpsMarker = window.L.circleMarker([lat, lng], {
              radius: 9, color: "#fff", weight: 3, fillColor: "#1688e8", fillOpacity: 1
            }).addTo(leafletMap).bindPopup("Sizning joylashuvingiz");
            leafletNode._ulugbekGpsMarker.openPopup();
          }
          gpsButton.textContent = "◎ Jonli GPS";
        }, error => {
          gpsButton.textContent = error.code === 1 ? "GPS ruxsati kerak" : "GPS topilmadi";
          setTimeout(() => { gpsButton.textContent = "◎ Jonli GPS"; }, 2400);
        }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 });
      };
      menuPanel.append(gpsButton);
    }
    menuPanel.append(viewButton);
    const menuButton = document.createElement("button");
    menuButton.type = "button";
    menuButton.textContent = "🛰";
    menuButton.setAttribute("aria-label", "Xarita funksiyalari menyusi. Ko‘chirish uchun 2 soniya ushlab turing.");
    menuButton.title = "Menyuni ochish · ko‘chirish uchun 2 soniya ushlab turing";
    menuButton.style.cssText = "width:52px;height:52px;border:2px solid #fff;border-radius:50%;background:#173b5e;color:#fff;" +
      "box-shadow:0 3px 14px #10203055;font:900 23px system-ui;touch-action:none;cursor:grab;";
    dock.append(menuPanel, menuButton);
    let menuOpen = false, dragReady = false, dragging = false, pressTimer = null, startX = 0, startY = 0, startLeft = 0, startTop = 0;
    const savedPosition = (() => { try { return JSON.parse(localStorage.getItem("ulugbek-map-menu-position") || "null"); } catch (_) { return null; } })();
    if (savedPosition && Number.isFinite(savedPosition.left) && Number.isFinite(savedPosition.top)) {
      dock.style.left = Math.max(4, Math.min(leafletNode.clientWidth - 58, savedPosition.left)) + "px";
      dock.style.right = "auto";
      dock.style.top = Math.max(4, Math.min(leafletNode.clientHeight - 58, savedPosition.top)) + "px";
      dock.style.transform = "none";
    }
    menuButton.addEventListener("click", () => {
      if (dragging) return;
      menuOpen = !menuOpen;
      menuPanel.style.display = menuOpen ? "flex" : "none";
      menuButton.textContent = menuOpen ? "×" : "🛰";
    });
    menuButton.addEventListener("pointerdown", event => {
      dragReady = false; dragging = false; startX = event.clientX; startY = event.clientY;
      const rect = dock.getBoundingClientRect(), mapRect = leafletNode.getBoundingClientRect(); startLeft = rect.left - mapRect.left; startTop = rect.top - mapRect.top;
      pressTimer = setTimeout(() => { dragReady = true; menuButton.style.cursor = "grabbing"; }, 2000);
    });
    menuButton.addEventListener("pointermove", event => {
      if (!dragReady) return;
      if (!dragging) { dragging = true; menuButton.setPointerCapture?.(event.pointerId); dock.style.transform = "none"; }
      dock.style.left = Math.max(4, Math.min(leafletNode.clientWidth - dock.offsetWidth - 4, startLeft + event.clientX - startX)) + "px";
      dock.style.right = "auto";
      dock.style.top = Math.max(4, Math.min(leafletNode.clientHeight - dock.offsetHeight - 4, startTop + event.clientY - startY)) + "px";
    });
    const endMenuPointer = () => {
      clearTimeout(pressTimer);
      if (dragging) {
        try { localStorage.setItem("ulugbek-map-menu-position", JSON.stringify({left: dock.offsetLeft, top: dock.offsetTop})); } catch (_) {}
        setTimeout(() => { dragging = false; }, 80);
      }
      dragReady = false; menuButton.style.cursor = "grab";
    };
    menuButton.addEventListener("pointerup", endMenuPointer);
    menuButton.addEventListener("pointercancel", endMenuPointer);
    leafletNode.appendChild(dock);

    const attribution = document.createElement("div");
    attribution.innerHTML = '<a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a>, Maxar, Earthstar Geographics, GIS User Community · © OpenStreetMap contributors · OpenFreeMap · © <a href="https://mapterhorn.com/attribution" target="_blank" rel="noopener">Mapterhorn</a>';
    attribution.style.cssText = "position:fixed;left:7px;bottom:5px;z-index:" +
      (Number.isFinite(z) ? z + 20 : 40) + ";padding:3px 6px;border-radius:5px;" +
      "background:#ffffffd9;color:#25313d;font:12px system-ui,sans-serif;pointer-events:auto;max-width:calc(100vw - 16px);";
    document.body.appendChild(attribution);

    const center = leafletMap.getCenter();
    let loaded = false, satelliteMode = true, threeD = true, satelliteErrors = 0;
    const map = new window.maplibregl.Map({
      container: bg,
      center: [center.lng, center.lat],
      zoom: leafletMap.getZoom(),
      pitch: 56,
      bearing: 0,
      maxPitch: 68,
      minZoom: 2,
      maxZoom: 19,
      attributionControl: false,
      antialias: false,
      fadeDuration: 0,
      refreshExpiredTiles: false,
      maxTileCacheSize: 48,
      renderWorldCopies: false,
      style: {
        version: 8,
        glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
        sources: {
          satellite: {
            type: "raster", tiles: [SATELLITE], tileSize: 256, maxzoom: 19,
            attribution: "Imagery © Esri, Maxar, Earthstar Geographics"
          },
          roadRaster: {
            type: "raster", tiles: [OSM], tileSize: 256, maxzoom: 19,
            attribution: "© OpenStreetMap contributors"
          },
          openfreemap: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
          terrainDem: { type: "raster-dem", url: TERRAIN, tileSize: 256, encoding: "terrarium" }
        },
        layers: [
          { id: "satellite-base", type: "raster", source: "satellite", layout: { visibility: "visible" } },
          { id: "road-raster-base", type: "raster", source: "roadRaster", layout: { visibility: "none" } },
          {
            id: "water-shapes", type: "fill", source: "openfreemap", "source-layer": "water",
            paint: { "fill-color": "#5c91ad", "fill-opacity": 0.42 }
          },
          {
            id: "road-casing", type: "line", source: "openfreemap", "source-layer": "transportation",
            paint: { "line-color": "#fff1c9", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 0.5, 16, 3.5], "line-opacity": 0.88 }
          },
          {
            id: "road-lines", type: "line", source: "openfreemap", "source-layer": "transportation",
            paint: { "line-color": "#b75b32", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 0.25, 16, 1.8], "line-opacity": 0.95 }
          },
          {
            id: "buildings-3d", type: "fill-extrusion", source: "openfreemap", "source-layer": "building",
            minzoom: 14, filter: ["!=", ["get", "hide_3d"], true],
            paint: {
              "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 8], 0, "#d9d6cf", 30, "#c7c4bc", 120, "#aaa79f"],
              "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 14, 0, 15, ["coalesce", ["get", "render_height"], 8]],
              "fill-extrusion-base": ["interpolate", ["linear"], ["zoom"], 14, 0, 15, ["coalesce", ["get", "render_min_height"], 0]],
              "fill-extrusion-opacity": 0.94
            }
          },
          {
            id: "transportation-labels", type: "symbol", source: "openfreemap", "source-layer": "transportation_name",
            minzoom: 12,
            layout: {
              "text-field": ["coalesce", ["get", "name:latin"], ["get", "name"]],
              "text-font": ["Noto Sans Regular"], "text-size": 10,
              "symbol-placement": "line", "text-max-angle": 30
            },
            paint: { "text-color": "#fff", "text-halo-color": "#25313b", "text-halo-width": 1.4 }
          },
          {
            id: "place-labels", type: "symbol", source: "openfreemap", "source-layer": "place",
            layout: {
              "text-field": ["coalesce", ["get", "name:latin"], ["get", "name"]],
              "text-font": ["Noto Sans Regular"], "text-size": ["interpolate", ["linear"], ["zoom"], 6, 10, 14, 14],
              "text-max-width": 8
            },
            paint: { "text-color": "#fff", "text-halo-color": "#18222d", "text-halo-width": 1.5 }
          }
        ]
      }
    });

    function syncFromLeaflet() {
      if (!loaded) return;
      const p = leafletMap.getCenter();
      map.jumpTo({ center: [p.lng, p.lat], zoom: leafletMap.getZoom(), pitch: threeD ? 56 : 0, bearing: 0 });
    }
    leafletMap.on("move zoom", syncFromLeaflet);

    map.on("load", () => {
      loaded = true;
      layerButton.style.background = "#173b5e"; layerButton.style.color = "#fff";
      viewButton.style.background = "#173b5e"; viewButton.style.color = "#fff";
      if (tilePane) { tilePane.style.display = originalTileDisplay; tilePane.style.opacity = "0"; }
      leafletNode.style.setProperty("background", "transparent", "important");
      try {
        map.setTerrain({ source: "terrainDem", exaggeration: 1.12 });
        map.addLayer({
          id: "terrain-shade", type: "hillshade", source: "terrainDem",
          paint: { "hillshade-exaggeration": 0.24, "hillshade-shadow-color": "#24313b" }
        }, "road-casing");
      } catch (error) {
        console.warn("ULUGBEK 3D terrain unavailable; 3D buildings remain enabled.", error);
      }
      syncFromLeaflet();
      map.resize();
      layerButton.onclick = () => {
        satelliteMode = true;
        map.setLayoutProperty("satellite-base", "visibility", "visible");
        map.setLayoutProperty("road-raster-base", "visibility", "none");
        layerButton.style.background = "#173b5e"; layerButton.style.color = "#fff";
        roadButton.style.background = "#fff"; roadButton.style.color = "#17212b";
      };
      roadButton.onclick = () => {
        satelliteMode = false;
        map.setLayoutProperty("satellite-base", "visibility", "none");
        map.setLayoutProperty("road-raster-base", "visibility", "visible");
        roadButton.style.background = "#173b5e"; roadButton.style.color = "#fff";
        layerButton.style.background = "#fff"; layerButton.style.color = "#17212b";
      };
      viewButton.onclick = () => {
        threeD = !threeD;
        map.setLayoutProperty("buildings-3d", "visibility", threeD ? "visible" : "none");
        if (threeD) {
          try { map.setTerrain({ source: "terrainDem", exaggeration: 1.12 }); } catch (_) {}
        } else {
          try { map.setTerrain(null); } catch (_) {}
        }
        map.easeTo({ pitch: threeD ? 56 : 0, duration: 450 });
        viewButton.textContent = threeD ? "3D ko‘rinish: YOQIQ" : "3D ko‘rinish: O‘CHIQ";
        viewButton.style.background = threeD ? "#173b5e" : "#fff";
        viewButton.style.color = threeD ? "#fff" : "#17212b";
      };
      window.addEventListener("resize", () => map.resize(), { passive: true });
      requestAnimationFrame(() => map.resize());
    });
    let lastVisible = null;
    function syncVisibility() {
      const visible = leafletNode.getClientRects().length > 0;
      if (visible === lastVisible) return;
      lastVisible = visible;
      bg.style.display = visible ? "block" : "none";
      dock.style.display = visible ? "flex" : "none";
      attribution.style.display = visible ? "block" : "none";
      if (visible && loaded) requestAnimationFrame(() => map.resize());
    }
    const visibilityObserver = new MutationObserver(syncVisibility);
    visibilityObserver.observe(document.body, { attributes: true, subtree: true, attributeFilter: ["class", "style", "hidden"] });
    syncVisibility();

    function restoreLeafletTiles(reason) {
      bg.style.display = "none";
      if (tilePane) { tilePane.style.display = originalTileDisplay; tilePane.style.opacity = "1"; }
      leafletNode.style.setProperty("background", "#e7edf0", "important");
      leafletNode.dataset.mapState = "2d-fallback";
      console.warn("ULUGBEK 3D map switched to Leaflet tiles:", reason);
    }
    const fallbackTimer = setTimeout(() => { if (!loaded) restoreLeafletTiles("3D xarita 12 soniyada yuklanmadi"); }, 12000);
    map.on("load", () => clearTimeout(fallbackTimer));
    map.on("error", event => {
      if (event && event.sourceId === "satellite" && ++satelliteErrors >= 2) {
        satelliteMode = false;
        try {
          map.setLayoutProperty("satellite-base", "visibility", "none");
          map.setLayoutProperty("road-raster-base", "visibility", "visible");
          layerButton.textContent = "Sun’iy yo‘ldosh";
        } catch (_) {}
        restoreLeafletTiles("Sun’iy yo‘ldosh tasvirlari yuklanmadi");
      } else {
        console.warn("ULUGBEK 3D map resource error:", event && event.error ? event.error.message : event);
      }
    });
    map.once("idle", () => {
      if (!loaded) return;
      syncFromLeaflet();
    });
    instances.set(leafletNode, map);
    return map;
  }

  function attachFallbackControls(leafletMap, leafletNode, layers) {
    if (!leafletMap || !leafletNode || !window.L || leafletNode._ulugbekFallbackMenu) return;
    leafletNode._ulugbekFallbackMenu = true;
    const dock = document.createElement("div");
    dock.className = "ulugbek-map-menu-dock";
    dock.style.cssText = "position:absolute;top:50%;right:12px;left:auto;transform:translateY(-50%);z-index:1000000;pointer-events:auto;" +
      "display:flex;flex-direction:column;align-items:flex-end;gap:8px;font:700 12px system-ui;touch-action:none;";
    const panel = document.createElement("div");
    panel.style.cssText = "display:none;flex-direction:column;gap:8px;max-height:65vh;overflow:auto;padding:9px;background:#10283eef;border:1px solid #ffffff66;border-radius:16px;box-shadow:0 8px 26px #06142166;backdrop-filter:blur(12px);";
    const style = "min-width:150px;min-height:42px;padding:0 12px;border:1px solid #d8dee7;border-radius:12px;" +
      "background:#fff;color:#17212b;box-shadow:0 2px 12px #10203030;font:800 12px system-ui;";
    const make = label => { const b=document.createElement("button"); b.type="button"; b.textContent=label; b.style.cssText=style; panel.appendChild(b); return b; };
    const sat=make("🛰 Sun’iy yo‘ldosh"), road=make("🗺 Yo‘l xaritasi"), gps=make("◎ Jonli GPS"), view=make("3D ko‘rinish");
    sat.onclick=()=>{if(leafletMap.hasLayer(layers.road))leafletMap.removeLayer(layers.road);if(!leafletMap.hasLayer(layers.satellite))layers.satellite.addTo(leafletMap);};
    road.onclick=()=>{if(leafletMap.hasLayer(layers.satellite))leafletMap.removeLayer(layers.satellite);if(!leafletMap.hasLayer(layers.road))layers.road.addTo(leafletMap);};
    gps.onclick=()=>{if(!navigator.geolocation){gps.textContent="GPS mavjud emas";return;}gps.textContent="GPS aniqlanmoqda…";navigator.geolocation.getCurrentPosition(p=>{const ll=[p.coords.latitude,p.coords.longitude];leafletMap.setView(ll,17);if(leafletNode._ulugbekGpsMarker)leafletNode._ulugbekGpsMarker.setLatLng(ll);else leafletNode._ulugbekGpsMarker=window.L.circleMarker(ll,{radius:9,color:"#fff",weight:3,fillColor:"#1688e8",fillOpacity:1}).addTo(leafletMap);leafletNode._ulugbekGpsMarker.bindPopup("Sizning joylashuvingiz").openPopup();gps.textContent="◎ Jonli GPS";},e=>{gps.textContent=e.code===1?"GPS ruxsati kerak":"GPS topilmadi";setTimeout(()=>gps.textContent="◎ Jonli GPS",2400);},{enableHighAccuracy:true,timeout:15000,maximumAge:5000});};
    view.onclick=()=>{view.textContent="3D uchun WebGL xaritasi kerak";setTimeout(()=>view.textContent="3D ko‘rinish",2600);};
    const trigger=document.createElement("button");trigger.type="button";trigger.textContent="🛰";
    trigger.setAttribute("aria-label","Xarita menyusi. Ko‘chirish uchun 2 soniya ushlab turing.");
    trigger.style.cssText="width:52px;height:52px;border:2px solid #fff;border-radius:50%;background:#173b5e;color:#fff;" +
      "box-shadow:0 3px 14px #10203055;font:900 23px system-ui;touch-action:none;cursor:grab;";
    dock.append(panel,trigger);
    let open=false,ready=false,moving=false,timer=null,sx=0,sy=0,left=0,top=0;
    try{const p=JSON.parse(localStorage.getItem("ulugbek-map-menu-position")||"null");if(p&&Number.isFinite(p.left)&&Number.isFinite(p.top)){dock.style.left=Math.max(4,Math.min(leafletNode.clientWidth-58,p.left))+"px";dock.style.right="auto";dock.style.top=Math.max(4,Math.min(leafletNode.clientHeight-58,p.top))+"px";dock.style.transform="none";}}catch(_){}
    trigger.onclick=()=>{if(moving)return;open=!open;panel.style.display=open?"flex":"none";trigger.textContent=open?"×":"🛰";};
    trigger.onpointerdown=e=>{moving=false;ready=false;sx=e.clientX;sy=e.clientY;const r=dock.getBoundingClientRect(),mr=leafletNode.getBoundingClientRect();left=r.left-mr.left;top=r.top-mr.top;timer=setTimeout(()=>{ready=true;trigger.style.cursor="grabbing";},2000);};
    trigger.onpointermove=e=>{if(!ready)return;if(!moving){moving=true;trigger.setPointerCapture?.(e.pointerId);dock.style.transform="none";}dock.style.left=Math.max(4,Math.min(leafletNode.clientWidth-dock.offsetWidth-4,left+e.clientX-sx))+"px";dock.style.right="auto";dock.style.top=Math.max(4,Math.min(leafletNode.clientHeight-dock.offsetHeight-4,top+e.clientY-sy))+"px";};
    const finish=()=>{clearTimeout(timer);if(moving){try{localStorage.setItem("ulugbek-map-menu-position",JSON.stringify({left:dock.offsetLeft,top:dock.offsetTop}));}catch(_){}setTimeout(()=>{moving=false;},80);}ready=false;trigger.style.cursor="grab";};
    trigger.addEventListener("pointerup",finish);trigger.addEventListener("pointercancel",finish);
    leafletNode.appendChild(dock);
    let shown = null;
    const sync = () => { const visible = leafletNode.getClientRects().length > 0; if (visible === shown) return; shown = visible; dock.style.display = visible ? "flex" : "none"; };
    const observer = new MutationObserver(sync);
    observer.observe(document.body, {attributes:true,subtree:true,attributeFilter:["class","style","hidden"]});
    sync();
  }

  window.Ulugbek3DMap = { attach, attachFallbackControls };
})();
