"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const apiBase = (path) => {
    const base = typeof window.ULUGBEK_API_BASE_URL === "string" ? window.ULUGBEK_API_BASE_URL.replace(/\/+$/, "") : "";
    return base + "/api/marketplace/" + path.replace(/^\/+/, "");
  };
  const regions = ["Barcha hududlar","Toshkent shahri","Toshkent viloyati","Andijon viloyati","Buxoro viloyati","Farg‘ona viloyati","Jizzax viloyati","Xorazm viloyati","Namangan viloyati","Navoiy viloyati","Qashqadaryo viloyati","Samarqand viloyati","Sirdaryo viloyati","Surxondaryo viloyati","Qoraqalpog‘iston Respublikasi"];
  const categories = ["Barchasi","Elektronika","Kiyim-kechak","Uy-ro‘zg‘or","Oziq-ovqat","Bolalar","Avtomobil","Qurilish","Dehqonchilik","Usta va xizmatlar","Ulgurji"];
  const state = {region:localStorage.getItem("market-region")||"Buxoro viloyati",district:localStorage.getItem("market-district")||"",category:"Barchasi",query:"",freeDelivery:false,items:[],cart:JSON.parse(localStorage.getItem("market-cart")||"[]"),favorites:JSON.parse(localStorage.getItem("market-favorites")||"[]"),view:"home",profileRole:localStorage.getItem("market-profile-role")==="seller"?"seller":"buyer",theme:localStorage.getItem("market-theme")||"royal",mode:localStorage.getItem("market-mode")==="dark"?"dark":"light",imageData:"",images:[]};
  const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const money = value => Number(value||0).toLocaleString("uz-UZ")+" so‘m";
  const sellerTokenFor = phone => {
    const key = sellerTokenKey(phone);
    let token = localStorage.getItem(key);
    if (!token) { const bytes = new Uint8Array(32); crypto.getRandomValues(bytes); token = Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join(""); localStorage.setItem(key,token); }
    return token;
  };
  const authHeaders = token => ({ Authorization: "Bearer " + token });
  const visitorId = (() => { let value=localStorage.getItem("market-visitor-id");if(!/^[a-f0-9]{32}$/i.test(value||"")){const bytes=new Uint8Array(16);crypto.getRandomValues(bytes);value=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");localStorage.setItem("market-visitor-id",value)}return value })();
  const sellerTokenKey = phone => "market-seller-token:" + String(phone||"").replace(/[^0-9+]/g,"");
  const sellerTokenExisting = phone => localStorage.getItem(sellerTokenKey(phone)) || "";
  const buyerTokenKey = id => "market-buyer-token:" + id;
  const buyerOrders = () => { try { return JSON.parse(localStorage.getItem("market-buyer-orders")||"[]"); } catch (_) { return []; } };
  const buyerProfile = () => { try { return JSON.parse(localStorage.getItem("market-buyer-profile")||"{}"); } catch (_) { return {}; } };
  const saveBuyerProfile = value => { const current=buyerProfile();const next={name:String(value.buyerName||current.name||"").trim(),phone:String(value.buyerPhone||current.phone||"").trim()};if(next.name||next.phone)localStorage.setItem("market-buyer-profile",JSON.stringify(next)); };
  const emailStatusText = status => status==="sent" ? "Email yuborildi" : status==="not_configured" ? "Email xizmati sozlanmagan" : status==="failed" ? "Email yuborilmadi — qayta yuborish mumkin" : status==="not_sent" ? "Email yuborilmadi" : "Sotuvchi tasdig‘i kutilmoqda";

  const toast = message => {let n=$("market-toast");if(!n){n=document.createElement("div");n.id="market-toast";n.className="business-toast";document.body.append(n)}n.textContent=message;n.classList.add("show");clearTimeout(n._timer);n._timer=setTimeout(()=>n.classList.remove("show"),2600)};
  const modal=document.createElement("div");modal.className="marketplace-backdrop";modal.id="regional-marketplace";modal.hidden=true;
  modal.innerHTML='<section class="marketplace-shell" role="dialog" aria-modal="true" aria-label="Hududiy onlayn do‘kon"><header class="marketplace-head"><strong class="marketplace-brand">🛍️ Hududiy bozor</strong><select class="marketplace-region" id="market-region" aria-label="Hudud tanlash"></select><input class="marketplace-district" id="market-district" aria-label="Tuman tanlash" placeholder="Tuman" maxlength="80"><button class="marketplace-theme-open" id="market-theme-open" type="button" aria-label="Rang mavzusini tanlash" title="Butun magazin ranglari">🎨</button><button class="marketplace-mode-toggle" id="market-mode-toggle" type="button" aria-label="Yorug‘ yoki qorong‘i rejim" title="Rejimni almashtirish">☾</button><button class="marketplace-close" id="market-close" aria-label="Yopish">×</button></header><div class="marketplace-content" id="market-content"></div><nav class="marketplace-bottom" aria-label="Magazin navigatsiyasi"><button data-view="home" class="active"><b>⌂</b>Asosiy</button><button data-view="categories"><b>▦</b>Bo‘limlar</button><button data-view="sell"><b>＋</b>Sotish</button><button data-view="cart"><b>🛒</b>Savat <span id="market-cart-count"></span></button><button data-view="profile"><b>♙</b>Sahifam</button></nav></section></div>';
  document.body.append(modal);
  const content=$("market-content");
  const dialog=document.createElement("div");dialog.className="marketplace-dialog";dialog.hidden=true;dialog.innerHTML='<section class="marketplace-dialog-card" id="market-dialog-content"></section>';document.body.append(dialog);
  const dialogContent=$("market-dialog-content");
  function showDialog(html){dialogContent.innerHTML=html;dialog.hidden=false}
  function closeDialog(){dialog.hidden=true}
  async function request(path,options={}) {
    const response=await fetch(apiBase(path),{...options,headers:{"Content-Type":"application/json",...(options.headers||{})}});
    let data={};try{data=await response.json()}catch(_){}
    if(!response.ok||data.ok===false)throw new Error(data.error||("Server xatosi: "+response.status));
    return data;
  }
  function regionOptions(selected){return regions.map(r=>'<option '+(r===selected?"selected":"")+' value="'+esc(r)+'">'+esc(r)+'</option>').join("")}
  function persist(){localStorage.setItem("market-cart",JSON.stringify(state.cart));localStorage.setItem("market-favorites",JSON.stringify(state.favorites));localStorage.setItem("market-region",state.region);localStorage.setItem("market-district",state.district)}
  const themes=["royal","ocean","emerald","gold","rose","sunset","ruby","cyber","minimal","carbon"];
  const themeLabels={royal:"Royal",ocean:"Okean",emerald:"Zumrad",gold:"Oltin",rose:"Atirgul",sunset:"Quyosh botishi",ruby:"Yaqut",cyber:"Cyber",minimal:"Minimal",carbon:"Carbon"};
  function applyTheme(){
    const activeTheme=themes.includes(state.theme)?state.theme:"royal";
    state.theme=activeTheme;
    const mode=state.mode==="dark"?"dark":"light";
    const shell=modal.querySelector(".marketplace-shell");
    [shell,dialog].forEach(root=>{if(root){root.dataset.marketTheme=activeTheme;root.dataset.marketMode=mode;root.style.colorScheme=mode}});
    const toggle=$("market-mode-toggle");
    if(toggle){toggle.textContent=mode==="dark"?"☀":"☾";toggle.setAttribute("aria-label",mode==="dark"?"Yorug‘ rejimga o‘tish":"Qorong‘i rejimga o‘tish")}
    const themeButton=$("market-theme-open");
    if(themeButton)themeButton.setAttribute("aria-label","Tanlangan rang mavzusi: "+themeLabels[activeTheme]);
  }
  function setTheme(theme){
    if(!themes.includes(theme))return;
    state.theme=theme;localStorage.setItem("market-theme",theme);applyTheme();render();closeDialog();
  }
  function openThemePicker(){
    showDialog('<h3>Butun magazin rang mavzusi</h3><p class="marketplace-note">Tanlangan ranglar asosiy sahifa, bo‘limlar, mahsulotlar, savat, kabinet, buyurtma va yozishmalarga qo‘llanadi.</p><div class="marketplace-theme-picker">'+themes.map(t=>'<button type="button" class="marketplace-theme-option '+(state.theme===t?"active":"")+'" data-market-theme="'+t+'"><span class="marketplace-theme-swatch" data-swatch="'+t+'"></span><span>'+themeLabels[t]+'</span>'+(state.theme===t?'<b>✓</b>':'')+'</button>').join("")+'</div>');
    dialogContent.querySelectorAll("[data-market-theme]").forEach(button=>button.onclick=()=>setTheme(button.dataset.marketTheme));
  }
  function updateBottom(){const n=$("market-cart-count");if(n)n.textContent=state.cart.length?"("+state.cart.length+")":"";modal.querySelectorAll("[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===state.view))}
  async function loadProducts(){const params=new URLSearchParams();params.set("visitorId",visitorId);if(state.region!=="Barcha hududlar")params.set("region",state.region);if(state.district)params.set("district",state.district);if(state.category!=="Barchasi")params.set("category",state.category);if(state.query)params.set("q",state.query);if(state.freeDelivery)params.set("freeDelivery","true");const data=await request("products?"+params.toString());state.items=data.products||[]}
  function productCard(item){
    const liked=Boolean(item.likedByViewer);
    const image=(Array.isArray(item.images)&&item.images[0])||item.imageData;
    const photo=image?'<img src="'+image+'" alt="'+esc(item.name)+'" loading="lazy">':'<span class="marketplace-photo-placeholder">🛍️</span>';
    const variants=[(item.colors||[]).length?item.colors.length+" rang":"",(item.sizes||[]).length?item.sizes.length+" o‘lcham":"",item.stockQuantity!=null?"Mavjud: "+item.stockQuantity+" dona":""].filter(Boolean).join(" · ");
    return '<article class="marketplace-card" data-product-card="'+esc(item.id)+'"><div class="marketplace-photo">'+photo+'<button class="marketplace-fav '+(liked?'is-liked':'')+'" data-like="'+esc(item.id)+'" aria-label="Yoqtirish">❤️ <span data-like-count>'+Number(item.likesCount||0)+'</span></button></div><div class="marketplace-card-body"><span class="marketplace-badge">Yangi sotuvchi · tekshirilmagan</span><p class="marketplace-name">'+esc(item.name)+'</p><div class="marketplace-price">'+money(item.discountPrice||item.price)+'</div><div class="marketplace-location">📍 '+esc(item.district)+', '+esc(item.region)+'</div>'+(variants?'<div class="marketplace-location">'+esc(variants)+'</div>':'')+'<div class="marketplace-actions"><button data-detail="'+esc(item.id)+'">Ko‘rish</button><button data-cart="'+esc(item.id)+'">Savatga</button></div><button class="marketplace-comment-open" data-comments="'+esc(item.id)+'">💬 Izohlar ('+Number(item.commentsCount||0)+')</button></div></article>';
  }
  function bindCards(){
    content.querySelectorAll("[data-like]").forEach(b=>b.onclick=async()=>{b.disabled=true;try{const data=await request("products/"+encodeURIComponent(b.dataset.like)+"/like",{method:"POST",body:JSON.stringify({visitorId})});b.classList.toggle("is-liked",data.liked);b.querySelector("[data-like-count]").textContent=data.likesCount;const p=state.items.find(x=>x.id===b.dataset.like);if(p){p.likesCount=data.likesCount;p.likedByViewer=data.liked}}catch(e){toast(e.message)}finally{b.disabled=false}});
    content.querySelectorAll("[data-comments]").forEach(b=>b.onclick=()=>showProductComments(b.dataset.comments));
    content.querySelectorAll("[data-cart]").forEach(b=>b.onclick=()=>addCart(b.dataset.cart));
    content.querySelectorAll("[data-detail]").forEach(b=>b.onclick=()=>detail(b.dataset.detail));
    content.querySelectorAll("[data-product-card]").forEach(card=>{
      let timer=null, handled=false;
      const cancel=()=>{if(timer){clearTimeout(timer);timer=null}};
      card.addEventListener("pointerdown",event=>{
        if(event.target.closest("button,a,input,textarea"))return;
        handled=false;const id=card.dataset.productCard;const product=state.items.find(item=>item.id===id);if(!product)return;
        const token=sellerTokenExisting(product.sellerPhone);if(!token)return;
        timer=setTimeout(async()=>{
          timer=null;
          try{const own=await request("seller/products",{headers:authHeaders(token)});if(!own.products.some(item=>item.id===id))return;handled=true;showSellerProductActions(product,token)}catch(_){}
        },3000);
      });
      ["pointerup","pointerleave","pointercancel","contextmenu"].forEach(name=>card.addEventListener(name,event=>{cancel();if(name==="contextmenu"&&handled)event.preventDefault()}));
      card.addEventListener("click",event=>{if(handled){event.preventDefault();event.stopPropagation();handled=false}},true);
    });
  }
  async function showProductComments(id){
    try{
      const data=await request("products/"+encodeURIComponent(id)+"/comments");
      const rows=data.comments.map(item=>'<article class="marketplace-comment"><b>'+esc(item.authorName)+'</b><p>'+esc(item.text)+'</p><small>'+new Date(item.createdAt).toLocaleString("uz-UZ")+'</small></article>').join("")||'<p class="marketplace-note">Hali izoh yo‘q. Birinchi bo‘lib izoh yozing.</p>';
      const product=state.items.find(item=>item.id===id);
      showDialog('<h3>'+esc(product?.name||"Mahsulot izohlari")+'</h3><div id="market-comments-list">'+rows+'</div><form id="market-comment-form" class="marketplace-form"><label class="marketplace-wide">Ismingiz (ixtiyoriy)<input name="authorName" maxlength="60" placeholder="Mehmon"></label><label class="marketplace-wide">Izohingiz<textarea name="text" required maxlength="500" placeholder="Fikringizni yozing..."></textarea></label><button class="marketplace-primary marketplace-wide" type="submit">Izoh qoldirish</button></form>');
      $("market-comment-form").onsubmit=async e=>{e.preventDefault();const body=Object.fromEntries(new FormData(e.currentTarget));try{await request("products/"+encodeURIComponent(id)+"/comments",{method:"POST",body:JSON.stringify(body)});const p=state.items.find(item=>item.id===id);if(p)p.commentsCount=Number(p.commentsCount||0)+1;await showProductComments(id);toast("Izohingiz joylandi.")}catch(error){toast(error.message)}};
    }catch(error){toast(error.message)}
  }
  function showSellerProductActions(product,token){
    showDialog('<h3>Mahsulotni boshqarish</h3><p>'+esc(product.name)+'</p><div class="marketplace-dialog-actions"><button id="market-long-edit" class="marketplace-primary">Tahrirlash</button><button id="market-long-delete">O‘chirish</button></div>');
    $("market-long-edit").onclick=()=>editSellerProduct(product,token);
    $("market-long-delete").onclick=async()=>{if(!confirm("Mahsulot magazindan butunlay olib tashlansinmi?"))return;try{await request("products/"+encodeURIComponent(product.id),{method:"DELETE",headers:authHeaders(token)});state.items=state.items.filter(item=>item.id!==product.id);closeDialog();render();toast("Mahsulot magazindan o‘chirildi.")}catch(error){toast(error.message)}};
  }
  function photoKeepOptions(p){return (Array.isArray(p.images)?p.images:[]).map((src,i)=>'<label class="marketplace-photo-keep"><input type="checkbox" data-keep-image value="'+i+'" checked><img src="'+src+'" alt="Eski rasm '+(i+1)+'"> Saqlash</label>').join("");}
  async function collectEditedImages(p,inputId){const kept=Array.from(dialogContent.querySelectorAll("[data-keep-image]:checked")).map(el=>(p.images||[])[Number(el.value)]).filter(Boolean);const chosen=Array.from($(inputId).files||[]);if(kept.length+chosen.length>4)throw new Error("Jami ko‘pi bilan 4 ta rasm qoldirish mumkin.");const result=[...kept];for(const file of chosen){if(file.size>5*1024*1024)throw new Error("Har bir rasm 5 MB dan kichik bo‘lishi kerak.");result.push(await compressImage(file));}return result;}
  function editSellerProduct(p,token){
    const keepPhotos=photoKeepOptions(p);
    showDialog('<h3>Mahsulotni tahrirlash</h3><form id="market-long-edit-form" class="marketplace-form"><label class="marketplace-wide">Nomi<input name="name" required maxlength="100" value="'+esc(p.name)+'"></label><label>Narxi (so‘m)<input name="price" type="number" min="0" required value="'+Number(p.price)+'"></label><label>Toifa<input name="category" maxlength="60" value="'+esc(p.category)+'"></label><label>Viloyat<input name="region" maxlength="80" value="'+esc(p.region)+'"></label><label>Tuman<input name="district" maxlength="80" value="'+esc(p.district)+'"></label><label class="marketplace-wide">Tavsif<textarea name="description" maxlength="700">'+esc(p.description||'')+'</textarea></label><label>Ranglar<input name="colors" value="'+esc((p.colors||[]).join(", "))+'"></label><label>O‘lchamlar<input name="sizes" value="'+esc((p.sizes||[]).join(", "))+'"></label><label>Ombordagi soni<input name="stockQuantity" type="number" min="0" step="1" value="'+(p.stockQuantity==null?"":Number(p.stockQuantity))+'"></label><div class="marketplace-wide"><b>Eski rasmlarni saqlash uchun belgini qoldiring:</b><div class="marketplace-photo-keep-grid">'+keepPhotos+'</div></div><label class="marketplace-wide">Yangi rasm qo‘shish<input id="market-long-edit-images" type="file" accept="image/jpeg,image/png,image/webp" multiple></label><button class="marketplace-primary marketplace-wide" type="submit">Saqlash</button></form>');
    $("market-long-edit-form").onsubmit=async e=>{e.preventDefault();const form=Object.fromEntries(new FormData(e.currentTarget));form.price=Number(form.price);form.stockQuantity=form.stockQuantity===""?null:Number(form.stockQuantity);form.colors=String(form.colors||"").split(",").map(x=>x.trim()).filter(Boolean);form.sizes=String(form.sizes||"").split(",").map(x=>x.trim()).filter(Boolean);try{form.images=await collectEditedImages(p,"market-long-edit-images");await request("products/"+encodeURIComponent(p.id),{method:"PATCH",headers:authHeaders(token),body:JSON.stringify(form)});closeDialog();await refresh();toast("Mahsulot yangilandi.")}catch(error){toast(error.message)}};
  }
  function homeHtml(){return '<section class="marketplace-hero"><div class="marketplace-hero-copy"><span class="marketplace-hero-kicker">ULUGBEK MARKET</span><h2>Xarid va savdo<br>bir joyda</h2><p>Mahsulot toping, sotuvchi bilan bog‘laning va buyurtma bering.</p><button type="button" class="marketplace-hero-cta" data-action="categories">Mahsulotlarni ko‘rish <span>→</span></button></div><div class="marketplace-hero-art" aria-hidden="true"><span class="hero-glow"></span><span class="hero-box">📦</span><span class="hero-bag">🛍️</span></div><span class="marketplace-delivery-pill">🚚 Hududiy savdo</span></section><div class="marketplace-theme-row"><span>Rang mavzusi</span>'+themes.map(t=>'<button type="button" class="marketplace-theme-dot '+(state.theme===t?"active":"")+'" data-market-theme="'+t+'" aria-label="'+t+' mavzusi"></button>').join("")+'</div><div class="marketplace-categories">'+categories.map(c=>'<button data-category="'+esc(c)+'" class="'+(state.category===c?"active":"")+'">'+esc(c)+'</button>').join("")+'</div><form id="market-search-form" class="marketplace-search"><span class="marketplace-search-icon">⌕</span><input id="market-query" value="'+esc(state.query)+'" placeholder="Mahsulot yoki do‘kon qidiring..." aria-label="Mahsulot qidirish"><button type="button" id="market-voice-search" aria-label="Ovoz bilan qidirish">🎙</button><button type="submit" aria-label="Qidirish">⌕</button></form><section class="marketplace-seller-promo"><div class="seller-promo-icon">👑</div><div><b>Sotuvchi kabineti</b><p>Do‘koningizni boshqaring va mahsulotlaringizni soting</p></div><button type="button" data-view="sell">Kirish <span>→</span></button></section><div class="marketplace-quick"><button data-action="categories"><span>▦</span>Bo‘limlar</button><button data-action="request"><span>✎</span>Buyurtma so‘rash</button><button data-action="sellers"><span>★</span>Eng yaxshi sotuvchilar</button></div><div class="marketplace-trust"><span>📦 Yetkazish shartlarini sotuvchi bilan kelishing</span><span>🔒 Xaridor va sotuvchi uchun alohida yozishmalar</span></div><div class="marketplace-section-title"><h3>🔥 Mashhur mahsulotlar</h3><select id="market-sort"><option value="recent">Yangi e’lonlar</option><option value="price-asc">Arzonidan</option><option value="price-desc">Qimmatidan</option></select></div><div class="marketplace-filters"><button data-filter="all" class="'+(!state.freeDelivery?"active":"")+'">Barchasi</button><button data-filter="delivery" class="'+(state.freeDelivery?"active":"")+'">Bepul yetkazish</button></div><div class="marketplace-grid">'+(state.items.length?state.items.map(productCard).join(""):'<div class="marketplace-empty">Bu hududda hozircha e’lon yo‘q. Birinchi bo‘lib mahsulot joylashtiring.</div>')+'</div><p class="marketplace-note">Mahsulotlar ULUGBEK AI serveridan olinadi. Sotuvchilar hozircha mustaqil tekshirilmagan. Platforma to‘lovni qabul qilmaydi va yetkazib berishni kafolatlamaydi.</p>'}
  function render(){updateBottom();if(state.view==="home"){content.innerHTML=homeHtml();$("market-query").oninput=e=>{state.query=e.target.value};$("market-search-form").onsubmit=async e=>{e.preventDefault();state.query=$("market-query").value;await refresh()};$("market-sort").onchange=async e=>{const params=new URLSearchParams({sort:e.target.value});if(state.region!=="Barcha hududlar")params.set("region",state.region);const data=await request("products?"+params);state.items=data.products||[];render()};content.querySelectorAll("[data-category]").forEach(b=>b.onclick=()=>{state.category=b.dataset.category;refresh()});content.querySelectorAll("[data-filter]").forEach(b=>b.onclick=()=>{state.freeDelivery=b.dataset.filter==="delivery";refresh()});content.querySelectorAll("[data-action]").forEach(b=>b.onclick=()=>{if(b.dataset.action==="categories"){state.view="categories";render()}else if(b.dataset.action==="request")requestForm();else topSellers()});bindCards();content.querySelectorAll("[data-market-theme]").forEach(button=>button.onclick=()=>setTheme(button.dataset.marketTheme));content.querySelectorAll("[data-view]").forEach(button=>button.onclick=()=>{state.view=button.dataset.view;render()});const voice=$("market-voice-search");if(voice)voice.onclick=()=>{const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){toast("Ovozli qidiruv uchun Chrome brauzerida mikrofon ruxsatini yoqing.");return}const recognition=new SR();recognition.lang="uz-UZ";recognition.onresult=e=>{state.query=e.results[0][0].transcript;$("market-query").value=state.query;refresh()};recognition.onerror=()=>toast("Ovozli qidiruv amalga oshmadi.");recognition.start()};return}
    if(state.view==="categories"){content.innerHTML='<div class="marketplace-section-title"><h3>Mahsulot bo‘limlari</h3></div><div class="marketplace-quick">'+categories.slice(1).map(c=>'<button data-pick-category="'+esc(c)+'">'+esc(c)+'</button>').join("")+'</div>';content.querySelectorAll("[data-pick-category]").forEach(b=>b.onclick=()=>{state.category=b.dataset.pickCategory;state.view="home";refresh()});return}
    if(state.view==="sell"){sellForm();return}
    if(state.view==="cart"){cartView();return}
    if(state.view==="profile"){profileView();return}
  }
  async function refresh(){try{await loadProducts();render()}catch(e){content.innerHTML='<div class="marketplace-message">Serverga ulanib bo‘lmadi: '+esc(e.message)+'<br><button id="market-retry" class="marketplace-primary">Qayta urinish</button></div>';const b=$("market-retry");if(b)b.onclick=refresh}}
  function addCart(id){if(!state.cart.includes(id))state.cart.push(id);persist();updateBottom();toast("Mahsulot savatga qo‘shildi.")}
  function detail(id){
    const p=state.items.find(x=>x.id===id);if(!p)return;
    const photos=(Array.isArray(p.images)&&p.images.length?p.images:[p.imageData]).filter(Boolean);
    const gallery=photos.length?'<div class="marketplace-product-gallery">'+photos.map(src=>'<img src="'+src+'" alt="'+esc(p.name)+'" loading="lazy">').join("")+'</div>':'<div class="marketplace-photo-placeholder">🛍️</div>';
    const variants=[(p.colors||[]).length?'<p><b>Ranglar:</b> '+esc(p.colors.join(", "))+'</p>':'',(p.sizes||[]).length?'<p><b>O‘lchamlar:</b> '+esc(p.sizes.join(", "))+'</p>':''].join("");
    showDialog('<h3>'+esc(p.name)+'</h3>'+gallery+'<p><b>'+money(p.discountPrice||p.price)+'</b></p><p>'+esc(p.description)+'</p>'+variants+'<p>📍 '+esc(p.district)+', '+esc(p.region)+'</p><p>Sotuvchi: '+esc(p.sellerName)+'</p><div class="marketplace-dialog-actions"><a href="tel:'+esc(p.sellerPhone)+'">Qo‘ng‘iroq</a><button data-chat-product="'+esc(p.id)+'">Shaxsiy xabar</button><button class="marketplace-primary" data-detail-order="'+esc(p.id)+'">Buyurtma berish</button></div>');
    dialogContent.querySelector("[data-detail-order]").onclick=()=>orderForm(p.id);
    dialogContent.querySelector("[data-chat-product]").onclick=()=>startProductChat(p.id);
  }
  async function topSellers(){try{const d=await request("top-sellers");showDialog('<h3>Hududingizdagi faol sotuvchilar</h3>'+(d.sellers.length?d.sellers.map(s=>'<p><b>'+esc(s.name)+'</b><br><small>'+esc(s.district)+', '+esc(s.region)+' · '+s.listings+' ta e’lon</small><br><a href="tel:'+esc(s.phone)+'">Qo‘ng‘iroq qilish</a></p>').join(""):'<p>Hozircha sotuvchilar yo‘q.</p>'))}catch(e){toast(e.message)}}
  function requestForm(){showDialog('<h3>Kerakli mahsulotni so‘rang</h3><form id="market-request-form" class="marketplace-form"><label class="marketplace-wide">Nima kerak?<input name="title" required maxlength="100"></label><label class="marketplace-wide">Izoh<textarea name="description" maxlength="700"></textarea></label><label>Ismingiz<input name="customerName" required></label><label>Telefon<input name="phone" type="tel" required></label><label>Viloyat<select name="region">'+regionOptions(state.region)+'</select></label><label>Tuman<input name="district" value="'+esc(state.district)+'" required></label><label>Budjet (so‘m)<input name="budget" type="number" min="0"></label><button class="marketplace-primary marketplace-wide" type="submit">So‘rovni serverga yuborish</button></form>');$("market-request-form").onsubmit=async e=>{e.preventDefault();const body=Object.fromEntries(new FormData(e.currentTarget));body.budget=Number(body.budget||0);try{const d=await request("requests",{method:"POST",body:JSON.stringify(body)});showDialog('<h3>So‘rov qabul qilindi</h3><p>Raqam: '+esc(d.request.id)+'</p><p>Sotuvchilar siz bilan telefon orqali bog‘lanishi mumkin.</p>')}catch(err){toast(err.message)}}}
  function sellForm(){
    content.innerHTML='<div class="marketplace-section-title"><h3>Mahsulotni sotuvga qo‘yish</h3></div><p class="marketplace-note">Sotuvchi kabineti kaliti ushbu qurilmada yaratiladi va maxfiy saqlanadi. Uni o‘chirmang yoki boshqalarga bermang. Telefon raqami alohida SMS tasdig‘idan o‘tmagan.</p><form id="market-sell-form" class="marketplace-form"><label class="marketplace-wide">Mahsulot nomi<input name="name" required maxlength="100"></label><label>Narxi (so‘m)<input name="price" type="number" required min="0"></label><label>Toifa<select name="category">'+categories.slice(1).map(c=>'<option>'+esc(c)+'</option>').join("")+'</select></label><label>Viloyat<select name="region">'+regionOptions(state.region)+'</select></label><label>Tuman<input name="district" value="'+esc(state.district)+'" required maxlength="80"></label><label>Shahar / mahalla<input name="city" maxlength="80"></label><label>Sotuvchi ismi<input name="sellerName" required maxlength="80"></label><label>Telefon<input name="sellerPhone" type="tel" required maxlength="20"></label><label class="marketplace-wide">Tavsif<textarea name="description" maxlength="700"></textarea></label><label>Ranglar (vergul bilan)<input name="colors" maxlength="300" placeholder="Qora, Oq, Qizil"></label><label>O‘lchamlar (vergul bilan)<input name="sizes" maxlength="300" placeholder="S, M, L, XL"></label><label>Ombordagi soni<input name="stockQuantity" type="number" min="0" step="1" placeholder="Masalan, 12"></label><label class="marketplace-wide">Mahsulot rasmlari (4 tagacha)<input id="market-images" type="file" accept="image/jpeg,image/png,image/webp" multiple></label><label class="marketplace-wide"><input name="freeDelivery" type="checkbox" value="true"> Hudud ichida bepul yetkazaman</label><button class="marketplace-primary" type="submit">Serverga joylashtirish</button></form>';
    const imageInput=$("market-images");
    imageInput.onchange=async()=>{
      const files=Array.from(imageInput.files||[]);
      if(files.length>4){toast("Ko‘pi bilan 4 ta rasm tanlang.");imageInput.value="";return;}
      try{
        state.images=[];
        for(const file of files){
          if(file.size>5*1024*1024)throw new Error("Har bir rasm 5 MB dan kichik bo‘lishi kerak.");
          state.images.push(await compressImage(file));
        }
        state.imageData=state.images[0]||"";
        toast(state.images.length+" ta rasm tayyorlandi.");
      }catch(error){state.images=[];state.imageData="";imageInput.value="";toast(error.message);}
    };
    $("market-sell-form").onsubmit=async e=>{
      e.preventDefault();
      const body=Object.fromEntries(new FormData(e.currentTarget));
      body.price=Number(body.price);body.freeDelivery=body.freeDelivery==="true";body.stockQuantity=body.stockQuantity===""?null:Number(body.stockQuantity);
      body.images=state.images;body.imageData=state.images[0]||state.imageData;
      body.colors=String(body.colors||"").split(",").map(x=>x.trim()).filter(Boolean);
      body.sizes=String(body.sizes||"").split(",").map(x=>x.trim()).filter(Boolean);
      body.sellerAccessToken=sellerTokenFor(body.sellerPhone);
      try{
        await request("products",{method:"POST",body:JSON.stringify(body)});
        state.imageData="";state.images=[];state.region=body.region;state.district=body.district;
        state.category="Barchasi";state.view="home";await refresh();
        toast("Mahsulot serverga joylashtirildi. Buyurtmalar va yozishmalar Sahifam → Sotuvchi kabinetida.");
      }catch(err){toast(err.message);}
    };
  }
  function compressImage(file){return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onerror=()=>reject(new Error("Rasmni o‘qib bo‘lmadi."));
    reader.onload=()=>{
      const img=new Image();img.onerror=()=>reject(new Error("Rasm formati o‘qilmadi."));
      img.onload=()=>{
        const canvas=document.createElement("canvas");
        const scale=Math.min(1,480/Math.max(img.width,img.height));
        canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
        canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);
        for(const quality of [0.52,0.42,0.32,0.22]){
          const data=canvas.toDataURL("image/jpeg",quality);
          if(data.length<=80000)return resolve(data);
        }
        reject(new Error("Rasmni 60 KB gacha siqib bo‘lmadi. Kichikroq rasm tanlang."));
      };
      img.src=reader.result;
    };
    reader.readAsDataURL(file);
  })}
  function cartView(){const items=state.cart.map(id=>state.items.find(p=>p.id===id)).filter(Boolean);content.innerHTML='<div class="marketplace-section-title"><h3>Savatingiz</h3></div>'+(items.length?items.map(p=>'<div class="marketplace-item"><b>'+esc(p.name)+'</b><span>'+money(p.discountPrice||p.price)+'</span><button data-remove-cart="'+esc(p.id)+'">Olib tashlash</button><button data-order="'+esc(p.id)+'">Buyurtma berish</button></div>').join(""):'<div class="marketplace-empty">Savat hozircha bo‘sh.</div>');content.querySelectorAll("[data-remove-cart]").forEach(b=>b.onclick=()=>{state.cart=state.cart.filter(x=>x!==b.dataset.removeCart);persist();render()});content.querySelectorAll("[data-order]").forEach(b=>b.onclick=()=>orderForm(b.dataset.order))}
  function orderForm(id){
    const p=state.items.find(x=>x.id===id);if(!p)return;
    const buyer=buyerProfile();
    const colorField=(p.colors||[]).length?'<label>Rang<select name="selectedColor" required><option value="">Tanlang</option>'+p.colors.map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join("")+'</select></label>':"";
    const sizeField=(p.sizes||[]).length?'<label>O‘lcham<select name="selectedSize" required><option value="">Tanlang</option>'+p.sizes.map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join("")+'</select></label>':"";
    showDialog('<h3>Buyurtma berish</h3><p>'+esc(p.name)+' · '+money(p.discountPrice||p.price)+'</p><form id="market-order-form" class="marketplace-form"><label>Ismingiz<input name="buyerName" required value="'+esc(buyer.name||'')+'"></label><label>Telefon<input name="buyerPhone" type="tel" required value="'+esc(buyer.phone||'')+'"></label><label class="marketplace-wide">Elektron pochta<input name="buyerEmail" type="email" required placeholder="siz@example.com"></label><label class="marketplace-wide">Yetkazish manzili<input name="address" required maxlength="240"></label>'+colorField+sizeField+'<label>Miqdor (dona)<input name="quantity" type="number" min="1" max="99" value="1" required></label><label>To‘lov<select name="paymentMethod"><option value="cash_on_delivery">Naqd — mahsulotni olganda</option><option value="card_on_delivery">Karta — sotuvchi bilan kelishib</option></select></label><button class="marketplace-primary marketplace-wide" type="submit">Buyurtmani yuborish</button></form><p class="marketplace-note">Sotuvchi tasdiqlamaguncha email yuborilmaydi. Click/Payme/Uzum orqali avtomatik pul yechish hozircha yo‘q.</p>');
    $("market-order-form").onsubmit=async e=>{
      e.preventDefault();const body=Object.fromEntries(new FormData(e.currentTarget));
      saveBuyerProfile(body);body.productId=p.id;body.quantity=Number(body.quantity||1);
      try{
        const d=await request("orders",{method:"POST",body:JSON.stringify(body)});
        localStorage.setItem(buyerTokenKey(d.order.id),d.buyerAccessToken);
        const savedOrders=buyerOrders();savedOrders.push({id:d.order.id,createdAt:new Date().toISOString()});
        localStorage.setItem("market-buyer-orders",JSON.stringify(savedOrders.slice(-20)));
        state.cart=state.cart.filter(x=>x!==p.id);persist();
        showDialog('<h3>Buyurtma sotuvchiga yuborildi</h3><p>Buyurtma raqami: '+esc(d.order.id)+'</p><p>Jami: '+money(d.order.total)+'</p><p><b>Sotuvchi tasdig‘i kutilmoqda.</b> Tasdiqlangandan keyingina '+esc(body.buyerEmail)+' manziliga email yuboriladi.</p><button id="market-open-buyer-chat" class="marketplace-primary">Sotuvchi bilan shaxsiy suhbat</button>');
        $("market-open-buyer-chat").onclick=()=>openOrderChat(d.order.id,d.buyerAccessToken);
        render();
      }catch(err){toast(err.message);}
    };
  }
  async function profileView(){
    const role=state.profileRole==="seller"?"seller":"buyer";
    let buyer={};try{buyer=JSON.parse(localStorage.getItem("market-buyer-profile")||"{}")}catch(_){}
    content.innerHTML='<div class="marketplace-profile-head"><div><span class="marketplace-eyebrow">SHAXSIY KABINET</span><h3>Profilingiz</h3><p class="marketplace-note">Xaridor va sotuvchi profillari alohida boshqariladi. Bitta telefonda istalgan payt almashtirishingiz mumkin.</p></div></div><div class="marketplace-role-switch" role="tablist" aria-label="Profil turini tanlash"><button type="button" data-profile-role="buyer" role="tab" aria-selected="'+(role==="buyer"?"true":"false")+'" class="'+(role==="buyer"?"active":"")+'">🛍 Xaridor profili</button><button type="button" data-profile-role="seller" role="tab" aria-selected="'+(role==="seller"?"true":"false")+'" class="'+(role==="seller"?"active":"")+'">🏪 Sotuvchi profili</button></div><section id="market-profile-panel"></section>';
    content.querySelectorAll("[data-profile-role]").forEach(button=>button.onclick=()=>{state.profileRole=button.dataset.profileRole;localStorage.setItem("market-profile-role",state.profileRole);profileView()});
    const panel=$("market-profile-panel");
    if(role==="buyer"){
      panel.innerHTML='<div class="marketplace-profile-card"><h4>🛍 Xaridor ma’lumotlari</h4><p class="marketplace-note">Bu ma’lumotlar buyurtma va sotuvchiga yozishmada avtomatik to‘ldirish uchun shu telefonda saqlanadi.</p><form id="market-buyer-profile-form" class="marketplace-form"><label class="marketplace-wide">Avatar rasmi<input type="file" accept="image/jpeg,image/png,image/webp" data-profile-avatar data-avatar-preview="#market-buyer-avatar"></label><img id="market-buyer-avatar" data-profile-avatar-preview alt="Avatar" hidden style="width:58px;height:58px;border-radius:50%;object-fit:cover"><label class="marketplace-wide">Ismingiz<input name="buyerName" required maxlength="80" value="'+esc(buyer.name||"")+'"></label><label class="marketplace-wide">Telefon raqamingiz<input name="buyerPhone" type="tel" required maxlength="20" value="'+esc(buyer.phone||"")+'"></label><button class="marketplace-primary marketplace-wide" type="submit">Xaridor profilini saqlash</button></form></div><div class="marketplace-profile-card"><div class="marketplace-section-title"><h4>📦 Mening buyurtmalarim</h4></div><div id="market-buyer-orders">Buyurtmalar yuklanmoqda…</div></div><div class="marketplace-profile-card"><div class="marketplace-section-title"><h4>💬 Sotuvchilar bilan yozishmalarim</h4></div><div id="market-buyer-chats">Yozishmalar yuklanmoqda…</div></div><p class="marketplace-note">Xaridor buyurtmalari va chatlari faqat ushbu qurilmada saqlangan maxfiy kirish tokenlari orqali ochiladi.</p>';
      $("market-buyer-profile-form").onsubmit=e=>{e.preventDefault();const form=Object.fromEntries(new FormData(e.currentTarget));localStorage.setItem("market-buyer-profile",JSON.stringify({name:String(form.buyerName||"").trim(),phone:String(form.buyerPhone||"").trim()}));toast("Xaridor profili saqlandi.");};
      loadBuyerOrders();loadBuyerChats();
      return;
    }
    panel.innerHTML='<div class="marketplace-profile-card"><h4>🏪 Sotuvchi kabinetiga kirish</h4><p class="marketplace-note">Sotuvchi profili o‘z kabinet kaliti bilan himoyalangan. Xaridor profilining ma’lumotlari bu bo‘limga aralashmaydi.</p><form id="market-profile-form" class="marketplace-form"><label class="marketplace-wide">Avatar rasmi<input type="file" accept="image/jpeg,image/png,image/webp" data-profile-avatar data-avatar-preview="#market-seller-avatar"></label><img id="market-seller-avatar" data-profile-avatar-preview alt="Avatar" hidden style="width:58px;height:58px;border-radius:50%;object-fit:cover"><label class="marketplace-wide">Sotuvchi telefon raqami<input name="phone" type="tel" required maxlength="20" placeholder="+998..."></label><label class="marketplace-wide">Kabinet kaliti<input name="sellerAccessToken" type="password" autocomplete="off" placeholder="Boshqa qurilmadan kirish uchun"></label><button class="marketplace-primary marketplace-wide" type="submit">Sotuvchi kabinetiga kirish</button><button type="button" id="market-show-seller-key" class="marketplace-secondary marketplace-wide">Ushbu qurilmadagi kabinet kalitini ko‘rsatish</button></form></div><div class="marketplace-profile-card"><h4>📦 Sotuvchiga kelgan buyurtmalar</h4><div id="market-profile-results">Kabinetga kirganingizdan so‘ng buyurtmalar ko‘rinadi.</div></div><div class="marketplace-profile-card"><h4>💬 Xaridorlar bilan shaxsiy yozishmalar</h4><div id="market-seller-chats">Kabinetga kirganingizdan so‘ng yozishmalar ko‘rinadi.</div></div>';
    $("market-show-seller-key").onclick=()=>{const phone=$("market-profile-form").elements.phone.value;const token=sellerTokenExisting(phone);showDialog(token?("<h3>Sotuvchi kabinet kaliti</h3><p>Bu maxfiy kalitni xavfsiz joyda saqlang va hech kimga yubormang.</p><textarea readonly style=\"width:100%;min-height:90px\">"+esc(token)+"</textarea><button id=\"market-copy-seller-key\" class=\"marketplace-primary\">Nusxa olish</button>"):"<p>Bu telefon uchun ushbu qurilmada sotuvchi kaliti topilmadi.</p>");const copy=$("market-copy-seller-key");if(copy)copy.onclick=()=>{navigator.clipboard?.writeText(token);toast("Kabinet kaliti nusxalandi.")}};
    $("market-profile-form").onsubmit=async e=>{
      e.preventDefault();const form=Object.fromEntries(new FormData(e.currentTarget));const phone=String(form.phone||"").trim();const entered=String(form.sellerAccessToken||"").trim();const token=entered||sellerTokenExisting(phone);const box=$("market-profile-results");
      if(!token){box.textContent="Kabinet kaliti topilmadi. Mahsulot joylashtirgan qurilmangizdan foydalaning yoki kalitni kiriting.";return}
      box.textContent="Sotuvchi kabineti tekshirilmoqda…";
      try{
        const data=await request("seller/orders",{headers:authHeaders(token)});
        if(entered)localStorage.setItem(sellerTokenKey(phone),token);
        await loadSellerChats(token,$("market-seller-chats"));
        await loadSellerProducts(token,box);
        box.innerHTML='<h4>Buyurtmalar ('+data.orders.length+')</h4>'+(data.orders.length?data.orders.map(o=>'<article class="marketplace-item"><div><b>'+esc(o.productName)+'</b><br>'+esc(o.buyerName)+' · '+esc(o.buyerPhone)+'<br>'+esc(o.address)+'<br>'+Number(o.quantity||1)+' dona'+(o.selectedColor?' · '+esc(o.selectedColor):'')+(o.selectedSize?' · '+esc(o.selectedSize):'')+'<br>'+money(o.total)+' · <b>'+esc(o.status)+'</b><br><small>'+emailStatusText(o.emailStatus)+'</small></div><div class="marketplace-order-actions">'+(o.status==="awaiting_seller"?'<button data-accept="'+esc(o.id)+'">Tasdiqlash</button><button data-reject="'+esc(o.id)+'">Rad etish</button>':'')+'<button data-seller-chat="'+esc(o.id)+'">Buyurtma chatini ochish</button></div></article>').join(""):'<p>Hozircha buyurtma yo‘q.</p>');
        box.querySelectorAll("[data-accept]").forEach(b=>b.onclick=()=>decideOrder(b.dataset.accept,"accept",token));
        box.querySelectorAll("[data-reject]").forEach(b=>b.onclick=()=>decideOrder(b.dataset.reject,"reject",token));
        box.querySelectorAll("[data-seller-chat]").forEach(b=>b.onclick=()=>openOrderChat(b.dataset.sellerChat,token));
        toast("Sotuvchi profili server tomonidan tasdiqlandi.");
      }catch(err){box.textContent=err.message+" Sotuvchi telefoniga tegishli kabinet kalitini tekshiring."}
    };
  }
  async function loadSellerProducts(token,box){
    const data=await request("seller/products",{headers:authHeaders(token)});
    const html='<section class="marketplace-profile-card"><h4>🛍 Mening mahsulotlarim ('+data.products.length+')</h4><p class="marketplace-note">Mahsulotlaringizni istalgan vaqtda tahrirlashingiz yoki magazindan olib tashlashingiz mumkin.</p>'+(data.products.length?data.products.map(p=>'<article class="marketplace-item"><div><b>'+esc(p.name)+'</b><br>'+money(p.price)+' · '+esc(p.category)+'<br><small>'+esc(p.region)+' / '+esc(p.district)+'</small></div><div class="marketplace-order-actions"><button data-edit-product="'+esc(p.id)+'">Tahrirlash</button><button data-delete-product="'+esc(p.id)+'">O‘chirish</button></div></article>').join(""):'<p>Hozircha mahsulot joylashtirilmagan.</p>')+'</section>';
    box.insertAdjacentHTML("beforeend",html);
    box.querySelectorAll("[data-edit-product]").forEach(button=>button.onclick=()=>{
      const p=data.products.find(item=>item.id===button.dataset.editProduct);if(!p)return;
      const keepPhotos=photoKeepOptions(p);
      showDialog('<h3>Mahsulotni tahrirlash</h3><form id="market-edit-product" class="marketplace-form"><label class="marketplace-wide">Nomi<input name="name" required maxlength="100" value="'+esc(p.name)+'"></label><label>Narxi (so‘m)<input name="price" type="number" min="0" required value="'+Number(p.price)+'"></label><label>Toifa<input name="category" maxlength="60" value="'+esc(p.category)+'"></label><label>Viloyat<input name="region" maxlength="80" value="'+esc(p.region)+'"></label><label>Tuman<input name="district" maxlength="80" value="'+esc(p.district)+'"></label><label class="marketplace-wide">Tavsif<textarea name="description" maxlength="700">'+esc(p.description||'')+'</textarea></label><label>Ranglar (vergul bilan)<input name="colors" value="'+esc((p.colors||[]).join(", "))+'"></label><label>O‘lchamlar (vergul bilan)<input name="sizes" value="'+esc((p.sizes||[]).join(", "))+'"></label><label>Ombordagi soni<input name="stockQuantity" type="number" min="0" step="1" value="'+(p.stockQuantity==null?"":Number(p.stockQuantity))+'"></label><div class="marketplace-wide"><b>Eski rasmlarni saqlash uchun belgini qoldiring:</b><div class="marketplace-photo-keep-grid">'+keepPhotos+'</div></div><label class="marketplace-wide">Yangi rasm qo‘shish<input id="market-edit-images" type="file" accept="image/jpeg,image/png,image/webp" multiple></label><button class="marketplace-primary marketplace-wide" type="submit">O‘zgarishlarni saqlash</button></form>');
      $("market-edit-product").onsubmit=async e=>{e.preventDefault();const form=Object.fromEntries(new FormData(e.currentTarget));form.price=Number(form.price);form.stockQuantity=form.stockQuantity===""?null:Number(form.stockQuantity);form.colors=String(form.colors||"").split(",").map(x=>x.trim()).filter(Boolean);form.sizes=String(form.sizes||"").split(",").map(x=>x.trim()).filter(Boolean);try{form.images=await collectEditedImages(p,"market-edit-images");await request("products/"+encodeURIComponent(p.id),{method:"PATCH",headers:authHeaders(token),body:JSON.stringify(form)});closeDialog();toast("Mahsulot yangilandi.");box.querySelectorAll("section.marketplace-profile-card").forEach(el=>el.remove());await loadSellerProducts(token,box)}catch(err){toast(err.message)}};
    });
    box.querySelectorAll("[data-delete-product]").forEach(button=>button.onclick=async()=>{const p=data.products.find(item=>item.id===button.dataset.deleteProduct);if(!p||!confirm("“"+p.name+"” mahsulotini magazindan o‘chirasizmi?"))return;try{await request("products/"+encodeURIComponent(p.id),{method:"DELETE",headers:authHeaders(token)});toast("Mahsulot magazindan olib tashlandi.");box.querySelectorAll("section.marketplace-profile-card").forEach(el=>el.remove());await loadSellerProducts(token,box);await refresh()}catch(err){toast(err.message)}});
  }
  async function loadBuyerOrders(){
    const box=$("market-buyer-orders");if(!box)return;
    const entries=buyerOrders().slice(-20).reverse();
    if(!entries.length){box.textContent="Hali buyurtma yo‘q.";return}
    const rows=[];
    for(const item of entries){
      const token=localStorage.getItem(buyerTokenKey(item.id));if(!token)continue;
      try{
        const data=await request("orders/"+encodeURIComponent(item.id)+"/messages",{headers:authHeaders(token)});
        rows.push('<article class="marketplace-item"><div><b>'+esc(data.order.productName)+'</b><br>Buyurtma: '+esc(item.id.slice(0,8))+' · '+esc(data.order.status)+'<br>'+Number(data.order.quantity||1)+' dona'+(data.order.selectedColor?' · '+esc(data.order.selectedColor):'')+(data.order.selectedSize?' · '+esc(data.order.selectedSize):'')+'<br>'+money(data.order.total)+'</div><button data-buyer-chat="'+esc(item.id)+'">Sotuvchi bilan yozishish</button></article>');
      }catch(_){}
    }
    box.innerHTML=rows.join("")||"Saqlangan buyurtmalarni ochib bo‘lmadi.";
    box.querySelectorAll("[data-buyer-chat]").forEach(b=>b.onclick=()=>openOrderChat(b.dataset.buyerChat,localStorage.getItem(buyerTokenKey(b.dataset.buyerChat))));
  }
  async function decideOrder(id,decision,token){
    try{
      const result=await request("orders/"+encodeURIComponent(id)+"/decision",{method:"POST",headers:authHeaders(token),body:JSON.stringify({decision})});
      toast(decision==="accept"?"Buyurtma tasdiqlandi. "+emailStatusText(result.emailStatus):"Buyurtma rad etildi.");
      if(result.emailStatus==="not_configured")toast("Buyurtma tasdiqlandi, ammo email yuborish uchun serverda Resend sozlamasi kerak.");
      await profileView();
    }catch(err){toast(err.message)}
  }

  async function startProductChat(productId){
    const buyer=buyerProfile();
    showDialog('<h3>Sotuvchi bilan shaxsiy suhbat</h3><p class="marketplace-note">Xabaringiz faqat siz va mahsulot sotuvchisiga ko‘rinadi.</p><form id="market-start-chat" class="marketplace-form"><label>Ismingiz<input name="buyerName" required maxlength="80" value="'+esc(buyer.name||'')+'"></label><label>Telefon<input name="buyerPhone" type="tel" required maxlength="20" value="'+esc(buyer.phone||'')+'"></label><button class="marketplace-primary marketplace-wide" type="submit">Suhbatni boshlash</button></form>');
    $("market-start-chat").onsubmit=async e=>{
      e.preventDefault();const body=Object.fromEntries(new FormData(e.currentTarget));saveBuyerProfile(body);body.productId=productId;
      try{
        const data=await request("conversations",{method:"POST",body:JSON.stringify(body)});
        localStorage.setItem("market-buyer-chat-token:"+data.conversation.id,data.buyerAccessToken);
        let chats=[];try{chats=JSON.parse(localStorage.getItem("market-buyer-chats")||"[]")}catch(_){}
        chats.push({id:data.conversation.id,productName:data.conversation.productName,createdAt:new Date().toISOString()});
        localStorage.setItem("market-buyer-chats",JSON.stringify(chats.slice(-30)));
        await openChat(data.conversation.id,data.buyerAccessToken,"conversation");
      }catch(error){toast(error.message)}
    };
  }
  async function loadBuyerChats(){
    const box=$("market-buyer-chats");if(!box)return;
    let chats=[];try{chats=JSON.parse(localStorage.getItem("market-buyer-chats")||"[]")}catch(_){}
    const rows=chats.slice(-20).reverse().map(item=>'<article class="marketplace-item"><b>'+esc(item.productName)+'</b><button data-buyer-conversation="'+esc(item.id)+'">Xabarlarni ochish</button></article>');
    box.innerHTML=rows.join("")||"Hozircha shaxsiy suhbat yo‘q.";
    box.querySelectorAll("[data-buyer-conversation]").forEach(button=>button.onclick=()=>openChat(button.dataset.buyerConversation,localStorage.getItem("market-buyer-chat-token:"+button.dataset.buyerConversation),"conversation"));
  }
  async function loadSellerChats(token,box){
    if(!box)return;
    try{
      const data=await request("seller/conversations",{headers:authHeaders(token)});
      box.innerHTML='<h4>Shaxsiy yozishmalar ('+data.conversations.length+')</h4>'+(data.conversations.length?data.conversations.map(item=>'<article class="marketplace-item"><div><b>'+esc(item.productName)+'</b><br>'+esc(item.buyerName)+' · '+esc(item.buyerPhone)+'</div><button data-seller-conversation="'+esc(item.id)+'">Xabarni ochish</button></article>').join(""):"Hozircha yangi yozishma yo‘q.");
      box.querySelectorAll("[data-seller-conversation]").forEach(button=>button.onclick=()=>openChat(button.dataset.sellerConversation,token,"conversation"));
    }catch(error){box.textContent=error.message}
  }
  async function openOrderChat(id,token){return openChat(id,token,"order");}
  async function openChat(id,token,kind="order"){
    showDialog('<h3>ULUGBEK AI vositachiligidagi suhbat</h3><button type="button" id="market-private-call" class="marketplace-primary">📞 Ilova ichida maxfiy qo‘ng‘iroq</button><p class="marketplace-note">Xabarlar xaridor va sotuvchiga ko‘rinadi. AI yordamchi savollarni tushuntiradi, lekin tomonlar nomidan qaror yoki va’da bermaydi.</p><div id="market-chat-messages">Suhbat yuklanmoqda…</div><button type="button" id="market-chat-refresh" class="marketplace-chat-refresh">Xabarlarni yangilash</button><form id="market-chat-form" class="marketplace-form"><label class="marketplace-wide">Xabar<input name="message" required maxlength="1200" placeholder="Savolingizni yozing…"></label><button class="marketplace-primary marketplace-wide" type="submit">Yuborish</button></form>');
    const callButton=$("market-private-call");if(callButton){callButton.onclick=()=>{window.ULUGBEKPrivateCalls?.configure({service:"marketplace",contextId:id,token,label:"Magazin · "+(kind==="conversation"?"Shaxsiy suhbat":"Buyurtma")});window.ULUGBEKPrivateCalls?.open();};}
    const box=$("market-chat-messages");
    const endpoint=(kind==="conversation"?"conversations/":"orders/")+encodeURIComponent(id)+"/messages";
    const load=async()=>{const data=await request(endpoint,{headers:authHeaders(token)});box.innerHTML=data.messages.map(m=>'<div class="marketplace-chat-line '+(m.role==="assistant"?"marketplace-chat-ai":"")+'"><b>'+esc(m.sender)+'</b><p>'+esc(m.message)+'</p><small>'+new Date(m.createdAt).toLocaleString("uz-UZ")+'</small></div>').join("")||"Hali xabar yo‘q.";box.scrollTop=box.scrollHeight};
    try{await load()}catch(err){box.textContent=err.message;return}
    $("market-chat-refresh").onclick=()=>load().catch(error=>toast(error.message));
    $("market-chat-form").onsubmit=async e=>{e.preventDefault();const input=e.currentTarget.elements.message;const message=input.value.trim();if(!message)return;input.disabled=true;try{await request(endpoint,{method:"POST",headers:authHeaders(token),body:JSON.stringify({message})});input.value="";await load()}catch(err){toast(err.message)}finally{input.disabled=false}};
  }
  function open(){modal.hidden=false;state.view="home";applyTheme();$("market-theme-open").onclick=openThemePicker;$("market-mode-toggle").onclick=()=>{state.mode=state.mode==="dark"?"light":"dark";localStorage.setItem("market-mode",state.mode);applyTheme()};$("market-region").innerHTML=regionOptions(state.region);$("market-region").onchange=e=>{state.region=e.target.value;persist();refresh()};$("market-district").value=state.district;$("market-district").onchange=e=>{state.district=e.target.value.trim();persist();refresh()};refresh();render()}
  function close(){modal.hidden=true;closeDialog()}
  $("market-close").onclick=close;modal.addEventListener("click",e=>{if(e.target===modal)close()});dialog.addEventListener("click",e=>{if(e.target===dialog)closeDialog()});document.addEventListener("keydown",e=>{if(e.key==="Escape"){close();closeDialog()}});
  modal.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>{state.view=b.dataset.view;render()});
  document.addEventListener("click",e=>{const item=e.target.closest('#business-menu [data-open="store"]');if(!item)return;e.preventDefault();e.stopImmediatePropagation();const menu=$("business-menu");if(menu)menu.hidden=true;open()},true);
  window.addEventListener("ulugbek-marketplace-open",open);
  const ai=document.createElement("button");ai.type="button";ai.className="marketplace-ai";ai.textContent="✦";ai.title="AI maslahatchi";ai.setAttribute("aria-label","AI maslahatchi");ai.onclick=()=>{close();const input=$("message");if(input){input.value="Hududimdagi mahsulotlarni solishtirib, menga mosini tanlashga yordam ber.";input.focus()}else toast("AI chat hozir topilmadi.")};
  modal.querySelector(".marketplace-shell").append(ai);
})();
