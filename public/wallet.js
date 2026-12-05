(()=>{"use strict";
const title=document.getElementById("wallet-status-title");
const message=document.getElementById("wallet-status-text");
const crypto=document.getElementById("crypto-state");
const stocks=document.getElementById("stocks-state");
const updated=document.getElementById("wallet-updated");
async function refresh(){
 title.textContent="Hamkorlar holati tekshirilmoqda…";
 try{
  const response=await fetch("/api/wallet/status",{headers:{Accept:"application/json"},cache:"no-store"});
  const data=await response.json();
  if(!response.ok||data.ok!==true)throw new Error(data.error||"Server javobi noto‘g‘ri.");
  title.textContent="Haqiqiy savdo hozircha yoqilmagan";
  message.textContent=data.nextStep||"Litsenziya va integratsiya tekshiruvi kutilmoqda.";
  crypto.textContent=data.providers?.crypto?.configured?"Texnik ma’lumot kiritilgan — litsenziya tekshirilmagan":"Hamkor ulanmagan";
  stocks.textContent=data.providers?.stocks?.configured?"Texnik ma’lumot kiritilgan — litsenziya tekshirilmagan":"Broker ulanmagan";
  updated.textContent="Tekshirildi: "+new Date(data.updatedAt||Date.now()).toLocaleString("uz-UZ");
 }catch(error){
  title.textContent="Server bilan aloqa yo‘q";
  message.textContent=error.message||"Holatni olib bo‘lmadi.";
  updated.textContent="Tekshiruv bajarilmadi";
 }
}
document.getElementById("wallet-refresh")?.addEventListener("click",refresh);
refresh();
})();