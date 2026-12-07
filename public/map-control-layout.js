/* ULUGBEK AI: hold any map control for 2 seconds, then drag it. */
(() => {
  "use strict";
  const pageKey = location.pathname.includes("logistics") ? "logistics" : "taxi";
  const storageKey = "ulugbek-map-control-layout-v2:" + pageKey;
  const selectors = ["#taxi-map-my-location", ".ulugbek-3d-map-controls", "#taxi-map .leaflet-control-zoom", "#map .leaflet-control-zoom", "#taxi-map .maplibregl-ctrl-top-right", "#map .maplibregl-ctrl-top-right"];
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(storageKey) || "{}") || {}; } catch (_) {}
  const seen = new WeakSet();
  function install(node, index) {
    if (!node || seen.has(node) || node.dataset.layoutLocked === "true") return;
    const rect = node.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    seen.add(node);
    const key = node.id || (typeof node.className === "string" ? node.className.split(" ").filter(Boolean)[0] : "") || ("control-" + index);
    node.dataset.ulugbekMovable = "true";
    // Mobile browsers otherwise convert a long touch into page/map panning and cancel Pointer Events.
    node.style.touchAction = "none";
    node.style.webkitUserSelect = "none";
    node.style.userSelect = "none";
    node.title = (node.title ? node.title + " · " : "") + "Joyini o‘zgartirish uchun 2 soniya bosib turing, keyin suring";
    node.style.position = "fixed";
    node.style.left = "auto"; node.style.right = "auto";
    node.style.top = "auto"; node.style.bottom = "auto";
    const preset = saved[key] || {};
    const x = Number.isFinite(preset.x) ? preset.x : Math.max(4, Math.min(innerWidth - rect.width - 4, rect.left));
    const y = Number.isFinite(preset.y) ? preset.y : Math.max(4, Math.min(innerHeight - rect.height - 4, rect.top));
    node.style.left = x + "px"; node.style.top = y + "px";
    if (preset.w) node.style.width = Math.max(44, Math.min(innerWidth - 8, preset.w)) + "px";
    if (preset.h) node.style.height = Math.max(36, Math.min(innerHeight - 8, preset.h)) + "px";
    const resize = document.createElement("span");
    resize.className = "ulugbek-control-resize";
    resize.setAttribute("aria-label", "Tugma o‘lchamini o‘zgartirish");
    resize.setAttribute("role", "img");
    node.append(resize);
    function save() {
      const r = node.getBoundingClientRect();
      saved[key] = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
      try { localStorage.setItem(storageKey, JSON.stringify(saved)); } catch (_) {}
    }
    function clamp(left, top, width, height) {
      return { x: Math.max(0, Math.min(innerWidth - width, left)), y: Math.max(0, Math.min(innerHeight - height, top)) };
    }
    let holdTimer = null, active = null, startPoint = null, longPressed = false, suppressClick = false;
    function clearHold() { if (holdTimer) clearTimeout(holdTimer); holdTimer = null; }
    node.addEventListener("pointerdown", ev => {
      if (ev.target === resize || resize.contains(ev.target) || ev.button !== 0) return;
      clearHold();
      startPoint = { x: ev.clientX, y: ev.clientY, id: ev.pointerId };
      longPressed = false;
      holdTimer = setTimeout(() => {
        if (!startPoint) return;
        longPressed = true;
        suppressClick = true;
        active = { x: node.getBoundingClientRect().left, y: node.getBoundingClientRect().top, w: node.getBoundingClientRect().width, h: node.getBoundingClientRect().height, sx: startPoint.x, sy: startPoint.y, id: startPoint.id };
        node.classList.add("ulugbek-longpress-active");
        node.setAttribute("aria-label", "Tugmani surish rejimi yoqildi. Barmog‘ingizni suring.");
        try { node.setPointerCapture(startPoint.id); } catch (_) {}
      }, 2000);
    });
    node.addEventListener("pointermove", ev => {
      if (!startPoint || ev.pointerId !== startPoint.id) return;
      if (!longPressed && Math.hypot(ev.clientX-startPoint.x, ev.clientY-startPoint.y) > 18) { clearHold(); startPoint = null; return; }
      if (!active || ev.pointerId !== active.id) return;
      ev.preventDefault();
      const p = clamp(active.x + ev.clientX-active.sx, active.y + ev.clientY-active.sy, active.w, active.h);
      node.style.left = p.x + "px"; node.style.top = p.y + "px";
      suppressClick = true;
    }, {passive:false});
    function endMove(ev) {
      if (!startPoint || (ev && ev.pointerId !== startPoint.id)) return;
      clearHold();
      if (active) {
        node.classList.remove("ulugbek-longpress-active");
        node.removeAttribute("aria-label");
        save();
        active = null;
        if (suppressClick) setTimeout(() => { suppressClick = false; }, 0);
      }
      startPoint = null;
    }
    node.addEventListener("pointerup", endMove);
    node.addEventListener("pointercancel", endMove);
    node.addEventListener("lostpointercapture", endMove);
    node.addEventListener("contextmenu", ev => { ev.preventDefault(); });
    node.addEventListener("click", ev => { if (suppressClick) { ev.preventDefault(); ev.stopImmediatePropagation(); suppressClick = false; } }, true);
    resize.addEventListener("pointerdown", ev => {
      ev.preventDefault(); ev.stopPropagation();
      const r=node.getBoundingClientRect(), sx=ev.clientX, sy=ev.clientY;
      const move=e=>{const dx=e.clientX-sx,dy=e.clientY-sy;node.style.width=Math.max(52,Math.min(innerWidth-r.left-4,r.width+dx))+"px";node.style.height=Math.max(38,Math.min(innerHeight-r.top-4,r.height+dy))+"px";};
      const end=()=>{window.removeEventListener("pointermove",move);window.removeEventListener("pointerup",end);window.removeEventListener("pointercancel",end);save();};
      window.addEventListener("pointermove",move,{passive:false});window.addEventListener("pointerup",end,{once:true});window.addEventListener("pointercancel",end,{once:true});
    });
  }
  function scan() { selectors.forEach((selector,i)=>document.querySelectorAll(selector).forEach(node=>install(node,i))); }
  scan();
  const observer = new MutationObserver(scan);
  observer.observe(document.documentElement,{childList:true,subtree:true});
  window.addEventListener("resize",()=>{document.querySelectorAll("[data-ulugbek-movable=true]").forEach(node=>{
    const r=node.getBoundingClientRect(), x=Math.max(0,Math.min(innerWidth-r.width,r.left)), y=Math.max(0,Math.min(innerHeight-r.height,r.top));
    node.style.left=x+"px";node.style.top=y+"px";
  });});
})();