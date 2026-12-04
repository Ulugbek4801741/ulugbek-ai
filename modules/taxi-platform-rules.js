"use strict";

const STATUSES = Object.freeze(["searching", "accepted", "arrived", "in_progress", "completed", "cancelled"]);
const TRANSITIONS = Object.freeze({
  accepted: ["arrived", "cancelled"],
  arrived: ["in_progress", "cancelled"],
  in_progress: ["completed"]
});

function clean(value, max = 180) {
  return String(value ?? "").replace(/[<>]/g, "").trim().slice(0, max);
}
function normalizePhone(value) {
  return String(value ?? "").replace(/[^\d+]/g, "").slice(0, 20);
}
function validPhone(value) {
  return /^\+?[0-9]{9,15}$/.test(normalizePhone(value));
}
function validFare(value) {
  const amount = Number(value);
  return Number.isSafeInteger(amount) && amount >= 1000 && amount <= 5000000;
}
function validateRide(input = {}) {
  const ride = {
    passengerName: clean(input.passengerName, 80),
    passengerPhone: normalizePhone(input.passengerPhone),
    city: clean(input.city, 80),
    pickup: clean(input.pickup, 220),
    destination: clean(input.destination, 220),
    carClass: ["economy", "comfort", "business", "minivan"].includes(input.carClass) ? input.carClass : "economy",
    offeredFare: Number(input.offeredFare),
    scheduledAt: input.scheduledAt ? clean(input.scheduledAt, 40) : null,
    pickupLocation: input.pickupLocation && Number.isFinite(Number(input.pickupLocation.lat)) &&
      Number.isFinite(Number(input.pickupLocation.lng)) &&
      Math.abs(Number(input.pickupLocation.lat)) <= 90 && Math.abs(Number(input.pickupLocation.lng)) <= 180
      ? { lat: Number(input.pickupLocation.lat), lng: Number(input.pickupLocation.lng) } : null
  };
  const errors = [];
  if (ride.passengerName.length < 2) errors.push("Yo‘lovchi ismini kiriting.");
  if (!validPhone(ride.passengerPhone)) errors.push("Telefon raqami noto‘g‘ri.");
  if (ride.city.length < 2) errors.push("Shaharni kiriting.");
  if (ride.pickup.length < 3) errors.push("Qayerdan borishni kiriting.");
  if (ride.destination.length < 3) errors.push("Qayerga borishni kiriting.");
  if (ride.pickup.toLocaleLowerCase("uz") === ride.destination.toLocaleLowerCase("uz")) errors.push("Boshlanish va manzil bir xil bo‘lmasin.");
  if (!validFare(ride.offeredFare)) errors.push("Taklif narxi 1 000 dan 5 000 000 so‘mgacha bo‘lishi kerak.");
  if (ride.scheduledAt && Number.isNaN(Date.parse(ride.scheduledAt))) errors.push("Rejalashtirilgan vaqt noto‘g‘ri.");
  return { ride, errors };
}
function canTransition(from, to) {
  return Boolean(TRANSITIONS[from]?.includes(to));
}
function publicDriver(driver) {
  return {
    id: driver.id,
    name: driver.name,
    city: driver.city,
    car: driver.car,
    plate: driver.plate,
    carClass: driver.carClass,
    available: driver.available === true,
    verificationStatus: driver.verificationStatus || "self-declared-unverified",
    rating: Number(driver.rating || 5),
    completedRides: Number(driver.completedRides || 0)
  };
}
module.exports = { STATUSES, TRANSITIONS, clean, normalizePhone, validPhone, validFare, validateRide, canTransition, publicDriver };
