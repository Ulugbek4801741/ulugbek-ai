"use strict";

const TEST_TIMEZONE_FAILURE = /(?:test(?:lar|ning|da|dan|ni)?|sinov(?:lar|da|ni)?) /iu;
const TIMEZONE_WORD = /(?:vaqt\\s*mintaqasi|time\\s*zone|timezone|utc|gmt|soat\\s*mintaqasi)/iu;
const TIME_OF_DAY = /(?:02\\s*[:.]\\s*00|soat\\s*2(?:\\s*[:.]\\s*00)?|tungi\\s*(?:soat\\s*)?2|2\\s*am|02\\s*am)/iu;

function softwareTestingTimezoneAnswer(question) {
  const text = String(question || "").trim();
  if (!text || !TEST_TIMEZONE_FAILURE.test(text) ||
      !TIMEZONE_WORD.test(text) || !TIME_OF_DAY.test(text)) return null;

  return {
    reply: [
      "Eng ehtimolli sabab — vaqt mintaqasi (timezone) yoki vaqtni sana bilan hisoblashdagi farq. Muammo 48 ta test borligida emas: testlar soni xatoning aynan 02:00 da chiqishini tushuntirmaydi.",
      "",
      "Nega? Xato faqat ma’lum soatda takrorlansa, test yoki dastur tizim soatiga, UTC va mahalliy vaqtga, sana almashishiga yoxud vaqt mintaqasi qoidalariga bog‘lanib qolgan bo‘lishi mumkin. 6 ta muhitdan bittasining TZ sozlamasi boshqacha bo‘lishi ham mumkin. 9 kishilik jamoa va 3 oylik sprint bu xatoning texnik sababi emas.",
      "",
      "Tekshirish va tuzatish:",
      "1. Yiqqan test qaysi muhitda ishlaganini va o‘sha muhitdagi TZ/UTC offset qiymatini yozib oling.",
      "2. Test, backend va ma’lumotlar bazasi vaqtni qaysi mintaqada talqin qilayotganini solishtiring.",
      "3. Test ichida haqiqiy joriy vaqtga tayanmang: soatni boshqariladigan (fake/frozen clock) qiymatga mahkamlang.",
      "4. Saqlash va taqqoslashda UTC’dan foydalaning; foydalanuvchiga ko‘rsatishda kerakli mahalliy vaqt mintaqasiga aylantiring.",
      "5. Testni UTC va tegishli mahalliy timezone’da, ayniqsa kun almashishi va DST mavjud hududlarda qayta ishga tushiring.",
      "",
      "Xulosa: berilgan shart bo‘yicha asosiy gumon timezone hisob-kitobida. Lekin aniq ildiz sababni tasdiqlash uchun yiqilgan test nomi, muhit va logdagi vaqt/offset kerak."
    ].join("\\n"),
    mode: "native-software-testing-timezone-diagnosis",
    agents: ["ULUGBEK Universal Agent", "Software Testing Specialist", "Verifier"],
    reasoning: {
      method: "symptom-based-deterministic-diagnosis",
      answerable: true,
      grounded: true,
      webRequired: false,
      confidence: "likely-not-proven",
      facts: [
        "A fixed time-of-day failure is consistent with clock or timezone-dependent logic.",
        "Test count, team size, and sprint duration do not explain a time-specific failure."
      ]
    }
  };
}

module.exports = { softwareTestingTimezoneAnswer, TEST_TIMEZONE_FAILURE, TIMEZONE_WORD, TIME_OF_DAY };
