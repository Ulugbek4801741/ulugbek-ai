(()=>{"use strict";
const button=document.getElementById("mini-menu-toggle");
const menu=document.getElementById("mini-menu");
if(!button||!menu)return;
const close=()=>{menu.hidden=true;button.setAttribute("aria-expanded","false")};
const open=()=>{menu.hidden=false;button.setAttribute("aria-expanded","true")};
button.setAttribute("aria-expanded","false");
button.addEventListener("click",e=>{e.stopPropagation();menu.hidden?open():close()});
const heading=menu.querySelector(".mini-menu-heading");
const items=[
 {key:"store",icon:"🛍️",label:"Onlayn magazin",detail:"Mahsulotlar, sotuvchilar va buyurtmalar"},
 {key:"taxi",icon:"🚕",label:"Taksi xizmati",detail:"Yo‘lovchi, haydovchi va xarita"},
 {key:"courses",icon:"🎓",label:"O‘quv kurslari",detail:"Kurslar, darslar va ta’lim"},
 {key:"social",icon:"👥",label:"Ijtimoiy tarmoq",detail:"Postlar, guruhlar va xabarlar"},
 {key:"ads",icon:"📣",label:"Reklama joylashtirish",detail:"E’lon va reklama kampaniyalari"},
 {key:"business-create",icon:"🚀",label:"Yangi biznes yaratish",detail:"G‘oyadan biznes loyihasigacha"},
 {key:"business-automation",icon:"⚙️",label:"Biznesni avtomatlashtirish",detail:"Takroriy ishlarni avtomatlashtirish"}
];
menu.replaceChildren();
if(heading)menu.append(heading);
const list=document.createElement("div");
list.className="mini-menu-group";
list.setAttribute("aria-label","Asosiy xizmatlar");
for(const item of items){
 const b=document.createElement("button");
 b.type="button";
 b.dataset.service=item.key;
 b.className="service-menu-item";
 const icon=document.createElement("span");
 icon.className="service-menu-icon";
 icon.textContent=item.icon;
 const copy=document.createElement("span");
 copy.className="service-menu-copy";
 const name=document.createElement("b");
 name.textContent=item.label;
 const detail=document.createElement("small");
 detail.textContent=item.detail;
 copy.append(name,detail);
 b.append(icon,copy);
 list.append(b);
}
menu.append(list);
const serviceAction=key=>{
 if(key==="taxi"){window.location.href="./taxi.html";return true}
 if(key==="courses"){window.location.href="./courses.html";return true}
 if(key==="social"){window.location.href="./social.html";return true}
 const hub=document.getElementById("business-menu");
 const target=hub&&hub.querySelector('[data-open="'+key+'"]');
 if(target){target.click();return true}
 return false;
};
menu.addEventListener("click",e=>{
 const item=e.target.closest("button[data-service]");
 if(!item)return;
 const key=item.dataset.service;
 close();
 if(!serviceAction(key)){
  const input=document.getElementById("message");
  const form=document.getElementById("chat-form");
  if(input&&form){input.value=key==="store"?"Onlayn magazin bo‘limini och.":key==="ads"?"Reklama joylashtirish bo‘limini och.":key==="business-create"?"Yangi biznes yaratish bo‘yicha yordam ber.":"Biznesni avtomatlashtirish bo‘yicha yordam ber.";input.dispatchEvent(new Event("input",{bubbles:true}));form.requestSubmit()}
 }
});
document.addEventListener("click",e=>{if(!menu.contains(e.target)&&!button.contains(e.target))close()});
document.addEventListener("keydown",e=>{if(e.key==="Escape")close()});
})();