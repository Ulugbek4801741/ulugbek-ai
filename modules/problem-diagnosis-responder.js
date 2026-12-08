"use strict";

const ERROR_PATTERNS = [
  {
    id: "timeout",
    pattern: /\b(?:timeout(?:\s+after\s+\d+\s*(?:s|sec|seconds))?|timed?\s*out|deadline exceeded|after\s+\d+\s*(?:s|sec|seconds)|\d+\s*(?:soniya|sekund)\s*(?:ichida|davomida)?\s*(?:javob|bajar)\w*)\b/iu,
    fact: "Logda jarayon belgilangan vaqt ichida tugamaganini bildiruvchi timeout qaydi bor.",
    meaning: "So‘rov yoki ichki operatsiya ajratilgan vaqt chegarasidan oshgan. Bu — kuzatilgan texnik holat; uning o‘zi ildiz sababni ko‘rsatmaydi.",
    hypotheses: [
      "Ma’lumotlar bazasi yoki tashqi API sekin javob bergan.",
      "Serverda yuklama, navbat yoki resurs tanqisligi bo‘lgan.",
      "Tarmoq kechikishi yoki vaqtinchalik uzilish yuz bergan.",
      "So‘rov, lock yoki connection pool kutishda qolgan.",
      "30 soniyalik limit vazifa uchun yetarli bo‘lmagan yoki noto‘g‘ri qatlamda qo‘llangan."
    ],
    checks: [
      "Request ID va vaqt tamg‘asi orqali shu so‘rovning to‘liq trace/loglarini toping.",
      "30 soniya ichida qaysi bosqich qancha vaqt olganini ajrating: DB, API, navbat, fayl yaratish yoki hisobot renderi.",
      "Server CPU/RAM, DB connection pool, query duration va tashqi xizmat javob vaqtini ayni payt bilan solishtiring.",
      "Xuddi shu so‘rovni kichik hajmdagi ma’lumot bilan va alohida qayta ishga tushirib, qaysi bosqichda to‘xtashini kuzating."
    ],
    avoid: "Faqat timeout yozuviga qarab server, internet yoki ma’lumotlar bazasini aniq aybdor deb ko‘rsatmang; timeout limitini ko‘r-ko‘rona oshirmang."
  },
  {
    id: "connection-refused",
    pattern: /\b(?:econnrefused|connection refused|ulanish rad etildi)\b/iu,
    fact: "Log ulanish urinishining rad etilganini bildiradi.",
    meaning: "Maqsad host/portga TCP ulanish o‘rnatilmagan. Bu xizmat o‘chiq yoki port noto‘g‘ri degani bo‘lishi mumkin, ammo tarmoq siyosati ham sabab bo‘lishi mumkin.",
    hypotheses: ["Xizmat ishlamayapti yoki kerakli portda tinglamayapti.", "Host/port noto‘g‘ri.", "Firewall yoki tarmoq qoidasi ulanishni rad etmoqda."],
    checks: ["Host va port konfiguratsiyasini tekshiring.", "Maqsad servis holati va tinglayotgan portini tekshiring.", "Ikki servis orasidagi firewall/private-network qoidalarini ko‘ring."],
    avoid: "Faqat shu yozuvdan servis o‘chgan deb qat’iy xulosa qilmang."
  },
  {
    id: "dns",
    pattern: /\b(?:enotfound|eai_again|dns(?: lookup)? failure|name or service not known|temporary failure in name resolution)\b/iu,
    fact: "Log hostname nomini DNS orqali aniqlashda xato bo‘lganini ko‘rsatadi.",
    meaning: "Dastur host nomini IP manzilga aylantira olmagan. Bu DNS yozuvi, resolver yoki vaqtinchalik tarmoq holati bilan bog‘liq bo‘lishi mumkin.",
    hypotheses: ["Hostname noto‘g‘ri yozilgan yoki DNS yozuvi yo‘q.", "DNS resolver vaqtincha ishlamagan.", "Tarmoq/VPC DNS sozlamasi noto‘g‘ri."],
    checks: ["Hostname va muhit o‘zgaruvchilarini tekshiring.", "Xuddi shu muhitdan DNS lookup natijasini tekshiring.", "Resolver holati va DNS yozuvining TTL qiymatini ko‘ring."],
    avoid: "Buni darhol internet butunlay uzilgan deb talqin qilmang."
  },
  {
    id: "unauthorized",
    pattern: /\b(?:http\s*401|unauthorized|invalid token|token expired|authentication failed)\b/iu,
    fact: "Log autentifikatsiya muvaffaqiyatsiz bo‘lganini bildiradi.",
    meaning: "So‘rov qabul qiluvchi xizmat tomonidan tasdiqlanmagan. Token yo‘qligi, eskirishi, noto‘g‘ri audience/scope yoki noto‘g‘ri credential sabab bo‘lishi mumkin.",
    hypotheses: ["Token muddati tugagan yoki noto‘g‘ri.", "Credential noto‘g‘ri muhitga o‘rnatilgan.", "Token scope/audience talabi mos emas."],
    checks: ["Secret qiymatini oshkor qilmasdan token borligi va yangilanish vaqtini tekshiring.", "Issuer, audience, scope va server soatini tekshiring.", "Credential qaysi deployment/muhitga biriktirilganini tasdiqlang."],
    avoid: "Token yoki parolni logga chiqarib tekshirmang."
  },
  {
    id: "forbidden",
    pattern: /\b(?:http\s*403|forbidden|permission denied|access denied)\b/iu,
    fact: "Log resursga kirish rad etilganini bildiradi.",
    meaning: "So‘rov tanilgan bo‘lishi mumkin, lekin kerakli ruxsat yoki siyosat bo‘yicha bajarilmagan.",
    hypotheses: ["Foydalanuvchi/servis rolida kerakli ruxsat yo‘q.", "Resurs siyosati, IP allowlist yoki tenant cheklovi to‘smoqda.", "Credential boshqa muhit yoki loyiha uchun."],
    checks: ["Role va minimal kerakli permissionlarni tekshiring.", "Resurs siyosati va allowlistni ko‘ring.", "So‘rov qaysi account/tenant bilan yuborilganini tekshiring."],
    avoid: "Ruxsatni tekshirmasdan keng admin huquqlarini bermang."
  },
  {
    id: "rate-limit",
    pattern: /\b(?:http\s*429|too many requests|rate.?limit|quota exceeded)\b/iu,
    fact: "Log so‘rovlar limiti yoki kvota oshganini ko‘rsatadi.",
    meaning: "Xizmat so‘rovni tezlik/kvota siyosati sababli cheklagan.",
    hypotheses: ["So‘rovlar haddan tashqari tez yuborilgan.", "Bir nechta worker bir xil limitni ishlatmoqda.", "Hisob kvotasi tugagan."],
    checks: ["Retry-After header va limit oynasini tekshiring.", "Retry uchun exponential backoff va jitter qo‘llang.", "Worker concurrency va umumiy kvotani solishtiring."],
    avoid: "Cheksiz qayta urinish yoki parallel so‘rovlarni ko‘paytirmang."
  },
  {
    id: "server-error",
    pattern: /\b(?:http\s*5\d\d|internal server error|bad gateway|service unavailable|gateway timeout)\b/iu,
    fact: "Log server yoki gateway qatlamida 5xx turidagi xato qayd etilganini bildiradi.",
    meaning: "So‘rovni bajarish paytida server tomonida yoki oraliq gatewayda xato yuz bergan. Faqat status kodi qaysi komponent aybdorligini aniqlamaydi.",
    hypotheses: ["Ilova ichida istisno yuz bergan.", "Upstream xizmat javob bermagan.", "Gateway/proxy yoki deployment konfiguratsiyasi muammoli."],
    checks: ["Request ID bo‘yicha upstream va ilova loglarini bog‘lang.", "5xx kodining aniq turini va response body’ni ko‘ring.", "Deployment, health check va dependency holatini tekshiring."],
    avoid: "Barcha 5xx xatolarni bitta sababga tenglashtirmang."
  },
  {
    id: "memory",
    pattern: /\b(?:out of memory|oomkilled|heap out of memory|memory limit exceeded)\b/iu,
    fact: "Log yoki platforma xabari xotira yetishmasligi/limitdan oshishini bildiradi.",
    meaning: "Jarayon mavjud xotira chegarasidan oshgan yoki operatsion tizim tomonidan to‘xtatilgan bo‘lishi mumkin.",
    hypotheses: ["Xotira sizib chiqishi yoki katta obyektlar yig‘ilishi.", "Bir vaqtdagi ishlar soni haddan tashqari ko‘p.", "Container memory limiti vazifa uchun kichik."],
    checks: ["RSS/heap grafigini vaqt bo‘yicha solishtiring.", "Heap snapshot yoki profilingni xavfsiz muhitda oling.", "Concurrency va fayl/batch hajmini o‘lchang."],
    avoid: "Faqat RAM limitini oshirish bilan cheklanib, memory leakni e’tiborsiz qoldirmang."
  }
];

function extractErrorEvidence(question) {
  const text = String(question || "").trim();
  const matches = ERROR_PATTERNS.filter(item => item.pattern.test(text));
  return matches.length ? { text, matches: matches.map(item => ({ ...item, matchedText: text.match(item.pattern)?.[0] || "" })) } : null;
}

function buildProblemDiagnosis(question) {
  const evidence = extractErrorEvidence(question);
  if (!evidence) return null;
  const selected = evidence.matches.slice(0, 2);
  const facts = selected.map(item => item.matchedText ? item.fact + " Logdagi aniq qayd: “" + item.matchedText + "”." : item.fact);
  const meanings = selected.map(item => item.meaning);
  const hypotheses = [...new Set(selected.flatMap(item => item.hypotheses))].slice(0, 6);
  const checks = [...new Set(selected.flatMap(item => item.checks))].slice(0, 5);
  const avoid = [...new Set(selected.map(item => item.avoid))];
  const reply = [
    "Hozirgi log bo‘yicha eng to‘g‘ri xulosa:",
    "",
    "Aniq kuzatilgan fakt:",
    ...facts.map(item => "- " + item),
    "",
    "Bu nimani anglatadi:",
    ...meanings.map(item => "- " + item),
    "",
    "Hozircha faqat taxmin bo‘lgan sabablar:",
    ...hypotheses.map((item, index) => (index + 1) + ". " + item),
    "",
    "Aniq sababni topish uchun tekshiruv:",
    ...checks.map((item, index) => (index + 1) + ". " + item),
    "",
    "Hozircha aytish noto‘g‘ri bo‘ladi:",
    ...avoid.map(item => "- " + item),
    "",
    "Rahbarga beriladigan qisqa hisobot:",
    "“Jarayon logda qayd etilgan texnik xato sababli muvaffaqiyatli yakunlanmagan. Hozircha tasdiqlangan holat — " + facts.join(" ") + " Ildiz sabab aniqlanmagan; tegishli trace va resurs ko‘rsatkichlari tekshirilmoqda. Yuqoridagi ehtimoliy sabablar tekshiruv tugamaguncha taxmin hisoblanadi.”"
  ].join("\n");
  return {
    reply,
    mode: "native-evidence-separated-problem-diagnosis",
    reasoning: {
      method: "general-log-signature-diagnosis",
      answerable: true,
      grounded: true,
      confidence: "observed-error-class-only",
      observedErrorClasses: selected.map(item => item.id),
      facts,
      hypotheses,
      rootCauseConfirmed: false,
      webRequired: false
    }
  };
}

module.exports = { ERROR_PATTERNS, extractErrorEvidence, buildProblemDiagnosis };
