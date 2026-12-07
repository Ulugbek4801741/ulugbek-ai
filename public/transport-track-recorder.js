"use strict";
(() => {
  const KEY = "ulugbek-transport-tracks-v1";
  const read = () => { try { const v=JSON.parse(localStorage.getItem(KEY)||"[]"); return Array.isArray(v)?v:[]; } catch (_) { return []; } };
  const write = rows => { try { localStorage.setItem(KEY,JSON.stringify(rows.slice(-20))); return true; } catch (_) { return false; } };
  let active = null;
  function start(service, referenceId) {
    const rows=read();
    active={id:(crypto.randomUUID?crypto.randomUUID():String(Date.now())),service:String(service||"transport"),referenceId:String(referenceId||""),startedAt:new Date().toISOString(),endedAt:null,points:[]};
    rows.push(active); write(rows);
    return {ok:true,id:active.id};
  }
  function record(position) {
    if(!active||!position||!Number.isFinite(position.lat)||!Number.isFinite(position.lng))return false;
    const point={lat:Number(position.lat),lng:Number(position.lng),at:new Date().toISOString(),speed:Number.isFinite(position.speed)?Number(position.speed):null,accuracy:Number.isFinite(position.accuracy)?Number(position.accuracy):null,heading:Number.isFinite(position.heading)?Number(position.heading):null};
    const last=active.points[active.points.length-1];
    if(last&&Date.now()-Date.parse(last.at)<1500)return false;
    active.points.push(point);
    if(active.points.length>5000)active.points=active.points.slice(-5000);
    const rows=read(),index=rows.findIndex(x=>x.id===active.id);if(index>=0)rows[index]=active;else rows.push(active);
    return write(rows);
  }
  function stop() {
    if(!active)return {ok:true,points:0};
    active.endedAt=new Date().toISOString();
    const rows=read(),index=rows.findIndex(x=>x.id===active.id);if(index>=0)rows[index]=active;else rows.push(active);
    const result={ok:write(rows),points:active.points.length,id:active.id};active=null;return result;
  }
  function csv(track) {
    const q=v=>'"'+String(v??"").replace(/"/g,'""')+'"';
    return ["latitude,longitude,timestamp,speed_kmh,accuracy_m,heading_deg",...track.points.map(p=>[p.lat,p.lng,p.at,p.speed==null?"":(p.speed*3.6).toFixed(1),p.accuracy??"",p.heading??""].map(q).join(","))].join("\n");
  }
  function gpx(track) {
    const esc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/"/g,"&quot;");
    return '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="ULUGBEK AI" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>'+esc(track.service+" "+track.startedAt)+'</name><trkseg>'+track.points.map(p=>'<trkpt lat="'+p.lat+'" lon="'+p.lng+'"><time>'+esc(p.at)+'</time></trkpt>').join("")+'</trkseg></trk></gpx>';
  }
  function kml(track) {
    const esc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;");
    return '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>'+esc(track.service)+'</name><Placemark><name>'+esc(track.startedAt)+'</name><LineString><coordinates>'+track.points.map(p=>p.lng+","+p.lat+",0").join(" ")+'</coordinates></LineString></Placemark></Document></kml>';
  }
  function download(format) {
    const track=active||read().slice(-1)[0];if(!track||!track.points.length)return {ok:false,error:"Hali GPS trek nuqtalari yozilmagan."};
    const ext=format==="gpx"?"gpx":format==="kml"?"kml":"csv",mime=format==="gpx"||format==="kml"?"application/xml":"text/csv";
    const body=format==="gpx"?gpx(track):format==="kml"?kml(track):csv(track);
    const url=URL.createObjectURL(new Blob([body],{type:mime+";charset=utf-8"})),a=document.createElement("a");
    a.href=url;a.download="ulugbek-"+track.service+"-"+track.startedAt.slice(0,10)+"."+ext;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
    return {ok:true,points:track.points.length};
  }
  function mount(containerId) {
    const host=document.getElementById(containerId);if(!host||host.querySelector("[data-track-export]"))return;
    const box=document.createElement("div");box.dataset.trackExport="1";box.style.cssText="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0;padding:9px;border:1px solid #94a3b855;border-radius:12px;background:#ffffff12";
    const label=document.createElement("span");label.textContent="Trek eksporti:";label.style.cssText="font-size:12px;font-weight:700";
    const select=document.createElement("select");select.innerHTML='<option value="gpx">GPX</option><option value="kml">KML</option><option value="csv">CSV</option>';select.setAttribute("aria-label","Trek eksport formati");select.style.cssText="min-height:36px;border-radius:8px;padding:4px";
    const btn=document.createElement("button");btn.type="button";btn.textContent="Trekni yuklab olish";btn.style.cssText="min-height:36px;border-radius:8px;padding:5px 10px;font-weight:700";
    btn.addEventListener("click",()=>{const r=download(select.value);if(!r.ok){btn.textContent=r.error;setTimeout(()=>btn.textContent="Trekni yuklab olish",2500)}else{btn.textContent=r.points+" nuqta eksport qilindi";setTimeout(()=>btn.textContent="Trekni yuklab olish",2500)}});
    box.append(label,select,btn);host.appendChild(box);
  }
  window.ULUGBEKTrackRecorder={start,record,stop,download,mount};
})();
