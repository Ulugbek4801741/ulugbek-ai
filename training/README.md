# ULUGBEK AI — neyron modelni moslashtirish

Bu hujjatdagi skriptlar o‘qitish pipeline'ini tayyorlaydi; ular o‘z-o‘zidan model allaqachon o‘qitilganini anglatmaydi.

## Tasdiqlangan boshlang‘ich o‘zbekcha korpus

- Dataset: `islomov/rubai-text-s60m`
- Immutable dataset revision: `c22e1c8dc1b54b384e277daf441860d1c4d965d6`
- Dataset kartasidagi ko‘rsatkich: 1,140,910 qator, taxminan 59.75M token.
- Litsenziya: CC BY 4.0; attribution va o‘zgartirish qaydi saqlanadi.
- O‘qitish matni: `question` va `text` maydonlari birgalikda.
- Manba: https://huggingface.co/datasets/islomov/rubai-text-s60m

Dataset kartasida matnlar sintetik knowledge-distillation orqali yaratilgani aytiladi. Litsenziya ma’lumoti dataset muallifi tomonidan e’lon qilingan; bu mustaqil huquqiy audit emas. Tafsilotlar va attribution uchun [Colab yo‘riqnomasi](./COLAB_START_HERE.md)ga qarang.

## Tez boshlash: Google Colab GPU

[Colab ishga tushirish yo‘riqnomasi](./COLAB_START_HERE.md) · [Tayyor notebook](./ULUGBEK_AI_COLAB_NEURAL_TRAINING.ipynb)

Notebook datasetni immutable revision’dan oqimda yuklaydi, savol-javob maydonlarini birlashtiradi, PII andozalarini niqoblaydi, takrorlarni chiqaradi, train/validation ajratadi va Qwen2.5-0.5B **base** modeliga LoRA continued-pretraining bajaradi. Google Drive’da checkpoint saqlanadi va uzilgan sessiyadan davom ettirish mumkin.

## Ikki xil o‘qitish yo‘li

### 1. Continued pretraining — matndan til moslashtirish

- Model: `Qwen/Qwen2.5-0.5B` (base), immutable revision `060db64`.
- Skript: `training/prepare_corpus.py` va `training/continue_pretrain_lora.py`.
- Natija: LoRA adapter; foundation modelning to‘liq vaznlari emas.
- GPU zarur; CPU faqat diagnostika uchun.

### 2. Instruction tuning — savol-javob misollariga moslashtirish

- Model: `Qwen/Qwen2.5-0.5B-Instruct`.
- Skript: `training/train_lora.py`.
- Kirish: `training/data/uzbek-instructions.jsonl`, har qatorda `{"instruction":"...","input":"...","output":"..."}`.
- Faqat tekshirilgan yuqori sifatli misollarni ishlating; maxfiy ma’lumotlar, takrorlar va ruxsatsiz matnlar bo‘lmasin.

## Sinov va productionga chiqarish

Adapter yaratildi degani u productionga tayyor degani emas. Held-out benchmark, base-vs-adapter taqqoslash, o‘zbek imlosi, fakt aniqligi, xavfsizlik, gallyutsinatsiya va kechikish sinovlari, checksum va administrator ko‘rigi shart.

Render Free — yengil API/RAG xosti; GPU o‘qitish serveri emas. Bepul Colab GPU mavjudligi va sessiya muddati kafolatlanmaydi. Hozirgi n-gram modulini zaxira sifatida saqlang. Neyron adapterni sinovdan va alohida tasdiqdan o‘tmaguncha production chatga ulamang.
