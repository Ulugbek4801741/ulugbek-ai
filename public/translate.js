"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const source = $("source-text");
  const result = $("translated-text");
  const sourceLang = $("source-language");
  const targetLang = $("target-language");
  const button = $("translate-button");
  const status = $("translation-status");
  const message = $("translate-message");
  const apiBase = (window.ULUGBEK_API_BASE_URL || window.location.origin).replace(/\/$/, "");
  let busy = false;

  function setMessage(text, error = false) {
    message.textContent = text;
    message.classList.toggle("error", error);
  }
  function api(path) { return apiBase + path; }
  async function checkStatus() {
    try {
      const response = await fetch(api("/api/translation/status"), { cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.translation) throw new Error("Tarjima holatini aniqlab bo‘lmadi.");
      if (data.translation.available) {
        status.textContent = "Tarjima provayderi tayyor · " + (data.translation.provider || "AI");
        status.classList.add("ready");
      } else {
        status.textContent = "Tarjima moduli mavjud, ammo serverda tarjima AI provayderi sozlanmagan.";
        status.classList.add("warning");
      }
    } catch (_) {
      status.textContent = "Server bilan aloqa yo‘q. Internet va ULUGBEK AI serverini tekshiring.";
      status.classList.add("warning");
    }
  }
  async function translate() {
    const text = source.value.trim();
    if (!text) { setMessage("Avval tarjima qilinadigan matnni kiriting.", true); return; }
    if (sourceLang.value === targetLang.value) { setMessage("Asl til va tarjima tili bir xil.", true); return; }
    if (busy) return;
    busy = true;
    button.disabled = true;
    button.textContent = "Tarjima qilinmoqda…";
    setMessage("Matn tarjima serveriga yuborilmoqda…");
    result.value = "";
    try {
      const response = await fetch(api("/api/translation/translate"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ text, sourceLanguage: sourceLang.value, targetLanguage: targetLang.value })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok !== true || typeof data.text !== "string") {
        throw new Error(data.error || ("Tarjima xizmati HTTP " + response.status));
      }
      result.value = data.text;
      const names = { uz: "O‘zbekcha", ru: "Ruscha", en: "Inglizcha", tr: "Turkcha", ar: "Arabcha", de: "Nemischa", fr: "Fransuzcha", es: "Ispancha", zh: "Xitoycha", hi: "Hindcha" };
      $("detected-language").textContent = "Manba tili: " + (names[data.sourceLanguage] || data.sourceLanguage || "aniqlanmadi");
      setMessage("Tarjima tayyor.");
    } catch (error) {
      setMessage(error.message || "Tarjima bajarilmadi.", true);
    } finally {
      busy = false;
      button.disabled = false;
      button.textContent = "Tarjima qilish";
    }
  }
  source.addEventListener("input", () => $("character-count").textContent = source.value.length + " / 4000");
  button.addEventListener("click", translate);
  $("clear-source").addEventListener("click", () => { source.value = ""; $("character-count").textContent = "0 / 4000"; result.value = ""; setMessage(""); source.focus(); });
  $("swap-languages").addEventListener("click", () => {
    if (sourceLang.value === "auto") { setMessage("Almashtirish uchun avval asl tilni tanlang.", true); return; }
    const old = sourceLang.value;
    sourceLang.value = targetLang.value;
    targetLang.value = old;
    const oldText = source.value;
    source.value = result.value;
    result.value = oldText;
    $("character-count").textContent = source.value.length + " / 4000";
    $("detected-language").textContent = "Manba tili: —";
  });
  $("copy-result").addEventListener("click", async () => {
    if (!result.value) { setMessage("Avval matnni tarjima qiling.", true); return; }
    try { await navigator.clipboard.writeText(result.value); setMessage("Tarjima nusxalandi."); }
    catch (_) { result.focus(); result.select(); setMessage("Matn belgilandi. Nusxa olish uchun Copy bosing."); }
  });
  $("speak-result").addEventListener("click", () => {
    if (!result.value) { setMessage("O‘qish uchun tarjima matni yo‘q.", true); return; }
    if (!("speechSynthesis" in window)) { setMessage("Bu qurilmada brauzer ovoz tizimi mavjud emas.", true); return; }
    const utterance = new SpeechSynthesisUtterance(result.value);
    const lang = targetLang.value;
    utterance.lang = ({ uz: "uz-UZ", ru: "ru-RU", en: "en-US", tr: "tr-TR", ar: "ar-SA", de: "de-DE", fr: "fr-FR", es: "es-ES", zh: "zh-CN", hi: "hi-IN" })[lang] || lang;
    utterance.onerror = event => setMessage("Ovozli o‘qish xatosi: " + (event.error || "TTS"), true);
    try { window.speechSynthesis.cancel(); window.speechSynthesis.speak(utterance); }
    catch (_) { setMessage("Telefon ovoz tizimi ishga tushmadi.", true); }
  });
  checkStatus();
})();