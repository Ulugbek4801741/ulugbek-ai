/* ULUGBEK AI: touch-friendly movable/resizable map controls. Preferences are local to this device. */
(() => {
  "use strict";
  const pageKey = location.pathname.includes("logistics") ? "logistics" : "taxi";
  const storageKey = "ulugbek-map-control-layout-v1:" + pageKey;
  const selectors = ["#taxi-map-my-location", ".ulugbek-3d-map-controls", "#taxi-map .leaflet-control-zoom", "#map .leaflet-control-zoom", "#taxi-map .maplibregl-ctrl-top-right", "#map .maplibregl-ctrl-top-right"];
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(storageKey) || "{}") || {}; } catch (_) {}
  const seen = new WeakSet();
  function install(node, index) {
    if (!node || seen.has(node) || node.dataset.layoutLocked === "true") return;
    const rect = node.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    seen.add(node);
    const key = node.id || node.className.toString().split(" ").filter(Boolean)[0] || ("control-" + index);
    node.dataset.ulugbekMovable = "true";
    node.style.position = "fixed";
    node.style.left = "auto"; node.style.right = "auto";
    node.style.top = "auto"; node.style.bottom = "auto";
    const preset = saved[key] || {};
    const x = Number.isFinite(preset.x) ? preset.x : Math.max(4, Math.min(innerWidth - rect.width - 4, rect.left));
    const y = Number.isFinite(preset.y) ? preset.y : Math.max(4, Math.min(innerHeight - rect.height - 4, rect.top));
    node.style.left = x + "px"; node.style.top = y + "px";
    if (preset.w) node.style.width = Math.max(44, Math.min(innerWidth - 8, preset.w)) + "px";
    if (preset.h) node.style.height = Math.max(36, Math.min(innerHeight - 8, preset.h)) + "px";
    const grip = document.createElement("button");
    grip.type = "button"; grip.className = "ulugbek-control-grip";
    grip.textContent = "⠿"; grip.setAttribute("aria-label", "Tugmani ekranda surish uchun ushlang");
    const resize = document.createElement("span");
    resize.className = "ulugbek-control-resize"; resize.setAttribute("aria-label", "Tugma o‘lchamini o‘zgartirish");
    node.append(grip, resize);
    function save() {
      const r = node.getBoundingClientRect();
      saved[key] = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
      try { localStorage.setItem(storageKey, JSON.stringify(saved)); } catch (_) {}
    }
    function clamp(left, top, width, height) {
      return { x: Math.max(0, Math.min(innerWidth - width, left)), y: Math.max(0, Math.min(innerHeight - height, top)) };
    }
    function pointerStart(ev, mode) {
      ev.preventDefault(); ev.stopPropagation();
      const r = node.getBoundingClientRect(), sx = ev.clientX, sy = ev.clientY;
      const start = { x:r.left, y:r.top, w:r.width, h:r.height };
      grip.setPointerCapture?.(ev.pointerId);
      const move = e => {
        const dx=e.clientX-sx, dy=e.clientY-sy;
        if (mode === "drag") {
          const p=clamp(start.x+dx,start.y+dy,start.w,start.h);
          node.style.left=p.x+"px"; node.style.top=p.y+"px";
        } else {
          node.style.width=Math.max(52,Math.min(innerWidth-start.x-4,start.w+dx))+"px";
          node.style.height=Math.max(38,Math.min(innerHeight-start.y-4,start.h+dy))+"px";
        }
      };
      const end = () => { window.removeEventListener("pointermove",move); window.removeEventListener("pointerup",end); window.removeEventListener("pointercancel",end); save(); };
      window.addEventListener("pointermove",move,{passive:false});
      window.addEventListener("pointerup",end,{once:true});
      window.addEventListener("pointercancel",end,{once:true});
    }
    grip.addEventListener("pointerdown",ev=>pointerStart(ev,"drag"));
    resize.addEventListener("pointerdown",ev=>pointerStart(ev,"resize"));
  }
  function scan() {
    selectors.forEach((selector,i)=>document.querySelectorAll(selector).forEach(node=>install(node,i)));
  }
  scan();
  const observer = new MutationObserver(scan);
  observer.observe(document.documentElement,{childList:true,subtree:true});
  window.addEventListener("resize",()=>{document.querySelectorAll("[data-ulugbek-movable=true]").forEach(node=>{
    const r=node.getBoundingClientRect(), x=Math.max(0,Math.min(innerWidth-r.width,r.left)), y=Math.max(0,Math.min(innerHeight-r.height,r.top));
    node.style.left=x+"px";node.style.top=y+"px";
  });});
})();
