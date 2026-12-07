"use strict";
(()=> {
 const KEY="ulugbek-profile-avatar";
 const get=()=>localStorage.getItem(KEY)||"";
 const set=value=>{try{localStorage.setItem(KEY,value);document.dispatchEvent(new CustomEvent("ulugbek:avatar-updated",{detail:{avatar:value}}));return true}catch(_){return false}};
 async function compress(file){
  if(!file||!/^image\\/(jpeg|png|webp)$/i.test(file.type))throw Error("Avatar uchun JPG, PNG yoki WEBP rasm tanlang.");
  if(file.size>8*1024*1024)throw Error("Rasm hajmi 8 MB dan oshmasin.");
  const source=await new Promise((resolve,reject)=>{const img=new Image(),url=URL.createObjectURL(file);img.onload=()=>{URL.revokeObjectURL(url);resolve(img)};img.onerror=()=>{URL.revokeObjectURL(url);reject(Error("Rasmni ochib bo‘lmadi."))};img.src=url});
  const scale=Math.min(1,320/Math.max(source.width,source.height)),canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(source.width*scale));canvas.height=Math.max(1,Math.round(source.height*scale));
  canvas.getContext("2d").drawImage(source,0,0,canvas.width,canvas.height);
  return canvas.toDataURL("image/jpeg",.78);
 }
 document.addEventListener("change",async e=>{
  const input=e.target.closest("[data-profile-avatar]");if(!input)return;
  const file=input.files&&input.files[0];if(!file)return;
  try{const data=await compress(file);if(!set(data))throw Error("Telefon xotirasida joy yetarli emas.");const preview=document.querySelector(input.dataset.avatarPreview||"");if(preview){preview.src=data;preview.hidden=false;}input.dataset.avatarReady="1";const status=input.closest("label")?.querySelector("[data-avatar-status]");if(status)status.textContent="Avatar saqlandi."; }catch(err){const status=input.closest("label")?.querySelector("[data-avatar-status]");if(status)status.textContent=err.message;else alert(err.message);input.value=""}
 });
 function icon(label="Siz"){
  const data=get(),html='<span class="ulugbek-avatar-map-pin">'+(data?'<img alt="" src="'+data+'">':'<b>U</b>')+'</span>';
  return window.L?L.divIcon({className:"ulugbek-avatar-map-icon",html,iconSize:[48,56],iconAnchor:[24,52],popupAnchor:[0,-48]}):undefined;
 }
 function place(map,marker,lat,lng,label="Sizning joylashuvingiz"){
  if(!window.L||!map)return marker;
  const point=[Number(lat),Number(lng)];
  if(marker){marker.setLatLng(point);if(marker.setIcon)marker.setIcon(icon(label));}
  else marker=L.marker(point,{icon:icon(label),keyboard:true,alt:label}).addTo(map);
  if(label)marker.bindPopup(label);
  return marker;
 }
 const style=document.createElement("style");style.textContent='.ulugbek-avatar-map-icon{background:transparent!important;border:0!important}.ulugbek-avatar-map-pin{display:flex;width:44px;height:44px;align-items:center;justify-content:center;border:3px solid #fff;border-radius:50% 50% 50% 8px;transform:rotate(-45deg);overflow:hidden;background:#146bd1;box-shadow:0 3px 14px #0008}.ulugbek-avatar-map-pin img,.ulugbek-avatar-map-pin b{width:100%;height:100%;object-fit:cover;border-radius:50%;transform:rotate(45deg)}.ulugbek-avatar-map-pin b{display:grid;place-items:center;color:#fff;font:900 19px system-ui}';
 document.head.append(style);
 window.ULUGBEKAvatar={get,set,icon,place};
 const syncPreviews=()=>document.querySelectorAll("[data-profile-avatar-preview]").forEach(img=>{img.src=get();img.hidden=!get()});
 syncPreviews();
 if(window.MutationObserver)new MutationObserver(syncPreviews).observe(document.body,{childList:true,subtree:true});
 document.addEventListener("ulugbek:avatar-updated",syncPreviews);
})();