(()=>{"use strict";
const button=document.getElementById("mini-menu-toggle");
const menu=document.getElementById("mini-menu");
const input=document.getElementById("message");
const form=document.getElementById("chat-form");
if(!button||!menu)return;
const close=()=>{menu.hidden=true;button.setAttribute("aria-expanded","false")};
const open=()=>{menu.hidden=false;button.setAttribute("aria-expanded","true")};
button.setAttribute("aria-expanded","false");
button.addEventListener("click",e=>{e.stopPropagation();menu.hidden?open():close()});
const heading=menu.querySelector(".mini-menu-heading");
menu.replaceChildren();
if(heading)menu.append(heading);
const services=[
 {key:"store",icon:"🛍️",label:"Onlayn magazin",detail:"Mahsulotlar va buyurtmalar"},
 {key:"courses",icon:"🎓",label:"O‘quv kurslari",detail:"Kurslar va ta’lim platformasi"},
 {key:"taxi",icon:"🚕",label:"Taksi xizmati",detail:"Yo‘lovchi va haydovchi xizmati"},
 {key:"ads",icon:"📣",label:"Reklama xizmati",detail:"E’lon va reklama kampaniyalari"},
 {key:"social",icon:"👥",label:"Ijtimoiy tarmoq",detail:"Postlar, guruhlar va xabarlar"},
 {key:"business-automation",icon:"⚙️",label:"Biznesni avtomatlashtirish",detail:"Biznes jarayonlarini avtomatlashtirish"}
];
for(const item of services){
 const b=document.createElement("button");
 b.type="button";b.className="service-menu-item";b.dataset.service=item.key;
 const icon=document.createElement("span");icon.className="service-menu-icon";icon.textContent=item.icon;
 const copy=document.createElement("span");copy.className="service-menu-copy";
 const name=document.createElement("b");name.textContent=item.label;
 const detail=document.createElement("small");detail.textContent=item.detail;
 copy.append(name,detail);b.append(icon,copy);menu.append(b);
}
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
 close();
 if(!serviceAction(item.dataset.service)&&input&&form){
  input.value="ULUGBEK AI "+item.dataset.service+" xizmatining mavjud imkoniyatlarini tekshir va ishga tushirish bo‘yicha yordam ber.";
  input.dispatchEvent(new Event("input",{bubbles:true}));form.requestSubmit();
 }
});
document.addEventListener("click",e=>{if(!menu.contains(e.target)&&!button.contains(e.target))close()});
document.addEventListener("keydown",e=>{if(e.key==="Escape")close()});
})();