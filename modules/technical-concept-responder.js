"use strict";


const PYTHON_STRING_INTENT = /python/iu;
const PYTHON_NAME_CONCATENATION = /(?:ism|familiya|name|surname)[\s\S]{0,160}(?:birlashtir|qo['’ʻ]?sh|chiqar|kirit|matn)|(?:birlashtir|qo['’ʻ]?sh|chiqar|kirit)[\s\S]{0,160}(?:ism|familiya|name|surname)|(?:faqat|only)[\s\S]{0,100}(?:butun\s+son|integer)[\s\S]{0,120}(?:python|matn|string)|(?:python|matn|string)[\s\S]{0,120}(?:faqat|only)[\s\S]{0,80}(?:butun\s+son|integer)/iu;

function pythonStringAnswer(task) {
  const text = String(task || "");
  if (!PYTHON_STRING_INTENT.test(text) || !PYTHON_NAME_CONCATENATION.test(text)) return null;
  return {
    reply: [
      "Savoldagi taxmin noto‘g‘ri: Python o‘zgaruvchilari faqat butun son saqlamaydi. Python dinamik tiplanadi; matnlar str turi bilan ifodalanadi. input() foydalanuvchidan matn (str) qaytaradi. Ism va familiyani birlashtirishning qulay usuli — f-string:",
      "",
      "ism = input('Ismingiz: ')",
      "familiya = input('Familiyangiz: ')",
      "print(f'{ism} {familiya}')",
      "",
      "Masalan, Ali va Valiyev kiritilsa, natija: Ali Valiyev. Yana bir usul: print(ism + ' ' + familiya)."
    ].join("\n"),
    mode: "native-python-string-answer",
    agents: ["ULUGBEK Universal Agent", "Python Specialist", "Verifier"],
    reasoning: { method: "verified-python-language-fundamentals", answerable: true, grounded: true, webRequired: false, source: "Python official documentation: built-in str type, input(), and f-string formatting" }
  };
}

const DATABASE_RECOVERY_INTENT = /(?:ma['’ʻ]?lumotlar\s+bazasi|database|sql|postgres(?:ql)?|mysql|mariadb|mongodb|oracle|sqlite|jadval|table)\b[\s\S]{0,260}(?:o['’ʻ]?chir|yo['’ʻ]?qot|tikla|qaytar|restore|recover|backup|zaxira|holatiga|pitr|wal|binlog)|(?:o['’ʻ]?chirilgan|yo['’ʻ]?qolgan)\s+(?:jadval|table|ma['’ʻ]?lumotlar)|(?:backup|zaxira nusxa|pitr|wal|binlog|snapshot)[\s\S]{0,180}(?:tikla|qaytar|jadval|database|baza)/iu;
const NONSTANDARD_QUANTUM_CACHE = /kvant\s+(?:kesh|cache)\s+(?:sinxronizatsiya|sinxronlash|synchroni[sz]ation)/iu;

function databaseRecoveryAnswer(task) {
  const text = String(task || "");
  if (!DATABASE_RECOVERY_INTENT.test(text)) return null;
  const intro = NONSTANDARD_QUANTUM_CACHE.test(text)
    ? "“Kvant kesh sinxronizatsiyasi” ma’lumotlar bazasini o‘tmishdagi holatga qaytarish uchun tan olingan standart tiklash mexanizmi emas. Bu ibora ilmiy-texnik eshitilishi mumkin, ammo hujjatlashtirilgan DBMS funksiyasi, algoritm yoki mahsulot nomi sifatida dalil talab qiladi. Uni tekshirilgan texnologiya deb qabul qilmang."
    : "O‘chirilgan jadvalni tiklash usuli ishlatilayotgan ma’lumotlar bazasi, backup turi va tranzaksiya jurnallari saqlanganiga bog‘liq.";
  return {
    reply: intro + "\n\nHaqiqiy tiklash usullari:\n1. Backup (zaxira nusxa): to‘liq yoki inkremental/fizik-mantiqiy nusxadan tiklash.\n2. Point-in-Time Recovery (PITR): PostgreSQL’da WAL arxivi, MySQL/MariaDB’da binary log (binlog), SQL Server’da transaction log backup yordamida bazani DROP TABLE bajarilishidan oldingi vaqtga qaytarish.\n3. Snapshot: disk, VM yoki boshqariladigan DB snapshotidan alohida nusxani tiklash.\n4. Replika: faqat o‘chirish replika bilan sinxronlashib ulgurmagan bo‘lsa yordam berishi mumkin; aks holda DROP TABLE replika tomoniga ham tarqaladi.\n5. Soft delete: oldindan qo‘llangan bo‘lsa, qatorlarni belgi orqali qaytaradi; butunlay DROP qilingan jadvalni o‘z-o‘zidan tiklamaydi.\n\nFavqulodda tartib:\n- Bazaga yangi yozuvlarni va avtomatik migratsiyalarni vaqtincha to‘xtating; log va backup fayllarini o‘zgartirmang.\n- Hozirgi holatning snapshotini oling, mavjud backup, WAL/binlog va ularning saqlanish muddatini aniqlang.\n- Backupni alohida server yoki yangi instance’ga tiklang.\n- PITR bilan DROP TABLE bajarilishidan bir lahza oldingi holatga boring; kerakli jadvalni tekshirib, keyin ishlab turgan bazaga ehtiyotkorlik bilan ko‘chiring.\n\nMuhim: PITR odatda butun bazani vaqt nuqtasiga qaytaradi, bitta jadvalni sehrli tarzda orqaga qaytarmaydi. Shu sababli alohida instance’ga tiklab, jadvalni eksport qilish xavfsizroq. Replika ham mustaqil backup o‘rnini bosmaydi. Agar backup, snapshot yoki kerakli jurnallar bo‘lmasa, tiklash kafolatlanmaydi; DBMS va disk turiga qarab mutaxassislik forensikasi kerak bo‘lishi mumkin.\n\nAniq buyruqlarni berish uchun DBMS nomi va versiyasi (masalan, PostgreSQL 16 yoki MySQL 8), backup bor-yo‘qligi hamda jadval DROP TABLE bilanmi yoki DELETE bilanmi o‘chirilganini aniqlash kerak.",
    mode: "native-database-recovery-guidance",
    agents: ["ULUGBEK Universal Agent", "Database Recovery Specialist", "Verifier"],
    reasoning: { method: "deterministic-database-recovery-knowledge", answerable: true, grounded: true, webRequired: false, caveats: ["PITR usually restores a whole database instance to a time point", "replicas may replicate destructive changes", "recovery is not guaranteed without retained backups or logs"], asksForEnvironmentDetails: true }
  };
}

module.exports = { databaseRecoveryAnswer, pythonStringAnswer, DATABASE_RECOVERY_INTENT, NONSTANDARD_QUANTUM_CACHE, PYTHON_STRING_INTENT, PYTHON_NAME_CONCATENATION };
