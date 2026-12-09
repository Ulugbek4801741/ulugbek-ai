"use strict";

function validateMarketplaceOrder(body = {}, product = {}) {
  const rawQuantity = body.quantity === undefined || body.quantity === null || body.quantity === "" ? 1 : Number(body.quantity);
  if (!Number.isSafeInteger(rawQuantity) || rawQuantity < 1 || rawQuantity > 99) {
    return { ok: false, code: "INVALID_QUANTITY", error: "Buyurtma miqdori 1 dan 99 gacha butun son bo‘lishi kerak." };
  }

  const unitPrice = Number(product.discountPrice || product.price);
  if (!Number.isSafeInteger(unitPrice) || unitPrice < 0) {
    return { ok: false, code: "INVALID_PRICE", error: "Mahsulot narxi noto‘g‘ri. Sotuvchi narxni tekshirishi kerak." };
  }

  const total = unitPrice * rawQuantity;
  if (!Number.isSafeInteger(total) || total > 100_000_000_000) {
    return { ok: false, code: "TOTAL_OUT_OF_RANGE", error: "Buyurtma umumiy summasi ruxsat etilgan chegaradan oshdi." };
  }

  if (product.stockQuantity !== undefined && product.stockQuantity !== null) {
    const stock = Number(product.stockQuantity);
    if (!Number.isSafeInteger(stock) || stock < 0) {
      return { ok: false, code: "INVALID_STOCK", error: "Mahsulot ombor qoldig‘i noto‘g‘ri. Sotuvchi qoldiqni yangilashi kerak." };
    }
    if (stock === 0 || rawQuantity > stock) {
      return { ok: false, code: "INSUFFICIENT_STOCK", error: stock === 0
        ? "Mahsulot hozir omborda qolmagan."
        : "Omborda so‘ralgan miqdor yetarli emas. Mavjud soni: " + stock + "." };
    }
  }

  const availableColors = Array.isArray(product.colors) ? product.colors : [];
  const availableSizes = Array.isArray(product.sizes) ? product.sizes : [];
  const selectedColor = String(body.selectedColor ?? "").trim().slice(0, 40);
  const selectedSize = String(body.selectedSize ?? "").trim().slice(0, 40);
  if (availableColors.length && !availableColors.includes(selectedColor)) {
    return { ok: false, code: "INVALID_COLOR", error: "Mahsulot uchun mavjud ranglardan birini tanlang." };
  }
  if (availableSizes.length && !availableSizes.includes(selectedSize)) {
    return { ok: false, code: "INVALID_SIZE", error: "Mahsulot uchun mavjud o‘lchamlardan birini tanlang." };
  }

  return { ok: true, quantity: rawQuantity, unitPrice, total, selectedColor, selectedSize };
}

module.exports = { validateMarketplaceOrder };
