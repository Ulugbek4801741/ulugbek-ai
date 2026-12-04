# ULUGBEK AI Taksi — raqobatchilar tahlili va MVP

## O‘rganilgan 10 ta platforma

Bu ro‘yxat global mashhurlik bo‘yicha rasmiy reyting emas. O‘zbekiston bozori bilan aloqadorligi, xizmat oqimi va mahsulot funksiyalari bo‘yicha tanlangan.

| Platforma | Rasmiy sahifa | O‘rganilgan jihatlar |
|---|---|---|
| Yandex Go | https://go.yandex/en_uz/ | Manzil kiritish, safar narxi va taxminiy vaqtni oldindan ko‘rsatish, naqd to‘lov, yetkazib berish |
| MyTaxi | https://mytaxi.uz/ ; https://drivers.mytaxi.uz/ | Ekonom/Komfort/Premium tariflari, haydovchi ro‘yxati, daromad kalkulyatori, onlayn ulanish va buyurtma boshqaruvi |
| Uklon | https://uz.uklon.eu/ ; https://apps.apple.com/uz/app/uklon-more-than-a-taxi/id654646098 | Avtomobil toifalari, saqlangan manzillar, lokatsiya ulashish, haydovchi buyurtmalari va daromad statistikasi |
| inDrive | https://indrive.com/fair-services | Yo‘lovchi narx taklif qiladi, haydovchi qabul qiladi yoki qarshi narx yuboradi; yo‘lovchi narx, reyting va kelish vaqtiga qarab tanlaydi |
| Maxim | https://taximaxim.com/uz/en/app/ | Oldindan narx, rejalashtirilgan buyurtma, xaritada haydovchi joylashuvi, buyurtma shablonlari, haydovchi uchun buyurtma filtrlari |
| Uber | https://www.uber.com/ | Oldindan hisoblangan narx, GPS safar yozuvi, safarni yaqinlar bilan ulashish va ikki tomonlama reyting |
| Bolt | https://bolt.eu/en/rides/ | Oldindan buyurtma, avtomobil toifalari, oldindan narx, pickup kodi, favqulodda yordam, lokatsiya ulashish |
| Grab | https://www.grab.com/ | Soddalashtirilgan buyurtma oqimi, xavfsizlik markazi, haydovchi selfie tekshiruvi, haydovchi uchun talab xaritasi |
| Careem | https://www.careem.com/ ; https://help.careem.com/hc/en-us/articles/1500010067702-What-are-Rides | Bir necha avtomobil varianti, keyingi vaqtga rejalashtirish, olib ketish/tushirish ko‘rsatmalari va safardan keyingi reyting |
| DiDi | https://web.didiglobal.com/ | Safarni ulashish, favqulodda aloqa, oila/yaqinlar nazorati va safar xavfsizligi markazi |

## O‘zbekistonga mos mahsulot qarorlari

1. Yo‘lovchi: qayerdan/qayerga, shahar, avtomobil turi, narx taklifi, telefon, safar vaqti.
2. Haydovchi: profil, avtomobil, davlat raqami, litsenziya kartasi ma’lumoti, onlayn/oflayn holat.
3. Narx kelishuvi: haydovchi qarshi narx yuboradi; yo‘lovchi taklifni tanlaydi.
4. Buyurtma holatlari: qidirilmoqda → haydovchi tanlandi → yetib keldi → safar boshlandi → yakunlandi.
5. Xavfsizlik: shaxsiy tokenlar, haydovchi hujjatlari tekshirilmaganini aniq ko‘rsatish, yo‘lovchi va haydovchi uchun alohida kirish kaliti.
6. Xarita: yo‘lovchi joylashuvini faqat ruxsat berganida olish; xarita tashqi OpenStreetMap havolasi orqali ochiladi.

## O‘zbekiston bo‘yicha muhim talab

Uklon’ning O‘zbekiston uchun hamkor shartlarida haydovchi ro‘yxatdan o‘tishi, o‘zini o‘zi band qilgan maqomi va amaldagi yo‘nalishli taksi litsenziya kartasi shartlari ko‘rsatilgan. ULUGBEK AI MVP bu hujjatlarni davlat bazalarida mustaqil tasdiqlamaydi. Shu sababli profil “o‘zi bildirgan, tekshirilmagan” deb belgilanadi; haqiqiy tijoriy qatnovdan oldin operator hujjatlarni qo‘lda tekshirishi va platformaning mahalliy ruxsat/ro‘yxatdan o‘tish talablarini bajarishi zarur.

## Hozirgi MVP doirasi

- Yo‘lovchi buyurtma yuborishi.
- Haydovchi ro‘yxatdan o‘tishi va onlayn bo‘lishi.
- Haydovchilar ochiq buyurtmalarni ko‘rishi.
- Haydovchi narx taklif qilishi.
- Yo‘lovchi taklifni qabul qilishi.
- Safar holatini bosqichma-bosqich yangilash.
- PostgreSQL mavjud bo‘lsa doimiy saqlash; aks holda server fayl tizimi zaxira rejimi.

## Hozircha mavjud bo‘lmagan imkoniyatlar

- SMS/OTP telefon tasdiqlashi.
- Davlat reyestrlari orqali haydovchi/litsenziya tekshiruvi.
- Real vaqt xarita kuzatuvi va marshrut masofasini avtomatik hisoblash.
- Click/Payme/Uzum yoki bank karta to‘lovi.
- Avtomatik tarif kalkulyatori, promo-kodlar, bonus va komissiya.
- Favqulodda xizmatlar bilan rasmiy integratsiya.

Bu MVP ishlab turgan buyurtma oqimini beradi, lekin to‘liq litsenziyalangan taksi agregatori yoki jonli GPS-dispatch tizimi deb taqdim etilmaydi.

## Manbalar
- Yandex Go: https://go.yandex/en_uz/
- MyTaxi: https://mytaxi.uz/ ; https://drivers.mytaxi.uz/plans
- Uklon: https://uz.uklon.eu/en/user-agreement-en/public-offer-for-partner/
- inDrive: https://indrive.com/en-ro/help/passengers/how-to-use-the-indrive-app
- Maxim: https://taximaxim.com/uz/en/app/
- Uber: https://www.uber.com/in/en/ride/how-it-works/upfront-pricing/
- Bolt: https://bolt.eu/en/rides/ ; https://bolt.eu/en/rides/safety/
- Grab: https://www.grab.com/sg/driver/resource/app/
- Careem: https://help.careem.com/hc/en-us/articles/1500010067702-What-are-Rides
- DiDi: https://img-ys011.didistatic.com/static/didiglobal_gift/2024sustainabilityReport-En.pdf
