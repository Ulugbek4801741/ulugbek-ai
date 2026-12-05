(()=>{"use strict";
const button=document.getElementById("mini-menu-toggle");
const menu=document.getElementById("mini-menu");
const input=document.getElementById("message");
const form=document.getElementById("chat-form");
if(!button||!menu)return;
const close=()=>{menu.hidden=true;button.setAttribute("aria-expanded","false")};
const open=()=>{menu.hidden=false;button.setAttribute("aria-expanded","true");const search=menu.querySelector("[data-menu-search]");if(search)search.focus({preventScroll:true})};
button.setAttribute("aria-expanded","false");
button.addEventListener("click",e=>{e.stopPropagation();menu.hidden?open():close()});
const heading=menu.querySelector(".mini-menu-heading");
const original=[...menu.children].filter(node=>node!==heading);
const serviceMap=[
 {key:"store",label:"🛍️ Onlayn magazin",detail:"Mahsulotlar, sotuvchilar va buyurtmalar",group:"Biznes xizmatlari"},
 {key:"logistics",label:"🚚 Logistika",detail:"Jo‘natma va yetkazib berish",group:"Biznes xizmatlari"},
 {key:"ads",label:"📣 Reklama joylashtirish",detail:"E’lon va reklama kampaniyalari",group:"Biznes xizmatlari"},
 {key:"taxi",label:"🚕 Taksi xizmati",detail:"Haydovchi va yo‘nalish takliflari",group:"Biznes xizmatlari"},
 {key:"courses",label:"🎓 O‘quv kurslari",detail:"Kurslar, darslar, testlar va o‘qish jarayoni",group:"Ta’lim va media"},
 {key:"social",label:"👥 Ijtimoiy tarmoq",detail:"Postlar, guruhlar va xabarlar",group:"Ta’lim va media"},
 {key:"business-create",label:"🚀 Yangi biznes yaratish",detail:"G‘oyadan biznes rejasigacha",group:"Biznes xizmatlari"},
 {key:"business-automation",label:"⚙️ Biznesni avtomatlashtirish",detail:"Takroriy ish jarayonlarini rejalash",group:"Biznes xizmatlari"},
 {key:"wallet",label:"👛 Onlayn hamyon",detail:"Litsenziyalangan hamkorlar orqali kripto va aksiyalar",group:"Biznes xizmatlari"}
];
const makeService=item=>{const b=document.createElement("button");b.type="button";b.dataset.service=item.key;b.dataset.menuItem="true";b.innerHTML="<span class=\"service-menu-icon\">"+item.label.split(" ")[0]+"</span><span class=\"service-menu-copy\"><b>"+item.label.slice(item.label.indexOf(" ")+1)+"</b><small>"+item.detail+"</small></span>";return b};
for(const item of serviceMap){
 const matchText={store:"onlayn do‘kon",logistics:"logistika",ads:"reklama",taxi:"taksi",courses:"o‘quv kurslari",social:"ijtimoiy tarmoq"}[item.key];
 let existing=matchText?original.find(node=>(node.textContent||"").toLocaleLowerCase("uz").includes(matchText)):null;
 if(existing&&existing.tagName==="BUTTON"){existing.dataset.service=item.key;existing.dataset.menuItem="true";existing.classList.add("service-menu-item");}
 else if(!existing)original.push(makeService(item));
}
const classify=node=>{
 const t=(node.textContent||"").toLocaleLowerCase("uz");
 if(["store","logistics","ads","taxi","business-create","business-automation","wallet"].includes(node.dataset.service))return "Biznes xizmatlari";
 if(node.dataset.service==="courses"||node.dataset.service==="social"||t.includes("video studio")||t.includes("virtual kompyuter")||t.includes("yuklab olish"))return "Ta’lim va media";
 if(t.includes("cyber shield"))return "Xavfsizlik";
 return "AI yordamchi va vositalar";
};
const groups=["Biznes xizmatlari","Ta’lim va media","AI yordamchi va vositalar","Xavfsizlik"];
menu.replaceChildren();
if(heading)menu.append(heading);
const searchWrap=document.createElement("label");searchWrap.className="mini-menu-search";
searchWrap.innerHTML="<span aria-hidden=\"true\">⌕</span><input type=\"search\" data-menu-search placeholder=\"Xizmat yoki funksiya qidirish...\" aria-label=\"Menyu ichidan qidirish\">";
menu.append(searchWrap);
const buckets=new Map();
for(const group of groups){const section=document.createElement("section");section.className="mini-menu-group";section.dataset.menuGroup=group;const title=document.createElement("h3");title.textContent=group;section.append(title);buckets.set(group,section);menu.append(section)}
for(const node of original){const group=classify(node);node.dataset.menuItem="true";buckets.get(group).append(node)}
const search=menu.querySelector("[data-menu-search]");
search.addEventListener("input",()=>{const q=search.value.trim().toLocaleLowerCase("uz");for(const section of buckets.values()){let visible=0;for(const item of section.querySelectorAll("[data-menu-item]")){const match=!q||(item.textContent||"").toLocaleLowerCase("uz").includes(q);item.hidden=!match;if(match)visible++}section.hidden=visible===0}});
const serviceAction=key=>{
 if(key==="taxi"){window.location.href="./taxi.html";return true}
 if(key==="courses"){window.location.href="./courses.html";return true}
 if(key==="social"){window.location.href="./social.html";return true}
 if(key==="wallet"){window.location.href="./wallet.html";return true}
 const hub=document.getElementById("business-menu");
 const target=hub&&hub.querySelector('[data-open="'+key+'"]');
 if(target){target.click();return true}
 return false;
};
menu.addEventListener("click",e=>{
 const item=e.target.closest("button");if(!item)return;
 close();
 if(item.dataset.service){if(!serviceAction(item.dataset.service)){if(input&&form){input.value="ULUGBEK AI "+item.dataset.service+" xizmatining server/API ulanish holatini tekshir va mavjud imkoniyatlarini tushuntir.";input.dispatchEvent(new Event("input",{bubbles:true}));form.requestSubmit()}}return}
 const label=(item.textContent||"").trim();
 if(label.includes("Video Studio")){window.location.href="./video-studio.html";return}
 if(label.includes("Virtual kompyuter")){window.location.href="./virtual-computer.html";return}
 if(label.includes("Ilovalarni yuklab olish")){window.location.href="./downloads.html";return}
 if(label.includes("Integratsiyalar")){const plugins=document.getElementById("side-plugins");if(plugins)plugins.click();return}
 if(label.includes("No-code")||label.includes("Sayt / ilova")){const builder=document.getElementById("side-builder");if(builder)builder.click();return}
 const prompt=item.getAttribute("data-mini-prompt");
 if(prompt&&input&&form){input.value=prompt;input.dispatchEvent(new Event("input",{bubbles:true}));form.requestSubmit()}
});
document.addEventListener("click",e=>{if(!menu.contains(e.target)&&!button.contains(e.target))close()});
document.addEventListener("keydown",e=>{if(e.key==="Escape")close()});
})();