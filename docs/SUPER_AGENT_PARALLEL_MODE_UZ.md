# ULUGBEK AI — Super Agent parallel chat

## Maqsad

Bitta ULUGBEK Universal Agent foydalanuvchi bilan yagona koordinator sifatida gaplashadi. Murakkab topshiriqni esa ko‘pi bilan ikkita mustaqil mutaxassisga parallel uzatadi. Ularning natijasi birlashtiriladi va mavjud sifat nazorati bosqichidan o‘tkaziladi.

## Ishlash tartibi

1. Chat xabarining maqsadi va xavf darajasi aniqlanadi.
2. Vazifa turiga mos mutaxassislar tanlanadi: masalan, dasturchi + QA, tadqiqotchi + tekshiruvchi, huquqiy mutaxassis + tadqiqotchi.
3. Har bir agent bir xil foydalanuvchi vazifasi va cheklangan dalillar to‘plami bilan alohida thread ichida ishlaydi.
4. Agentlar natijalari bosh koordinator tomonidan sintez qilinadi.
5. Mavjud quality gate natijani baholaydi. Kodni bajarish/test qilish isboti bo‘lmasa, kod bajarildi yoki sinovdan o‘tdi deb ko‘rsatilmaydi.
6. Chat javobida ishlagan agentlar, muvaffaqiyatli tugaganlar soni va sifat tekshiruvi holati qaytariladi.

## Resurs cheklovlari

- Agentlar soni uchun mavjud yuqori chegara: 1000 ta vaqtinchalik agent yozuvi.
- Bir topshiriqda ko‘pi bilan 2 mutaxassis.
- Bitta server jarayonida ko‘pi bilan 2 mutaxassis model chaqiruvi bir vaqtda.
- Barcha mutaxassislar bitta sozlangan model provayderidan foydalanadi; har agent uchun alohida model yoki alohida server yo‘q.
- Parallel chat faqat haqiqiy model provayderi sozlanganida ishga tushadi. Model sozlanmaganida native bitta-agent fallback ishlaydi va tizim parallel bajarildi deb da’vo qilmaydi.
- `ULUGBEK_PARALLEL_CHAT_ENABLED=false` orqali parallel chatni vaqtincha o‘chirish mumkin.

## Xavfsizlik chegaralari

- Mutaxassis agentlar shell/terminal yoki repository yozish huquqiga ega emas.
- Tashqi tizimdagi yozish, nashr, xarid, pul o‘tkazish va production deploy amallari avtomatik yoqilmaydi.
- Internet sahifalari, foydalanuvchi fayllari va boshqa agent javoblari ishonchsiz ma’lumot sifatida ko‘riladi.
- Agent javobi test yoki deploy dalili o‘rnini bosa olmaydi.

## Holatni tekshirish

- `GET /api/ai/status`: koordinator, model va parallel chat tayyorligi.
- `GET /api/health`: server health, agent fleet va parallel chat tayyorligi.
- Chat javobidagi `agentFleet`: haqiqiy ishga tushgan agentlar, rollar, davomiylik va quality gate.

`ready=false` bo‘lsa, avval model provider konfiguratsiyasini tekshirish kerak. API kaliti yoki server sirlarini chat javobida ko‘rsatmaslik kerak.
