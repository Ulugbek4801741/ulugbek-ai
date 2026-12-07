"use strict";
(() => {
const $ = id => document.getElementById(id);
 const sharedThemes=["royal","ocean","emerald","gold","rose","sunset","ruby","cyber","minimal","carbon"];
 function applySharedTheme(){
  const theme=sharedThemes.includes(localStorage.getItem("market-theme"))?localStorage.getItem("market-theme"):"royal";
  const mode=localStorage.getItem("market-mode")==="dark"?"dark":"light";
  document.body.dataset.marketTheme=theme;document.body.dataset.marketMode=mode;
  const picker=document.getElementById("ulugbek-shared-theme"),toggle=document.getElementById("ulugbek-shared-mode");
  if(picker)picker.value=theme;
  if(toggle){toggle.textContent=mode==="dark"?"☀":"☾";toggle.setAttribute("aria-label",mode==="dark"?"Yorug‘ rejimga o‘tish":"Qorong‘i rejimga o‘tish")}
  document.documentElement.style.colorScheme=mode;
 }
 function initSharedTheme(){
  applySharedTheme();
  const picker=document.getElementById("ulugbek-shared-theme"),toggle=document.getElementById("ulugbek-shared-mode");
  if(picker)picker.addEventListener("change",()=>{if(sharedThemes.includes(picker.value))localStorage.setItem("market-theme",picker.value);applySharedTheme()});
  if(toggle)toggle.addEventListener("click",()=>{localStorage.setItem("market-mode",document.body.dataset.marketMode==="dark"?"light":"dark");applySharedTheme()});
  window.addEventListener("storage",event=>{if(event.key==="market-theme"||event.key==="market-mode")applySharedTheme()});
 }

 initSharedTheme();
const API_BASE_VALUE = typeof window.ULUGBEK_API_BASE_URL === "string" && window.ULUGBEK_API_BASE_URL.trim() ? window.ULUGBEK_API_BASE_URL.trim() : (window.Capacitor?.isNativePlatform?.() ? "https://ulugbek-ai1.onrender.com" : window.location.origin);
const API_BASE = API_BASE_VALUE.endsWith("/") ? API_BASE_VALUE.slice(0, -1) : API_BASE_VALUE;
const API = API_BASE + "/api/taxi";
const DRIVER_KEY = "ulugbek-taxi-driver-token";
const RIDE_KEY = "ulugbek-taxi-passenger-ride";
let driverToken = localStorage.getItem(DRIVER_KEY) || "";
let driverId = "";
let activeRide = null;
let rideToken = "";
let pollHandle = null;
let taxiMap = null;
let driverMapAnchor = null;
let pickupMarker = null;
let driverWatchId = null, driverPreviewWatchId = null, driverGpsRideId = "", driverGpsLastSent = 0, driverGpsMap = null, driverGpsMarker = null;
let passengerGpsMap = null, passengerGpsMarker = null, passengerGpsTimer = null, lastTripRenderKey = "";
let taxiNavSteps=[],taxiNavAnnounced=new Set(),taxiCameraPoints=[],taxiCameraMarkers=null,taxiLastRadarFetch=0,taxiAlertedCameras=new Set(),taxiVoiceEnabled=false,driverRouteLayer=null;
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money = value => Number(value || 0).toLocaleString("uz-UZ") + " so‘m";
function toast(message){const node=$("taxi-toast");node.textContent=message;node.classList.add("show");clearTimeout(node._timer);node._timer=setTimeout(()=>node.classList.remove("show"),2800);}
async function api(path, options={}) {
 const headers={"Content-Type":"application/json",...(options.headers||{})};
 const token=options.token===undefined?driverToken:options.token;
 if(token) headers.Authorization="Bearer "+token;
 const response=await fetch(API+path,{method:options.method||"GET",headers,body:options.body?JSON.stringify(options.body):undefined,cache:"no-store"});
 const data=await response.json().catch(()=>({ok:false,error:"Server javobi JSON emas."}));
 if(!response.ok||data.ok===false) {
  const error=new Error(data.error||("HTTP "+response.status));
  error.status=response.status;
  throw error;
 }
 return data;
}
function readDocument(file){return new Promise((resolve,reject)=>{if(!file)return reject(new Error("Uchala hujjat faylini tanlang."));if(file.size>2*1024*1024)return reject(new Error(file.name+" 4 MB dan katta."));const reader=new FileReader();reader.onload=()=>resolve({dataBase64:String(reader.result).split(",")[1],fileName:file.name,mimeType:file.type});reader.onerror=()=>reject(new Error(file.name+" o‘qilmadi."));reader.readAsDataURL(file);});}
function taxiDistance(a,b,c,d){const R=6371000,rad=x=>x*Math.PI/180,dl=rad(c-a),dn=rad(d-b),q=Math.sin(dl/2)**2+Math.cos(rad(a))*Math.cos(rad(c))*Math.sin(dn/2)**2;return 2*R*Math.asin(Math.sqrt(q))}
function taxiSpeak(message){if(!window.speechSynthesis)return;window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(message);u.lang="uz-UZ";window.speechSynthesis.speak(u)}
async function loadTaxiCameras(lat,lng){try{const r=await fetch(API_BASE+"/api/transport/cameras?lat="+lat+"&lng="+lng+"&radius=5000",{cache:"no-store"}),d=await r.json();if(!r.ok)throw Error(d.error||"Radar manbasi yo‘q");taxiCameraPoints=d.cameras||[];if(driverGpsMap){if(taxiCameraMarkers)driverGpsMap.removeLayer(taxiCameraMarkers);taxiCameraMarkers=L.layerGroup(taxiCameraPoints.map(c=>L.circleMarker([c.lat,c.lng],{radius:7,color:"#e3a12f",fillColor:"#e3a12f",fillOpacity:.85}).bindPopup("OSM xaritasida belgilangan tezlik nazorati nuqtasi"+(c.maxspeed?" · limit "+c.maxspeed:"")))).addTo(driverGpsMap)}taxiLastRadarFetch=Date.now();}catch(e){if($("gps-driver-status"))$("gps-driver-status").textContent="Radar bazasi olinmadi; yo‘l belgilariga amal qiling."}}
function checkTaxiNavigation(lat,lng,speed){if(Date.now()-taxiLastRadarFetch>60000)loadTaxiCameras(lat,lng);const step=taxiNavSteps.find(x=>!taxiNavAnnounced.has(x.id));if(step&&taxiDistance(lat,lng,step.lat,step.lng)<250){taxiNavAnnounced.add(step.id);if(taxiVoiceEnabled)taxiSpeak("250 metrda "+step.text)}const camera=taxiCameraPoints.find(x=>taxiDistance(lat,lng,x.lat,x.lng)<500&&!taxiAlertedCameras.has(x.id));if(camera){taxiAlertedCameras.add(camera.id);let message="Oldinda OSM xaritasida belgilangan tezlik nazorati nuqtasi bor. Tezlik chekloviga rioya qiling.";const limit=parseInt(String(camera.maxspeed||"").replace(/[^0-9]/g,""),10);if(Number.isFinite(speed)&&Number.isFinite(limit)&&speed>limit+3)message="Diqqat. Tezlik cheklovidan oshdingiz. Sekinlashing.";if(taxiVoiceEnabled)taxiSpeak(message);toast(message)}for(const camera of taxiCameraPoints){if(taxiDistance(lat,lng,camera.lat,camera.lng)>1000)taxiAlertedCameras.delete(camera.id)}}
async function startTaxiNavigation(rideId){try{const d=await api("/driver/rides"),ride=d.rides.find(x=>x.id===rideId);if(!ride)throw Error("Faol safar topilmadi.");if(!driverGpsMap)driverGpsMap=makeLiveMap("driver-live-map");if(!driverGpsMap)throw Error("Xarita yuklanmadi.");const geocode=async address=>{const r=await fetch("https://nominatim.openstreetmap.org/search?format=json&limit=1&q="+encodeURIComponent(address+" "+ride.city),{headers:{"Accept-Language":"uz"}}),a=await r.json();if(!a[0])throw Error("Manzil koordinatasi topilmadi: "+address);return a[0]};const from=ride.pickupLocation?{lat:ride.pickupLocation.lat,lon:ride.pickupLocation.lng}:await geocode(ride.pickup);const to=await geocode(ride.destination);const rr=await fetch("https://router.project-osrm.org/route/v1/driving/"+from.lon+","+from.lat+";"+to.lon+","+to.lat+"?overview=full&geometries=geojson&steps=true");const rd=await rr.json(),route=rd.routes?.[0];if(!route)throw Error("Yo‘nalish xizmati javob bermadi.");if(driverRouteLayer)driverGpsMap.removeLayer(driverRouteLayer);driverRouteLayer=L.geoJSON(route.geometry,{style:{color:"#e8b72f",weight:6}}).addTo(driverGpsMap);driverGpsMap.fitBounds(driverRouteLayer.getBounds(),{padding:[24,24]});taxiNavSteps=route.legs[0].steps.filter(x=>x.maneuver?.location).map((x,i)=>({id:String(i),lat:x.maneuver.location[1],lng:x.maneuver.location[0],text:({left:"chapga",right:"o‘ngga",straight:"to‘g‘ri",uturn:"qayrilib"}[x.maneuver.modifier]||"yo‘nalishda")+" buriling"+(x.name?" "+x.name:"")}));taxiNavAnnounced.clear();taxiAlertedCameras.clear();taxiVoiceEnabled=true;if($("gps-driver-status"))$("gps-driver-status").textContent="Navigator: "+(route.distance/1000).toFixed(1)+" km · "+Math.round(route.duration/60)+" daqiqa · ovozli ko‘rsatma yoqilgan";if(window.speechSynthesis)taxiSpeak("Yo‘nalish boshlandi. Tezlik cheklovlariga rioya qiling.");startDriverGps(rideId);loadTaxiCameras(Number(from.lat),Number(from.lon));}catch(e){toast("Navigator: "+e.message)}}
function addResilientMapLayers(map,node){
 const road=L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'});
 const satellite=L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",{maxZoom:19,attribution:"Imagery © Esri, Maxar, Earthstar Geographics"});
 let roadErrors=0,carto=null;
 road.on("tileload",()=>{node.dataset.tileState="road-ready";});
 road.on("tileerror",()=>{if(++roadErrors>=3&&!carto){carto=L.tileLayer("https://basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",{maxZoom:20,attribution:"© OpenStreetMap © CARTO"});if(map.hasLayer(road))map.removeLayer(road);carto.addTo(map);node.dataset.tileState="fallback-carto";}});
 satellite.on("tileload",()=>{node.dataset.tileState="satellite-ready";});
 let satelliteErrors=0,roadFallback=null;
 satellite.on("tileload",()=>{node.dataset.tileState="satellite-ready";});
 satellite.on("tileerror",()=>{if(++satelliteErrors>=3&&!roadFallback){roadFallback=L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap contributors"});roadFallback.addTo(map);node.dataset.tileState="road-fallback";}});
 satellite.addTo(map);
 const earth=window.Ulugbek3DMap&&window.Ulugbek3DMap.attach(map,node,{showGps:true});
 if(!earth){
  const controls=L.control({position:"topright"});
  controls.onAdd=()=>{
   const box=L.DomUtil.create("div","ulugbek-map-fallback-controls");
   box.style.cssText="display:flex;flex-direction:column;gap:7px;padding:0;margin:8px 8px 0 0;";
   const make=(label)=>{const b=L.DomUtil.create("button","",box);b.type="button";b.textContent=label;b.style.cssText="min-height:42px;min-width:146px;padding:0 12px;border:1px solid #d8dee7;border-radius:13px;background:#fff;color:#17212b;box-shadow:0 2px 12px #10203030;font:800 12px system-ui;";return b;};
   const sat=make("🛰 Sun’iy yo‘ldosh"),roadBtn=make("🗺 Yo‘l xaritasi"),gps=make("◎ Jonli GPS");
   sat.onclick=()=>{if(map.hasLayer(road))map.removeLayer(road);if(!map.hasLayer(satellite))satellite.addTo(map);};
   roadBtn.onclick=()=>{if(map.hasLayer(satellite))map.removeLayer(satellite);if(!map.hasLayer(road))road.addTo(map);};
   gps.onclick=()=>{if(!navigator.geolocation){gps.textContent="GPS mavjud emas";return;}gps.textContent="GPS aniqlanmoqda…";navigator.geolocation.getCurrentPosition(p=>{const ll=[p.coords.latitude,p.coords.longitude];map.setView(ll,17);if(node._ulugbekGpsMarker)node._ulugbekGpsMarker.setLatLng(ll);else node._ulugbekGpsMarker=L.circleMarker(ll,{radius:9,color:"#fff",weight:3,fillColor:"#1688e8",fillOpacity:1}).addTo(map);node._ulugbekGpsMarker.bindPopup("Sizning joylashuvingiz").openPopup();gps.textContent="◎ Jonli GPS";},e=>{gps.textContent=e.code===1?"GPS ruxsati kerak":"GPS topilmadi";setTimeout(()=>gps.textContent="◎ Jonli GPS",2400);},{enableHighAccuracy:true,timeout:15000,maximumAge:5000});};
   L.DomEvent.disableClickPropagation(box);L.DomEvent.disableScrollPropagation(box);return box;
  };
  controls.addTo(map);
 }else node.dataset.mapState="3d-loading";
 return {road,satellite,earth};
}
function initializeTaxiMap(){
 const node=$("taxi-map");
 if(!node)return;
 if(!window.L){
  node.dataset.mapState="library-loading";
  if(!window.__taxiLeafletFallbackLoading){
   window.__taxiLeafletFallbackLoading=true;
   const fallback=document.createElement("script");
   fallback.src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
   fallback.onload=()=>{window.__taxiLeafletFallbackLoading=false;initializeTaxiMap();if(driverGpsMap)driverGpsMap.invalidateSize(true);};
   fallback.onerror=()=>{window.__taxiLeafletFallbackLoading=false;node.dataset.mapState="library-error";console.error("Leaflet CDN load failed");};
   document.head.appendChild(fallback);
  }
  return;
 }
 if(taxiMap){requestAnimationFrame(()=>taxiMap.invalidateSize(true));return;}
 try{
  taxiMap=L.map(node,{zoomControl:true,scrollWheelZoom:false}).setView([39.7747,64.4286],13);
  addResilientMapLayers(taxiMap,node);
  taxiMap.on("click",event=>setPickupMarker(event.latlng.lat,event.latlng.lng,true));
  node.dataset.mapState="ready";
  requestAnimationFrame(()=>setTimeout(()=>taxiMap&&taxiMap.invalidateSize(true),120));
 }catch(error){
  node.dataset.mapState="error";
  console.error("Taxi map initialization failed:",error);
 }
}
function setPickupMarker(lat,lng,fromMap=false){
 $("ride-form").elements.pickupLat.value=Number(lat).toFixed(6);
 $("ride-form").elements.pickupLng.value=Number(lng).toFixed(6);
 if(!taxiMap) initializeTaxiMap();
 if(taxiMap){
  if(pickupMarker) pickupMarker.setLatLng([lat,lng]);
  else pickupMarker=L.marker([lat,lng]).addTo(taxiMap);
  pickupMarker.bindPopup("Safar boshlanish nuqtasi").openPopup();
  taxiMap.setView([lat,lng],16);
 }
 if(fromMap) toast("Xaritada olish nuqtasi belgilandi. Manzil nomini ham kiriting.");
}
function makeLiveMap(id, center=[39.7747,64.4286], zoom=14){
 const node=$(id);if(!node||!window.L)return null;
 const map=L.map(node,{zoomControl:true,scrollWheelZoom:false}).setView(center,zoom);
 addResilientMapLayers(map,node);
 return map;
}
function nativeGps(method,options={}){const C=window.Capacitor;if(C?.Plugins?.BackgroundLocation?.[method])return C.Plugins.BackgroundLocation[method](options);if(typeof C?.nativePromise==="function")return C.nativePromise("BackgroundLocation",method,options);return null;}
function stopDriverGps(message="GPS kuzatuv to‘xtatildi."){
 if(driverWatchId!==null&&navigator.geolocation)navigator.geolocation.clearWatch(driverWatchId);const nativeStop=nativeGps("stop");if(nativeStop)nativeStop.catch(()=>{});
 driverWatchId=null;driverGpsRideId="";driverGpsLastSent=0;
 if($("gps-driver-status"))$("gps-driver-status").textContent=message;
}
function startDriverGps(rideId){
 // Stop the local preview watcher before starting passenger-sharing GPS.
 stopDriverPreviewGps();
 $("driver-online").checked=false;
 syncDriverOnlineUI(false);
 if($("driver-preview-gps"))$("driver-preview-gps").disabled=true;
 stopDriverGps("GPS qayta ulanmoqda…");driverGpsRideId=rideId;
 if(!driverGpsMap)driverGpsMap=makeLiveMap("driver-live-map");
 if(driverGpsMap)requestAnimationFrame(()=>driverGpsMap.invalidateSize());
 const nativeStart=nativeGps("start",{endpointUrl:API+"/driver/location",bearerToken:driverToken,bodyFields:{rideId},cameraApiUrl:API_BASE+"/api/transport/cameras",navigationSteps:taxiNavSteps});
 if(nativeStart){nativeStart.then(()=>{if($("gps-driver-status"))$("gps-driver-status").textContent="Android fon GPS faol · doimiy bildirishnoma yoqildi";toast("Android fon GPS kuzatuvi ishga tushdi.");}).catch(err=>{if($("gps-driver-status"))$("gps-driver-status").textContent="Fon GPS xatosi: "+err.message;toast(err.message);});return;}
 if(!navigator.geolocation){toast("Bu qurilmada GPS mavjud emas.");return;}
 if(!window.isSecureContext){toast("GPS uchun HTTPS ulanishi kerak.");return;}
 if($("gps-driver-status"))$("gps-driver-status").textContent="GPS ruxsati kutilmoqda… (brauzer rejimi; ekran o‘chsa uzilishi mumkin)";
 driverWatchId=navigator.geolocation.watchPosition(async pos=>{
  if(!driverGpsRideId||driverGpsRideId!==rideId)return;
  const now=Date.now();if(now-driverGpsLastSent<4500)return;driverGpsLastSent=now;
  const lat=pos.coords.latitude,lng=pos.coords.longitude;checkTaxiNavigation(lat,lng,pos.coords.speed==null?null:pos.coords.speed*3.6);
  if(driverGpsMap){
   if(driverGpsMarker)driverGpsMarker.setLatLng([lat,lng]);
   else driverGpsMarker=L.marker([lat,lng]).addTo(driverGpsMap).bindPopup("Sizning joylashuvingiz");
   driverGpsMap.setView([lat,lng],16);
  }
  try{
   await api("/driver/location",{method:"POST",body:{rideId,lat,lng,accuracy:pos.coords.accuracy,heading:pos.coords.heading,speed:pos.coords.speed}});
   if($("gps-driver-status"))$("gps-driver-status").textContent="GPS faol · aniqlik ±"+Math.round(pos.coords.accuracy)+" m · "+new Date().toLocaleTimeString("uz-UZ");
  }catch(err){
   if($("gps-driver-status"))$("gps-driver-status").textContent="GPS yuborilmadi: "+err.message;
   if(err.message.includes("faol safar"))stopDriverGps("Safar faol emas — GPS to‘xtatildi.");
  }
 },err=>{
  const msg=err.code===1?"Joylashuv ruxsati rad etildi.":err.code===2?"GPS signali topilmadi.":"GPS javobi kechikdi.";
  if($("gps-driver-status"))$("gps-driver-status").textContent=msg;
 },{enableHighAccuracy:true,maximumAge:3000,timeout:15000});
}
async function updatePassengerGps(rideId,token){
 if(!passengerGpsMap)passengerGpsMap=makeLiveMap("passenger-live-map");
 if(passengerGpsMap)requestAnimationFrame(()=>passengerGpsMap.invalidateSize());
 try{
  const data=await api("/rides/"+encodeURIComponent(rideId)+"/location",{token});
  const loc=data.location;
  if(!loc){if($("gps-passenger-status"))$("gps-passenger-status").textContent=data.stale?"Haydovchining GPS signali eskirgan.":"Haydovchi GPS yuborishi kutilmoqda.";return;}
  if(passengerGpsMap){
   if(passengerGpsMarker)passengerGpsMarker.setLatLng([loc.lat,loc.lng]);
   else passengerGpsMarker=L.marker([loc.lat,loc.lng]).addTo(passengerGpsMap).bindPopup("Haydovchi joylashuvi");
   passengerGpsMap.setView([loc.lat,loc.lng],16);
  }
  if($("gps-passenger-status"))$("gps-passenger-status").textContent="Haydovchi joylashuvi yangilandi · ±"+loc.accuracy+" m · "+new Date(loc.updatedAt).toLocaleTimeString("uz-UZ");
 }catch(err){if($("gps-passenger-status"))$("gps-passenger-status").textContent="GPS ma’lumotini olishda xatolik: "+err.message;}
}
function mountDriverMap(fullscreen){
  const node=$("driver-live-map");
  if(!node)return;
  if(!driverMapAnchor){
   driverMapAnchor=document.createComment("driver-map-original-position");
   node.parentNode.insertBefore(driverMapAnchor,node);
  }
  if(fullscreen){
   if(node.parentNode!==document.body)document.body.appendChild(node);
   node.classList.add("driver-map-fullscreen");
   document.body.classList.add("driver-map-mode");
  }else{
   document.body.classList.remove("driver-map-mode");
   node.classList.remove("driver-map-fullscreen");
   if(driverMapAnchor.parentNode)driverMapAnchor.parentNode.insertBefore(node,driverMapAnchor.nextSibling);
  }
  if(driverGpsMap)requestAnimationFrame(()=>setTimeout(()=>driverGpsMap&&driverGpsMap.invalidateSize(true),180));
}
function showTab(tab){
  document.querySelectorAll(".taxi-tabs button").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));
  ["passenger","driver","trip"].forEach(name=>$(name+"-panel").hidden=name!==tab);
  if(tab==="driver"){
   loadDriver();
   if(driverToken && !$("driver-dashboard").hidden){
    mountDriverMap(true);
    if(!driverGpsMap)driverGpsMap=makeLiveMap("driver-live-map");
    if(driverGpsMap)requestAnimationFrame(()=>setTimeout(()=>driverGpsMap&&driverGpsMap.invalidateSize(true),220));
   }else{
    mountDriverMap(false);
   }
  }else{
   mountDriverMap(false);
  }
  if(tab==="trip") refreshTrip();
  if(tab==="passenger" && taxiMap) requestAnimationFrame(()=>taxiMap.invalidateSize());
}
document.querySelectorAll(".taxi-tabs button").forEach(b=>b.addEventListener("click",()=>showTab(b.dataset.tab)));
$("use-location").addEventListener("click",async()=>{
 const button=$("use-location");
 if(!navigator.geolocation){toast("Bu brauzer joylashuvni qo‘llamaydi.");return;}
 if(!window.isSecureContext){toast("GPS uchun sahifani HTTPS orqali oching.");return;}
 button.disabled=true;
 const status=$("gps-location-status");
 if(status)status.textContent="Telefon joylashuvi aniqlanmoqda…";
 const locate=options=>new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,options));
 try{
  let pos;
  try{pos=await locate({enableHighAccuracy:true,timeout:20000,maximumAge:0});}
  catch(firstError){
   if(firstError.code===1)throw firstError;
   if(status)status.textContent="GPS signali sust. Tarmoq orqali joylashuv tekshirilmoqda…";
   pos=await locate({enableHighAccuracy:false,timeout:25000,maximumAge:0});
  }
  const {latitude:lat,longitude:lng,accuracy}=pos.coords;
  setPickupMarker(lat,lng);
  if(status)status.textContent="Joylashuvingiz xaritada ko‘rsatildi · aniqlik ±"+Math.round(accuracy)+" m.";
  toast("Joylashuvingiz xaritada belgilandi.");
 }catch(err){
  const message=err.code===1
   ?"Joylashuv ruxsati rad etildi. Android sozlamalarida ChatGPT emas, brauzer (Chrome) uchun Location ruxsatini yoqing."
   :err.code===2
   ?"Telefon joylashuvni aniqlay olmadi. GPS/Location va Google Location Accuracy xizmatini yoqing."
   :"GPS javobi vaqtida kelmadi. Ochiq joyda qayta urinib ko‘ring.";
  if(status)status.textContent=message;
  toast(message);
 }finally{button.disabled=false;}
});
$("ride-form").addEventListener("submit",async e=>{
 e.preventDefault();const form=e.currentTarget;const button=form.querySelector('button[type="submit"]');button.disabled=true;
 const body=Object.fromEntries(new FormData(form).entries());body.offeredFare=Number(body.offeredFare);
 
 if(!body.scheduledAt)delete body.scheduledAt;
 body.pickupLocation=body.pickupLat&&body.pickupLng?{lat:Number(body.pickupLat),lng:Number(body.pickupLng)}:null;
 delete body.pickupLat;delete body.pickupLng;
 try{
  const data=await api("/rides",{method:"POST",token:"",body});
  activeRide=data.ride;rideToken=data.token;
  localStorage.setItem(RIDE_KEY,JSON.stringify({id:activeRide.id,token:rideToken,pin:data.pin}));
  toast("Buyurtma yuborildi. Haydovchilar taklifi kutilmoqda.");
  showTab("trip");await refreshTrip();
 }catch(err){toast(err.message);}finally{button.disabled=false;}
});
$("driver-login-button").addEventListener("click",async()=>{
 const button=$("driver-login-button");button.disabled=true;
 try{
  if(!driverToken)throw new Error("Bu qurilmada saqlangan haydovchi sessiyasi topilmadi. Birinchi marta ro‘yxatdan o‘ting.");
  await loadDriver();
  if(!driverId)throw new Error("Haydovchi profili ochilmadi. Qayta ro‘yxatdan o‘tish o‘rniga yordamga murojaat qiling.");
  toast("Saqlangan haydovchi profilingiz ochildi.");
 }catch(err){toast(err.message);}
 finally{button.disabled=false;}
});
$("driver-form").addEventListener("submit",async e=>{
 e.preventDefault();const form=e.currentTarget;const button=form.querySelector('button[type="submit"]');button.disabled=true;
 const body=Object.fromEntries(new FormData(form).entries());body.selfEmployed=form.elements.selfEmployed.checked;body.confirmLegal=form.elements.confirmLegal.checked;
 const files={driver_license:form.elements.driverLicenseFile.files[0],vehicle_registration:form.elements.vehicleRegistrationFile.files[0],transport_license:form.elements.transportLicenseFile.files[0]};

 try{
  const data=await api("/drivers/register",{method:"POST",token:"",body:{name:body.name,city:body.city,car:body.car,plate:body.plate,licenseCard:body.licenseCard,carClass:body.carClass,selfEmployed:body.selfEmployed,confirmLegal:body.confirmLegal}});
  driverToken=data.token;localStorage.setItem(DRIVER_KEY,driverToken);
  const documents=[];for(const [type,file] of Object.entries(files))documents.push({type,...await readDocument(file)});
  await api("/drivers/"+encodeURIComponent(data.driver.id)+"/documents",{method:"POST",body:{documents}});
  toast("Profil va hujjatlar yuborildi. Administrator tasdig‘ini kuting.");await loadDriver();
 }catch(err){toast(err.message);if(driverToken)await loadDriver();}finally{button.disabled=false;}
});
$("driver-document-resubmit").addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector('button[type="submit"]');button.disabled=true;try{const documents=[];documents.push({type:"driver_license",...await readDocument(form.elements.driverLicenseFile.files[0])});documents.push({type:"vehicle_registration",...await readDocument(form.elements.vehicleRegistrationFile.files[0])});documents.push({type:"transport_license",...await readDocument(form.elements.transportLicenseFile.files[0])});await api("/drivers/"+encodeURIComponent(driverId)+"/documents",{method:"POST",body:{documents}});toast("Hujjatlar qayta yuborildi. Tekshiruv kutilmoqda.");await loadDriver();}catch(err){toast(err.message);}finally{button.disabled=false;}});
async function loadTaxiAdminReviews(){const host=$("taxi-admin-driver-list");host.innerHTML='<p class="empty-state">Yuklanmoqda...</p>';try{const r=await fetch(API+"/admin/drivers/pending",{cache:"no-store"}),d=await r.json();if(!r.ok)throw Error(d.error||"Administrator ruxsati kerak.");if(!d.drivers.length){host.innerHTML='<p class="empty-state">Tekshiruv kutilayotgan haydovchilar yo‘q.</p>';return;}host.innerHTML=d.drivers.map(item=>'<article class="taxi-admin-driver"><b>'+esc(item.driver.name)+' · '+esc(item.driver.city)+'</b><p>'+esc(item.driver.car)+' · '+esc(item.driver.plate)+'</p><small>Holat: '+esc(item.driver.verificationStatus)+'</small>'+(item.missingDocuments.length?'<p>Yetishmaydi: '+esc(item.missingDocuments.join(", "))+'</p>':"")+(item.documents||[]).map(doc=>'<div class="taxi-admin-document"><span>'+esc(doc.document_type)+' · '+esc(doc.review_status)+'</span><a href="'+API+'/admin/drivers/'+encodeURIComponent(item.driver.id)+'/documents/'+encodeURIComponent(doc.document_type)+'" target="_blank" rel="noopener">Hujjatni ko‘rish</a><button class="approve" type="button" data-admin-review="approved" data-driver="'+esc(item.driver.id)+'" data-document="'+esc(doc.document_type)+'">Tasdiqlash</button><button class="reject" type="button" data-admin-review="rejected" data-driver="'+esc(item.driver.id)+'" data-document="'+esc(doc.document_type)+'">Rad etish</button></div>').join("")+'</article>').join("");}catch(err){host.innerHTML='<p class="empty-state">'+esc(err.message)+'</p>';}}
$("taxi-admin-refresh").addEventListener("click",loadTaxiAdminReviews);
$("taxi-admin-driver-list").addEventListener("click",async e=>{const button=e.target.closest("[data-admin-review]");if(!button)return;button.disabled=true;try{const r=await fetch(API+"/admin/drivers/"+encodeURIComponent(button.dataset.driver)+"/documents/"+encodeURIComponent(button.dataset.document)+"/review",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({decision:button.dataset.adminReview,note:"Operator tomonidan ko‘rib chiqildi"})}),d=await r.json();if(!r.ok)throw Error(d.error||"Qaror saqlanmadi.");toast(d.canGoOnline?"Haydovchi to‘liq tasdiqlandi.":"Hujjat qarori saqlandi.");await loadTaxiAdminReviews();}catch(err){toast(err.message);}finally{button.disabled=false;}});
async function loadDriver(){
 if(!driverToken){$("driver-register-wrap").hidden=false;$("driver-dashboard").hidden=true;return;}
 try{
  const data=await api("/driver/me");
  driverId=data.driver.id;
  $("driver-register-wrap").hidden=true;$("driver-dashboard").hidden=false;
  if(!$("driver-panel").hidden)mountDriverMap(true);
  $("driver-name").textContent=data.driver.name+" · "+data.driver.city;
  $("driver-car").textContent=data.driver.car+" · "+data.driver.plate;
  $("driver-online").checked=data.driver.available;
  $("driver-online").disabled=!data.canGoOnline;
  if($("driver-approval-status"))$("driver-approval-status").textContent=data.canGoOnline?"✓ Hujjatlaringiz tasdiqlangan. Onlayn bo‘lishingiz mumkin.":"Hujjat holati: "+(data.driver.verificationStatus||"tekshirilmagan")+". Uchala hujjat administrator tomonidan tasdiqlanmaguncha onlayn bo‘lish yopiq.";
  const requiredDocs=data.requiredDocuments||["driver_license","vehicle_registration","transport_license"],submittedDocs=data.documents||[];
  const needsResubmit=submittedDocs.some(doc=>doc.review_status==="rejected")||requiredDocs.some(type=>!submittedDocs.some(doc=>doc.document_type===type));
  if($("driver-document-resubmit"))$("driver-document-resubmit").hidden=!needsResubmit;
  $("driver-completed-rides").textContent=String(Number(data.driver.completedRides||0));
  $("driver-rating").textContent=Number(data.driver.rating||0).toFixed(1);
  $("driver-city-label").textContent=data.driver.city||"—";
  syncDriverOnlineUI(data.driver.available);
  await refreshDriverRides();
  if(!driverGpsMap)driverGpsMap=makeLiveMap("driver-live-map");
  if(driverGpsMap)requestAnimationFrame(()=>driverGpsMap.invalidateSize());
  if($("driver-preview-gps"))$("driver-preview-gps").disabled=!data.driver.available;
 }catch(err){
  if(err.status===401){
   localStorage.removeItem(DRIVER_KEY);driverToken="";
   $("driver-register-wrap").hidden=false;$("driver-dashboard").hidden=true;
   toast("Haydovchi kaliti yaroqsiz. Qayta ro‘yxatdan o‘ting.");
  }else{
   // Temporary network/server errors must not erase a valid driver session.
   $("driver-register-wrap").hidden=true;$("driver-dashboard").hidden=false;
   toast("Haydovchi profili serverdan yuklanmadi: "+err.message+". Qayta urinib ko‘ring.");
  }
 }
}
function syncDriverOnlineUI(available){
 const title=$("driver-online-title"),subtitle=$("driver-online-subtitle");
 if(title)title.textContent=available?"ONLAYN HOLATDA":"ONLAYN BO‘LISH";
 if(subtitle)subtitle.textContent=available?"Yangi buyurtmalarni qabul qilyapsiz":"Buyurtmalarni qabul qilishni boshlang";
}
$("driver-online").addEventListener("change",async e=>{
 const requested=e.target.checked;
 e.target.disabled=true;
 try{
  if(!e.target.checked&&driverGpsRideId)await api("/driver/location/stop",{method:"POST",body:{rideId:driverGpsRideId}});
  await api("/driver/availability",{method:"POST",body:{available:e.target.checked}});
  if(!e.target.checked){stopDriverPreviewGps();stopDriverGps("Siz oflayn holatdasiz — GPS to‘xtatildi.");}
  if($("driver-preview-gps"))$("driver-preview-gps").disabled=!e.target.checked;
  if(e.target.checked){if(!driverGpsMap)driverGpsMap=makeLiveMap("driver-live-map");if(driverGpsMap)requestAnimationFrame(()=>setTimeout(()=>driverGpsMap&&driverGpsMap.invalidateSize(true),120));startDriverPreviewGps();}
  syncDriverOnlineUI(e.target.checked);
  toast(e.target.checked?"Siz onlayn holatdasiz. Telefon GPS ruxsatini tasdiqlang.":"Siz oflayn holatdasiz.");
  await refreshDriverRides();
 }catch(err){e.target.checked=!requested;syncDriverOnlineUI(e.target.checked);toast(err.message);}
 finally{e.target.disabled=false;}
});
$("driver-preview-gps")?.addEventListener("click",startDriverPreviewGps);
function stopDriverPreviewGps(){
 if(driverPreviewWatchId!==null&&navigator.geolocation)navigator.geolocation.clearWatch(driverPreviewWatchId);
 driverPreviewWatchId=null;
 if($("gps-driver-status"))$("gps-driver-status").textContent="GPS xarita oldindan ko‘rish to‘xtatildi. Faol safar GPS alohida boshqariladi.";
}
function startDriverPreviewGps(){
 if(!$("driver-online")?.checked){toast("Avval Onlayn holatni yoqing.");return;}
 if(!navigator.geolocation){$("gps-driver-status").textContent="Brauzer joylashuv xizmatini qo‘llamaydi.";return;}
 if(!window.isSecureContext){$("gps-driver-status").textContent="GPS uchun HTTPS kerak.";toast("Sahifani HTTPS orqali oching.");return;}
 if(!driverGpsMap)driverGpsMap=makeLiveMap("driver-live-map");
 if(!driverGpsMap){$("gps-driver-status").textContent="Xarita kutubxonasi yuklanmadi. Internetni tekshiring.";return;}
 requestAnimationFrame(()=>setTimeout(()=>driverGpsMap&&driverGpsMap.invalidateSize(true),150));
 stopDriverPreviewGps();
 let finished=false;
 const showPosition=pos=>{
  finished=true;
  const {latitude:lat,longitude:lng,accuracy}=pos.coords;
  if(!driverGpsMap)return;
  if(driverGpsMarker)driverGpsMarker.setLatLng([lat,lng]);
  else driverGpsMarker=L.marker([lat,lng]).addTo(driverGpsMap);
  driverGpsMarker.bindPopup("Sizning joriy joylashuvingiz").openPopup();
  driverGpsMap.setView([lat,lng],16);
  $("gps-driver-status").textContent="Joylashuv xaritada ko‘rsatilyapti · aniqlik ±"+Math.round(accuracy)+" m · "+new Date().toLocaleTimeString("uz-UZ")+".";
 };
 const explainError=err=>{
  if(finished)return;
  const message=err.code===1
   ?"Joylashuv ruxsati rad etilgan (PERMISSION_DENIED). Android sozlamalarida Chrome uchun Joylashuvni ruxsat qiling."
   :err.code===2
   ?"Telefon joylashuvni aniqlay olmadi (POSITION_UNAVAILABLE). Telefonning Location/GPS tugmasini o‘chirib-yoqing, Google Location Accuracy xizmatini yoqing va ochiq joyda sinang."
   :"Joylashuv javobi vaqtida kelmadi (TIMEOUT). Internet va telefon GPS signalini tekshirib, qayta urinib ko‘ring.";
  $("gps-driver-status").textContent=message;
 };
 $("gps-driver-status").textContent="Telefon joylashuvi aniqlanmoqda… Birinchi aniqlash 30 soniyagacha davom etishi mumkin.";
 // First use Android's fused/network location provider; it often works indoors where raw GPS has no fix.
 navigator.geolocation.getCurrentPosition(pos=>{
  showPosition(pos);
  if(driverPreviewWatchId!==null)navigator.geolocation.clearWatch(driverPreviewWatchId);
  driverPreviewWatchId=navigator.geolocation.watchPosition(showPosition,err=>{
   if(!finished)explainError(err);
  },{enableHighAccuracy:true,maximumAge:15000,timeout:60000});
 },err=>{
  if(err.code===1){explainError(err);return;}
  $("gps-driver-status").textContent="Aniq GPS signali topilmadi. Tarmoq orqali joylashuv qayta tekshirilmoqda…";
  // Fallback: allow cached/coarse network location rather than requiring satellite GPS.
  navigator.geolocation.getCurrentPosition(pos=>{
   showPosition(pos);
   driverPreviewWatchId=navigator.geolocation.watchPosition(showPosition,watchErr=>{
    if(!finished)explainError(watchErr);
   },{enableHighAccuracy:false,maximumAge:30000,timeout:60000});
  },explainError,{enableHighAccuracy:false,maximumAge:120000,timeout:60000});
 },{enableHighAccuracy:false,maximumAge:60000,timeout:30000});
}
$("refresh-rides").addEventListener("click",refreshDriverRides);
async function refreshDriverRides(){
 if(!driverToken)return;
 try{
  const data=await api("/driver/rides");
  const open=data.rides.filter(r=>r.status==="searching");
  const assigned=data.rides.filter(r=>r.driver&&r.status!=="completed"&&r.status!=="cancelled");
  $("driver-rides").innerHTML=open.length?open.map(renderDriverRide).join(""):'<div class="empty-state">Hozircha yangi buyurtma yo‘q. Onlayn holatda kuting.</div>';
  $("assigned-ride").innerHTML=assigned.length?assigned.map(renderAssignedRide).join(""):'<div class="empty-state">Hozircha sizga biriktirilgan safar yo‘q.</div>';
  for(const ride of assigned)refreshDriverChat(ride.id);
  if(assigned[0]&&window.ULUGBEKPrivateCalls)window.ULUGBEKPrivateCalls.configure({service:"taxi",contextId:assigned[0].id,token:driverToken,label:"Taksi · Haydovchi"});
 }catch(err){$("driver-rides").innerHTML='<div class="empty-state">'+esc(err.message)+'</div>';}
}
function renderDriverRide(ride){
 return '<article class="ride-card"><div class="ride-card-head"><b>'+esc(ride.passengerName)+' · '+esc(ride.city)+'</b><span class="ride-fare">'+money(ride.offeredFare)+'</span></div><p>● '+esc(ride.pickup)+'<br>◆ '+esc(ride.destination)+'</p><div class="ride-card-foot"><small>'+esc(ride.carClass)+' · '+new Date(ride.createdAt).toLocaleString("uz-UZ")+'</small><div class="ride-actions"><button class="offer-btn" data-offer="'+esc(ride.id)+'" type="button">Narx taklif qilish</button></div></div></article>';
}
function renderAssignedRide(ride){
 const next={accepted:["arrived","Yo‘lovchiga yetib keldim"],arrived:["in_progress","Safar boshlandi"],in_progress:["completed","Safar tugadi"]}[ride.status];
 return '<article class="ride-card"><div class="ride-card-head"><b>'+esc(ride.passengerName)+'</b><span class="status-pill">'+esc(statusText(ride.status))+'</span></div><p>● '+esc(ride.pickup)+'<br>◆ '+esc(ride.destination)+'</p><div class="ride-card-foot"><b class="ride-fare">'+money(ride.agreedFare||ride.offeredFare)+'</b>'+(ride.status==="arrived"&&!ride.pinVerified?'<div class="taxi-pin-verify"><label>Yo‘lovchi PIN-kodi<input inputmode="numeric" maxlength="4" id="taxi-pin-'+esc(ride.id)+'" placeholder="4 xonali kod"></label><button type="button" data-pin-verify="'+esc(ride.id)+'">PIN tekshirish</button></div>':'')+(next?'<button type="button" data-next="'+esc(ride.id)+'" data-status="'+next[0]+'" '+(next[0]==="in_progress"&&!ride.pinVerified?'disabled':'')+'>'+next[1]+'</button>':'')+'<button type="button" class="location-btn" data-route-start="'+esc(ride.id)+'">Navigatorni boshlash</button><button type="button" class="location-btn" data-gps-start="'+esc(ride.id)+'">Jonli GPS kuzatuvni yoqish</button></div><section class="taxi-private-chat driver-chat"><h4>🔒 Yo‘lovchi bilan chat</h4><div id="driver-chat-'+esc(ride.id)+'" class="taxi-chat-messages">Xabarlar yuklanmoqda...</div><form data-driver-chat="'+esc(ride.id)+'" class="taxi-chat-form"><input name="message" maxlength="1000" placeholder="Yo‘lovchiga yozing" required><button type="submit">Yuborish</button></form></section></article>';
}

$("driver-rides").addEventListener("click",async e=>{
 const button=e.target.closest("[data-offer]");if(!button)return;
 const amount=prompt("Yo‘lovchiga taklif qiladigan narxingiz (so‘m):");if(amount===null)return;
 try{await api("/rides/"+encodeURIComponent(button.dataset.offer)+"/offers",{method:"POST",body:{amount:Number(amount)}});toast("Narx taklifi yo‘lovchiga yuborildi.");await refreshDriverRides();}
 catch(err){toast(err.message);}
});
$("stop-driver-gps").addEventListener("click",async()=>{
 const rideId=driverGpsRideId;
 if(!rideId){stopDriverGps("GPS ulashish faol emas.");return;}
 try{
  await api("/driver/location/stop",{method:"POST",body:{rideId}});
  stopDriverGps("GPS ulashish to‘xtatildi.");
  toast("GPS ulashish to‘xtatildi.");
 }catch(err){toast(err.message);}
});
$("assigned-ride").addEventListener("submit",async e=>{const form=e.target.closest("[data-driver-chat]");if(!form)return;e.preventDefault();const input=form.elements.message,button=form.querySelector("button"),message=input.value.trim();if(!message)return;button.disabled=true;try{await api("/rides/"+encodeURIComponent(form.dataset.driverChat)+"/messages",{method:"POST",body:{message}});input.value="";await refreshDriverChat(form.dataset.driverChat);}catch(err){toast(err.message);}finally{button.disabled=false;}});
async function refreshDriverChat(rideId){const host=$("driver-chat-"+rideId);if(!host)return;try{const d=await api("/rides/"+encodeURIComponent(rideId)+"/messages");host.innerHTML=d.messages.length?d.messages.map(m=>'<div class="taxi-chat-message '+(m.role==="driver"?"mine":"theirs")+'"><span>'+esc(m.role==="driver"?"Siz":"Yo‘lovchi")+'</span><p>'+esc(m.message)+'</p><small>'+new Date(m.createdAt).toLocaleTimeString("uz-UZ")+'</small></div>').join(""):'<p class="empty-state">Hali xabar yo‘q.</p>';host.scrollTop=host.scrollHeight;}catch(err){host.textContent=err.message;}}
$("assigned-ride").addEventListener("click",async e=>{
 const routeButton=e.target.closest("[data-route-start]");
 if(routeButton){startTaxiNavigation(routeButton.dataset.routeStart);return;}
 const gpsButton=e.target.closest("[data-gps-start]");
 if(gpsButton){startDriverGps(gpsButton.dataset.gpsStart);return;}
 const pinButton=e.target.closest("[data-pin-verify]");if(pinButton){const input=$("taxi-pin-"+pinButton.dataset.pinVerify);pinButton.disabled=true;try{await api("/rides/"+encodeURIComponent(pinButton.dataset.pinVerify)+"/verify-pin",{method:"POST",body:{pin:input?.value||""}});toast("PIN tasdiqlandi. Safarni boshlash mumkin.");await refreshDriverRides();}catch(err){toast(err.message);}finally{pinButton.disabled=false;}return;}
 const button=e.target.closest("[data-next]");if(!button)return;
 try{
  await api("/rides/"+encodeURIComponent(button.dataset.next)+"/status",{method:"POST",body:{status:button.dataset.status}});
  toast("Safar holati yangilandi.");
  if(button.dataset.status==="completed"||button.dataset.status==="cancelled"){
    stopDriverPreviewGps();
    stopDriverGps("Safar yakunlandi — GPS to‘xtatildi.");
    $("driver-online").checked=false;
    syncDriverOnlineUI(false);
    if($("driver-preview-gps"))$("driver-preview-gps").disabled=true;
   }
  await refreshDriverRides();
 }catch(err){toast(err.message);}
});
function statusText(status){return ({searching:"Haydovchi qidirilmoqda",accepted:"Haydovchi tanlandi",arrived:"Haydovchi yetib keldi",in_progress:"Safar davom etmoqda",completed:"Safar yakunlandi",cancelled:"Bekor qilindi"})[status]||status;}
async function loadTaxiPaymentReadiness(){const button=$("taxi-pay"),status=$("taxi-payment-status"),select=$("taxi-payment-provider");if(!button||!status||!select)return;try{const r=await fetch(API_BASE+"/api/transport/payments/status",{cache:"no-store"}),d=await r.json();if(!r.ok)throw Error(d.error||"To‘lov holati olinmadi.");const ready={payme:d.payme?.callbackEnabled===true,click:d.click?.callbackEnabled===true,uzum:d.uzum?.callbackEnabled===true};for(const option of select.options)option.disabled=!ready[option.value];const any=Object.values(ready).some(Boolean);button.disabled=!any;status.textContent=any?"Ulangan to‘lov provayderini tanlang.":"Onlayn to‘lov provayderlari ulanmagan. Hozircha haydovchiga naqd to‘lang.";}catch(_){button.disabled=true;status.textContent="Onlayn to‘lov holati aniqlanmadi. Hozircha naqd hisob-kitobdan foydalaning.";}}
void loadTaxiPaymentReadiness();
$("taxi-pay").addEventListener("click",async()=>{const saved=loadSavedRide(),rideId=activeRide?.id||driverGpsRideId||saved?.id,token=rideToken||saved?.token||driverToken,provider=$("taxi-payment-provider").value;if(!rideId||!token)return toast("Avval faol safar bo‘lishi kerak.");try{const r=await fetch(API_BASE+"/api/transport/payments/checkout",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({service:"taxi",referenceId:rideId,provider})}),d=await r.json();if(!r.ok)throw Error(d.error||"To‘lovni boshlash xatosi");$("taxi-payment-status").textContent=d.message+" · "+(d.accountCode||d.invoiceId||"");if(d.accountCode&&navigator.clipboard?.writeText)navigator.clipboard.writeText(d.accountCode).catch(()=>{});toast(d.message||"To‘lov so‘rovi yaratildi.");}catch(e){$("taxi-payment-status").textContent=e.message;toast(e.message)}});
$("taxi-sos").addEventListener("click",()=>{const saved=loadSavedRide(),rideId=activeRide?.id||driverGpsRideId||saved?.id,token=rideToken||saved?.token||driverToken;if(!rideId||!token){toast("Faol safar topilmadi. Favqulodda vaziyatda 112 ga qo‘ng‘iroq qiling.");return window.location.href="tel:112";}if(!navigator.geolocation)return window.location.href="tel:112";navigator.geolocation.getCurrentPosition(async pos=>{try{const r=await fetch(API_BASE+"/api/transport/sos",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({service:"taxi",referenceId:rideId,lat:pos.coords.latitude,lng:pos.coords.longitude})});const d=await r.json();if(!r.ok)throw Error(d.error||"SOS serverga yuborilmadi");toast("SOS serverga yozildi. 112 qo‘ng‘irog‘i ochilmoqda.");}catch(e){toast(e.message+" 112 ga bevosita qo‘ng‘iroq qiling.");}finally{window.location.href="tel:112"}},()=>{toast("GPS topilmadi. 112 ga qo‘ng‘iroq ochiladi.");window.location.href="tel:112"},{enableHighAccuracy:true,timeout:10000,maximumAge:5000})});
function loadSavedRide(){
 try{const value=JSON.parse(localStorage.getItem(RIDE_KEY)||"null");if(value?.id&&value?.token){rideToken=value.token;return value;}}catch(_){}return null;
}
async function refreshTrip(){
 const saved=loadSavedRide();
 if(!saved){lastTripRenderKey="";$("trip-content").innerHTML='<div class="empty-state">Hozircha faol safar yo‘q. Avval safar buyurtma qiling.</div>';return;}
 rideToken=saved.token;
 try{
  const data=await api("/rides/"+encodeURIComponent(saved.id),{token:rideToken});activeRide=data.ride;
  renderTrip(data.ride);
 }catch(err){lastTripRenderKey="";$("trip-content").innerHTML='<div class="empty-state">'+esc(err.message)+'</div>';}
}
function renderTrip(ride){
 const renderKey=JSON.stringify(ride);
 // Polling must not destroy/recreate the passenger map when ride data is unchanged.
 if(renderKey===lastTripRenderKey){if(!["completed","cancelled"].includes(ride.status))refreshTaxiChat();return;}
 lastTripRenderKey=renderKey;
 const offers=ride.offers||[];
 if(passengerGpsTimer){clearInterval(passengerGpsTimer);passengerGpsTimer=null;}
 if(passengerGpsMap){passengerGpsMap.remove();passengerGpsMap=null;passengerGpsMarker=null;}
 const savedRide=loadSavedRide();
 const pinCard=ride.status!=="searching"&&savedRide?.pin?'<div class="taxi-pin-card"><span>Haydovchiga aytiladigan xavfsizlik PIN-kodi</span><b>'+esc(savedRide.pin)+'</b><small>Kodni faqat mashinaga o‘tirayotganingizda haydovchiga ayting.</small></div>':"";
 const chatCard=!["completed","cancelled"].includes(ride.status)?'<section class="taxi-private-chat"><h3>🔒 Maxfiy chat</h3><button type="button" id="taxi-call-open" class="location-btn">📞 Ilova ichida maxfiy qo‘ng‘iroq</button><div id="taxi-chat-messages" class="taxi-chat-messages">Xabarlar yuklanmoqda...</div><form id="taxi-chat-form" class="taxi-chat-form"><input name="message" maxlength="1000" placeholder="Haydovchiga xabar yozing..." required><button type="submit">Yuborish</button></form></section>':"";
 const ratingCard=ride.status==="completed"&&!ride.rating?'<section class="taxi-rating"><b>Safarni baholang</b><div class="taxi-rating-stars">'+[1,2,3,4,5].map(n=>'<button type="button" data-rating="'+n+'">★</button>').join("")+'</div></section>':ride.rating?'<p class="gps-status">Safar bahosi: '+ride.rating.score+'/5</p>':"";
 $("trip-content").innerHTML='<div class="trip-summary"><div class="ride-card-head"><b>Buyurtma #'+esc(ride.id.slice(0,8))+'</b><span class="status-pill">'+esc(statusText(ride.status))+'</span></div><div class="trip-route"><div><span>●</span>'+esc(ride.pickup)+'</div><div><span>◆</span>'+esc(ride.destination)+'</div></div><div class="ride-card-foot"><small>'+esc(ride.city)+' · '+esc(ride.carClass)+'</small><b class="ride-fare">'+money(ride.agreedFare||ride.offeredFare)+'</b></div>'+(ride.driver?'<div class="ride-card"><b>Haydovchi: '+esc(ride.driver.name)+'</b><p>'+esc(ride.driver.car)+' · '+esc(ride.driver.plate)+'<br>Reyting: '+Number(ride.driver.rating||5).toFixed(1)+'/5</p></div>':'')+(ride.status==="searching"?'<div><div class="list-heading"><h3>Haydovchi takliflari ('+offers.length+')</h3></div>'+(offers.length?offers.map(o=>'<div class="offer-card"><div><b>'+esc(o.driver?.name||"Haydovchi")+' · '+money(o.amount)+'</b><small>'+esc(o.driver?.car||"")+' · '+esc(o.driver?.plate||"")+'</small></div><button type="button" data-accept="'+esc(o.id)+'">Tanlash</button></div>').join(""):'<div class="empty-state">Haydovchilar narx taklifini yuborishi kutilmoqda.</div>')+'</div>':'')+(ride.status==="searching"||ride.status==="accepted"?'<button type="button" id="cancel-ride" class="location-btn">Buyurtmani bekor qilish</button>':'')+(["accepted","arrived","in_progress"].includes(ride.status)?'<div class="map-heading"><div><b>Haydovchining jonli joylashuvi</b><small>Xarita taxminan har 5 soniyada yangilanadi</small></div><span>LIVE GPS</span></div><div id="passenger-live-map" class="live-map" role="application" aria-label="Haydovchining jonli GPS xaritasi"></div><div id="gps-passenger-status" class="gps-status">Haydovchi GPS yuborishi kutilmoqda.</div>':'')+pinCard+chatCard+ratingCard+'<a class="location-btn" href="'+mapUrl(ride)+'" target="_blank" rel="noopener">Manzillarni xaritada ochish ↗</a></div>';
 if(!["completed","cancelled"].includes(ride.status))refreshTaxiChat();
 const savedForCall=loadSavedRide();
 if(savedForCall&&window.ULUGBEKPrivateCalls)window.ULUGBEKPrivateCalls.configure({service:"taxi",contextId:ride.id,token:savedForCall.token,label:"Taksi · Yo‘lovchi"});
 const callButton=document.getElementById("taxi-call-open");if(callButton)callButton.onclick=()=>window.ULUGBEKPrivateCalls?.open();
 if(["accepted","arrived","in_progress"].includes(ride.status)){
  const saved=loadSavedRide();
  if(saved){updatePassengerGps(ride.id,saved.token);passengerGpsTimer=setInterval(()=>updatePassengerGps(ride.id,saved.token),5000);}
 }
}
function mapUrl(ride){
 const q=encodeURIComponent(ride.pickup+" to "+ride.destination+" "+ride.city);
 if(ride.pickupLocation){const p=ride.pickupLocation;return "https://www.openstreetmap.org/?mlat="+encodeURIComponent(p.lat)+"&mlon="+encodeURIComponent(p.lng)+"#map=16/"+encodeURIComponent(p.lat)+"/"+encodeURIComponent(p.lng);}
 return "https://www.openstreetmap.org/search?query="+q;
}
$("trip-content").addEventListener("click",async e=>{
 const accept=e.target.closest("[data-accept]");
 if(accept){try{const saved=loadSavedRide();const data=await api("/rides/"+encodeURIComponent(saved.id)+"/offers/"+encodeURIComponent(accept.dataset.accept)+"/accept",{method:"POST",token:rideToken,body:{}});activeRide=data.ride;toast("Haydovchi tanlandi.");renderTrip(data.ride);}catch(err){toast(err.message);}return;}
 const rating=e.target.closest("[data-rating]");if(rating){const saved=loadSavedRide();try{await api("/rides/"+encodeURIComponent(saved.id)+"/rating",{method:"POST",token:saved.token,body:{score:Number(rating.dataset.rating)}});toast("Safar baholandi. Rahmat!");await refreshTrip();}catch(err){toast(err.message);}return;}
 if(e.target.id==="cancel-ride"){if(!confirm("Buyurtmani bekor qilasizmi?"))return;try{const saved=loadSavedRide();await api("/rides/"+encodeURIComponent(saved.id)+"/cancel",{method:"POST",token:rideToken,body:{}});toast("Buyurtma bekor qilindi.");await refreshTrip();}catch(err){toast(err.message);}}
});
$("trip-content").addEventListener("submit",async e=>{if(e.target.id!=="taxi-chat-form")return;e.preventDefault();const saved=loadSavedRide(),input=e.target.elements.message,button=e.target.querySelector("button"),message=input.value.trim();if(!message)return;button.disabled=true;try{await api("/rides/"+encodeURIComponent(saved.id)+"/messages",{method:"POST",token:saved.token,body:{message}});input.value="";await refreshTaxiChat(saved);}catch(err){toast(err.message);}finally{button.disabled=false;}});
async function refreshTaxiChat(saved=loadSavedRide()){const host=$("taxi-chat-messages");if(!host||!saved)return;try{const d=await api("/rides/"+encodeURIComponent(saved.id)+"/messages",{token:saved.token});host.innerHTML=d.messages.length?d.messages.map(m=>'<div class="taxi-chat-message '+(m.role==="passenger"?"mine":"theirs")+'"><span>'+esc(m.role==="passenger"?"Siz":"Haydovchi")+'</span><p>'+esc(m.message)+'</p><small>'+new Date(m.createdAt).toLocaleTimeString("uz-UZ")+'</small></div>').join(""):'<p class="empty-state">Hali xabar yo‘q.</p>';host.scrollTop=host.scrollHeight;}catch(err){host.innerHTML='<p class="empty-state">'+esc(err.message)+'</p>';}}
async function init(){
 try{const status=await api("/status",{token:""});const count=await api("/drivers?city="+encodeURIComponent(""),{token:""});$("driver-count").textContent=count.drivers.length;if(status.persistence!=="postgresql")toast("Eslatma: serverda PostgreSQL ulanmagan, ma’lumotlar deploydan keyin yo‘qolishi mumkin.");}
 catch(_){$("driver-count").textContent="—";}
 if(loadSavedRide())refreshTrip();
 if(driverToken)loadDriver();
 if(pollHandle)clearInterval(pollHandle);
 pollHandle=setInterval(()=>{if(!$("trip-panel").hidden)refreshTrip();if(!$("driver-panel").hidden&&driverToken)refreshDriverRides();},10000);
}

const openTaxiMapButton=$("taxi-open-map"),closeTaxiMapButton=$("taxi-close-map"),taxiMapOverlay=document.querySelector(".map-search-overlay"),taxiMapNode=$("taxi-map");
function openTaxiMap(){
 if(!taxiMapNode)return;
 taxiMapNode.hidden=false;if(taxiMapOverlay)taxiMapOverlay.hidden=true;document.body.classList.add("taxi-map-open");
 requestAnimationFrame(()=>{initializeTaxiMap();if(taxiMap)taxiMap.invalidateSize(true);});
}
function closeTaxiMap(){
 if(taxiMapNode)taxiMapNode.hidden=true;
 if(taxiMapOverlay)taxiMapOverlay.hidden=true;
 document.body.classList.remove("taxi-map-open");
}


openTaxiMap();
const mapSearch=$("map-search-text");
if(mapSearch){
 mapSearch.addEventListener("change",async()=>{
  const q=mapSearch.value.trim();if(!q)return;
  const destination=document.querySelector('#ride-form [name="destination"]');
  if(destination)destination.value=q;
  try{const response=await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q="+encodeURIComponent(q),{headers:{"Accept":"application/json"}});const found=await response.json();if(found?.[0]&&taxiMap){const lat=Number(found[0].lat),lng=Number(found[0].lon);taxiMap.setView([lat,lng],16);if(window.L){if(window.taxiDestinationMarker)window.taxiDestinationMarker.setLatLng([lat,lng]);else window.taxiDestinationMarker=L.marker([lat,lng]).addTo(taxiMap);window.taxiDestinationMarker.bindPopup("Borish manzili").openPopup();}}}
  catch(_){toast("Manzil qidirilmadi. Manzilni buyurtma oynasida kiriting.")}
 });
}
const quickLocation=$("map-my-location");if(quickLocation)quickLocation.addEventListener("click",()=>$("use-location").click());
const mapMic=$("map-search-mic");
if(mapMic&&("webkitSpeechRecognition" in window||"SpeechRecognition" in window)){mapMic.addEventListener("click",()=>{const Speech=window.SpeechRecognition||window.webkitSpeechRecognition,recognition=new Speech();recognition.lang="uz-UZ";recognition.onresult=e=>{mapSearch.value=e.results[0][0].transcript;mapSearch.dispatchEvent(new Event("change"))};recognition.onerror=()=>toast("Ovozli qidiruv ishlamadi.");recognition.start()})}else if(mapMic){mapMic.addEventListener("click",()=>toast("Ovozli qidiruv bu brauzerda mavjud emas."))}
init();
const taxiMapGpsButton=$("taxi-map-my-location");
if(taxiMapGpsButton)taxiMapGpsButton.addEventListener("click",()=>{const existing=$("use-location");if(existing)existing.click();});

})();