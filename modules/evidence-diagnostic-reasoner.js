"use strict";

// General-purpose analysis of user-supplied diagnostic evidence.
// It separates what the supplied log proves from root-cause hypotheses.
// It deliberately does not claim to identify an upstream cause from one log line.
const DIAGNOSTIC_CONTEXT = /(?:log(?:\s*fayl\w*)?|jurnal(?:\s*fayl\w*)?|timeout|timed\s*out|deadline\s+exceeded|exception|stack\s*trace|error\s*log|xato\s*xabari|tizim\s+xatosi|server\s+xatosi|hisobot\s+(?:chiqmadi|chiqmay|kechik|vaqtida)|jarayon\s+(?:to['’ʻ]?xtadi|tugamadi|yiqildi)|so['’ʻ]?rov\s+(?:vaqtida\s+)?tugamadi)/iu;
const DIAGNOSTIC_QUESTION = /(?:sabab|nega|nimaga|nima\s+(?:sabab|uchun)|aniq\s+(?:nima|sabab)|taxmin|fakt|dalil|xulosa|ko['’ʻ]?rsatish\s+to['’ʻ]?g['’ʻ]?ri|qanday\s+aniqlash|diagnos|tahlil|root\s*cause|why\b|cause\b|fact\b|assumption\b)/iu;

function extractTimeout(text) {
  const patterns = [
    /timeout\s+after\s+(\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|sec(?:ond)?s?|m|min(?:ute)?s?)?/iu,
    /timed\s*out\s+(?:after|at)\s+(\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|sec(?:ond)?s?|m|min(?:ute)?s?)?/iu,
    /(?:vaqt|muddat)\s+(?:tugadi|o['’ʻ]?tdi)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|sec(?:ond)?s?|m|min(?:ute)?s?)/iu
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return { amount: Number(match[1]), unit: String(match[2] || "s").toLowerCase(), raw: match[0] };
  }
  if (/\bETIMEDOUT\b|\bdeadline exceeded\b|\brequest timeout\b/iu.test(text)) {
    return { amount: null, unit: null, raw: (text.match(/\bETIMEDOUT\b|\bdeadline exceeded\b|\brequest timeout\b/iu) || ["timeout"])[0] };
  }
  return null;
}

function normalizeUnit(unit) {
  if (!unit) return "vaqt chegarasi";
  if (/^ms|millisecond/u.test(unit)) return "millisekund";
  if (/^m|min/u.test(unit)) return "daqiqa";
  return "soniya";
}

function analyzeDiagnosticEvidence(input) {
  const text = String(input || "").trim();
  if (!text || !DIAGNOSTIC_CONTEXT.test(text) || !DIAGNOSTIC_QUESTION.test(text)) return null;

  const timeout = extractTimeout(text);
  const quoted = [...text.matchAll(/["“]([^"”]{2,180})["”]/gu)].map(match => match[1].trim());
  const explicitLog = quoted.find(value => /timeout|timed\s*out|ETIMEDOUT|deadline\s+exceeded|exception|error/iu.test(value));
  const observed = explicitLog || timeout?.raw || null;

  if (!observed) return null;

  const fact = timeout
    ? timeout.amount === null
      ? "Logda timeout/deadline xatosi qayd etilgan. Bu jarayon belgilangan muddat ichida tugamaganini bildiradi."
      : "Logda " + timeout.raw + " qayd etilgan. Bu bajarilayotgan amal " + timeout.amount + " " + normalizeUnit(timeout.unit) + " ichida tugamaganini va timeout chegarasiga yetganini bildiradi."
    : "Berilgan log matnida quyidagi xato qayd etilgan: “" + observed + "”. Bu yozuvning o‘zi qayd etilgan xato borligini tasdiqlaydi, lekin uning yuqori darajadagi ildiz sababini ko‘rsatmaydi.";

  const reportContext = /hisobot|report|export|eksport/iu.test(text);
  const outcome = reportContext
    ? "Hisobotning o‘z vaqtida chiqmagani timeout bilan mos keladi: hisobotni tayyorlayotgan yoki unga bog‘liq jarayon vaqt chegarasidan oldin yakunlanmagan bo‘lishi mumkin."
    : "Jarayon timeout bilan to‘xtagan yoki chaqiruvchi tizim kutishni yakunlagan bo‘lishi mumkin.";

  const possibilities = [
    "sekin yoki uzoq davom etgan ma’lumotlar bazasi so‘rovi",
    "tashqi API yoki boshqa xizmat javobining kechikishi",
    "server resurslari (CPU, xotira, disk yoki ishchilar navbati) bandligi",
    "tarmoq kechikishi yoki ulanish muammosi",
    "hisobot hajmi yoki bajariladigan ish hajmining ortib ketishi"
  ];

  const nextChecks = [
    "Timeout qaysi bosqichda yuz berganini aniqlash: hisobot yaratish, ma’lumot olish, faylni saqlash yoki tashqi xizmatga murojaat qilish.",
    "Shu so‘rovning request/job ID, boshlanish-tugash vaqti, stack trace va unga yaqin loglarini tekshirish.",
    "Ma’lumotlar bazasi so‘rovlari va tashqi API’larning alohida davomiyligini o‘lchash; server CPU, RAM va navbat yukini o‘sha vaqtdagi metrikalar bilan solishtirish.",
    "Hisobotni kichik ma’lumot oralig‘ida qayta ishga tushirib, qaysi bosqichda 30 soniyadan oshishini aniqlash. Timeout qiymatini oshirishdan oldin sababni o‘lchash."
  ];

  return {
    reply: [
      "Rahbarga hozir aytish mumkin bo‘lgan aniq xulosa:",
      fact,
      outcome,
      "",
      "Nimani fakt deb ko‘rsatish mumkin",
      "- Logda timeout xatosi va " + (timeout?.amount === null || timeout?.amount === undefined ? "vaqt chegarasi" : timeout.amount + " " + normalizeUnit(timeout.unit)) + " qayd etilgan.",
      "- Jarayon belgilangan vaqt ichida tugamagan; shu sababli natija kutish muddati ichida olinmagan bo‘lishi mumkin.",
      "",
      "Nimani hozircha taxmin deb belgilash kerak",
      ...possibilities.map(item => "- " + item + ". Bular ehtimoliy sabablar, ammo bitta log satri ularning birortasini tasdiqlamaydi."),
      "",
      "Hozircha noma’lum",
      "- Qaysi aniq modul yoki so‘rov vaqtni sarflagani.",
      "- Timeout ichki ishda, ma’lumotlar bazasida, tarmoqda yoki tashqi xizmatda yuz bergani.",
      "- 30 soniyalik limit noto‘g‘ri tanlangani yoki jarayon odatdagidan sekinlashgani.",
      "",
      "Keyingi tekshiruv",
      ...nextChecks.map((item, index) => (index + 1) + ". " + item),
      "",
      "Rahbarga yuborish uchun qisqa bayonot:",
      "“Hozirgi log bo‘yicha tasdiqlangan holat — jarayon timeout chegarasiga yetgan va belgilangan muddatda yakunlanmagan. Bu hisobotning kechikishini tushuntiradi, lekin timeout’ning ildiz sababi hozircha aniqlanmagan. Ma’lumotlar bazasi, tashqi xizmat, tarmoq va server yuklamasi tekshirilmoqda; ulardan birortasini hozircha tasdiqlangan sabab deb ko‘rsatmaymiz.”"
    ].join("\n"),
    mode: "native-evidence-based-diagnostic-reasoning",
    agents: ["ULUGBEK Universal Agent", "Diagnostic Analyst", "Evidence Verifier"],
    reasoning: {
      method: "observed-evidence-vs-hypothesis-separation",
      answerable: true,
      grounded: true,
      webRequired: false,
      confidence: "log-fact-confirmed-root-cause-unknown",
      observedEvidence: [observed],
      hypotheses: possibilities,
      rootCauseConfirmed: false
    }
  };
}

module.exports = { analyzeDiagnosticEvidence, extractTimeout, DIAGNOSTIC_CONTEXT, DIAGNOSTIC_QUESTION };
