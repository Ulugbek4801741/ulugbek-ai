# ULUGBEK AI — Colab’da o‘zbekcha neyron modelni o‘qitish

## Tasdiqlangan boshlang‘ich dataset

- Dataset: `islomov/rubai-text-s60m`
- Dataset versiyasi: `c22e1c8dc1b54b384e277daf441860d1c4d965d6` (parquet fayllari joylangan immutable commit)
- Dataset kartasidagi hajm: 1,140,910 qator, taxminan 59.75M token.
- Litsenziya: CC BY 4.0.
- Maydonlar: `question` + `text`; ular birgalikda “Savol: … Javob: …” formatida tayyorlanadi.
- Attribution: Islomov, *Uzbek Informative Text Dataset* (2025), https://huggingface.co/datasets/islomov/rubai-text-s60m. Hosila nusxada normalizatsiya, takrorlarni chiqarish, email/telefon andozalarini niqoblash va train/validation bo‘linishi bajariladi.

Dataset kartasida matnlar sintetik knowledge-distillation orqali yaratilgani aytiladi. CC BY 4.0 belgisi dataset muallifi bergan litsenziya ma’lumotidir; bu huquqiy maslahat yoki har bir manba bo‘yicha mustaqil audit emas. Attributionni saqlang va o‘zgartirishlarni ko‘rsating.

## Ishga tushirish

1. [Google Colab notebook’ini oching](https://colab.research.google.com/github/Ulugbek4801741/ulugbek-ai/blob/main/training/ULUGBEK_AI_COLAB_NEURAL_TRAINING.ipynb).
2. Runtime → Change runtime type → T4 GPU tanlang (mavjud bo‘lsa).
3. Notebook kataklarini yuqoridan pastga bajaring. Google Drive’da korpus, model cache va checkpointlar saqlanadi.
4. Dataset 1,140,910 qator bo‘yicha oqimda o‘qiladi; faqat `question` va `text` maydonlari modelga beriladi.
5. 100,000 train hujjati, 5,000 validation hujjati va 10 million belgi minimumidan kam bo‘lsa, notebook treningni to‘xtatadi.
6. O‘qitish 500 bosqichdan boshlanadi; har 50 bosqichda checkpoint saqlanadi. Sessiya uzilsa, notebook qayta bajarilib oxirgi checkpointdan davom ettiriladi.

## Natija nimani anglatadi?

Bu Qwen2.5-0.5B **base** modeliga LoRA continued-pretraining adapteridir. Bu modelni noldan yaratish ham, ChatGPT darajasiga olib chiqish ham emas. Keyingi bosqich — alohida, tekshirilgan o‘zbekcha savol-javob instruction-tuning va held-out benchmark.

Render Free GPU o‘qitish serveri emas. Bepul Colab GPU va sessiya muddati kafolatlanmaydi. Notebook ichidagi ishlar foydalanuvchi Colab’da sessiyani boshlagandan keyin ishlaydi; u tashqaridan 24/7 GPU sessiyasini avtomatik ocholmaydi.

**Production release gate:** adapter, manifest va checksum tekshiruvi; base-model bilan bir xil held-out testda taqqoslash; o‘zbekcha imlo, fakt aniqligi, xavfsizlik va kechikish sinovlari; alohida administrator tasdig‘i. Shular tugamaguncha production chatdagi `neuralWeightsTrained` flagini yoqmang. N-gram modul zaxira sifatida qoladi.
