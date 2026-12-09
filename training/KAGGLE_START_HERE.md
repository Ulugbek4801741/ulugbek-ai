# ULUGBEK AI — Kaggle GPU orqali o‘qitish (Colab zaxira yo‘li)

Bu yo‘l Google Colab GPU band bo‘lsa yoki sessiya ochilmasa ishlatiladi. Kaggle GPU bepul bo‘lishi mumkin, lekin navbat va hisob kvotasi bor; 24/7 GPU kafolatlanmaydi.

## 1. Kaggle’da GPU muhitini ochish

1. https://www.kaggle.com/code sahifasiga kiring va akkauntga kiring.
2. New Notebook yarating.
3. Notebook sozlamalarida Accelerator → GPU ni tanlang.
4. Internet sozlamasini yoqing (GitHub va model/dataset yuklash uchun kerak).
5. Quyidagi kataklarni ketma-ket bajaring.

## 2. GPU borligini tekshirish

```python
import torch, os, platform
print("Python:", platform.python_version())
print("Torch:", torch.__version__)
print("CUDA available:", torch.cuda.is_available())
if torch.cuda.is_available():
    print("GPU:", torch.cuda.get_device_name(0))
    print("VRAM GB:", round(torch.cuda.get_device_properties(0).total_memory / 1024**3, 2))
```

Agar `CUDA available: False` chiqsa, treningni boshlamang. Notebook Accelerator sozlamasini tekshiring.

## 3. ULUGBEK AI kodini olish

```bash
!git clone --depth 1 --branch main https://github.com/Ulugbek4801741/ulugbek-ai.git /kaggle/working/ulugbek-ai
%cd /kaggle/working/ulugbek-ai
```

Kaggle’da PyTorch oldindan o‘rnatilgan bo‘lishi mumkin. Uni majburan qayta o‘rnatmaslik uchun qolgan paketlarni alohida o‘rnating:

```bash
!pip install -q "transformers>=4.46,<5" "datasets>=3,<4" "peft>=0.13" "accelerate>=1.0" "safetensors>=0.4"
```

## 4. Avval faqat tekshiruv

```bash
!python training/prepare_corpus.py --help
!python training/continue_pretrain_lora.py --help
```

Bu bosqichda hali katta dataset yoki treningni ishga tushirmang.

## 5. Treningga ruxsat berishdan oldin

- Dataset sahifasidagi litsenziya, manba huquqlari, maxfiylik shartlari va attributionni administrator tekshirishi shart.
- `--rights-cleared` avtomatik tekshiruv emas; u faqat administratorning huquqlar tekshirildi degan tasdig‘i.
- Huquqi noaniq ma’lumotlardan model o‘qitmang.
- Ushbu repo’dagi trening skripti Qwen2.5-0.5B base modeliga LoRA adapter tayyorlaydi. Bu noldan GPT yaratish yoki ChatGPT darajasiga tenglashtirish emas.

## 6. Natijani saqlash

Kaggle sessiyasi tugashi mumkin. Muhim natijalarni faqat vaqtinchalik sessiya ichida qoldirmang. Trening tugagach, adapter, manifest, checkpoint va test natijalarini ZIP qilib `/kaggle/working/` ichiga chiqaring va Kaggle notebook output’idan yuklab oling. Ikkinchi nusxasini Google Drive yoki boshqa xavfsiz joyda saqlang.

## 7. Productionga ulash sharti

GPU trening muvaffaqiyatli tugashi adapter productionga tayyor degani emas. Held-out o‘zbekcha benchmark, base model bilan taqqoslash, imlo/fakt/xavfsizlik sinovlari, checksum va administrator tasdig‘i kerak. Sinovdan o‘tmaguncha Render’dagi production chatga ulamang.

## Muhim

Kaggle — qo‘lda ishga tushiriladigan vaqtinchalik GPU muhiti. U Render o‘rniga 24/7 model API bo‘lib bermaydi. ULUGBEK AI’ning production manzili va Render xizmati bu jarayonda o‘zgartirilmaydi.
