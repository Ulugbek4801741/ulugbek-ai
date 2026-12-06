# ULUGBEK AI — neyron modelni moslashtirish

Bu hujjatdagi skriptlar o‘qitish pipeline'ini tayyorlaydi; ular o‘z-o‘zidan model allaqachon o‘qitilganini anglatmaydi.

## Tez boshlash: Google Colab GPU

[Colab ishga tushirish yo‘riqnomasi](./COLAB_START_HERE.md) · [Notebook](./ULUGBEK_AI_COLAB_NEURAL_TRAINING.ipynb)

Notebook Qwen2.5-0.5B **base** modeliga LoRA continued-pretraining qiladi. GPU kerak. Dataset litsenziyasi, ichki manba huquqlari, maxfiylik va attribution tekshirilmaguncha ishga tushirmang. Notebook kichik korpusni rad etadi va checkpointlarni Google Drive’da saqlaydi.

## Ikki xil o‘qitish yo‘li

### 1. Continued pretraining — xom matndan til moslashtirish

- Model: `Qwen/Qwen2.5-0.5B` (base), immutable revision `060db64`.
- Skript: `training/prepare_corpus.py` va `training/continue_pretrain_lora.py`.
- Natija: LoRA adapter; foundation modelning to‘liq vaznlari emas.
- GPU zarur; CPU faqat diagnostika uchun.

### 2. Instruction tuning — savol-javob misollariga moslashtirish

- Model: `Qwen/Qwen2.5-0.5B-Instruct`.
- Skript: `training/train_lora.py`.
- Kirish: `training/data/uzbek-instructions.jsonl`, har qatorda `{"instruction":"...","input":"...","output":"..."}`.
- Faqat tekshirilgan yuqori sifatli misollarni ishlating; maxfiy ma’lumotlar, takrorlar va ruxsatsiz matnlar bo‘lmasin.

## Sinov va ishlab chiqarishga chiqarish

Adapter yaratildi degani u productionga tayyor degani emas. Held-out benchmark, base-vs-adapter taqqoslash, o‘zbek imlosi, fakt aniqligi, xavfsizlik, gallyutsinatsiya va kechikish sinovlari, checksum va administrator ko‘rigi shart.

Render Free — yengil API/RAG xosti; GPU o‘qitish serveri emas. Bepul Colab GPU mavjudligi va sessiya muddati kafolatlanmaydi. Hozirgi n-gram modulini zaxira sifatida saqlang. Neyron adapterni sinovdan va alohida tasdiqdan o‘tmaguncha production chatga ulamang.
