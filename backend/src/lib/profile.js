import { ApiError } from "./supabase.js";

function requireProfileText(value, label, maxLength) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw new ApiError(400, `${label} wajib diisi dan maksimal ${maxLength} karakter.`);
  }
  return value.trim();
}

function optionalProfileText(value, label, maxLength) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > maxLength) {
    throw new ApiError(400, `${label} maksimal ${maxLength} karakter.`);
  }
  return value.trim() || null;
}

export function validateProfile(input) {
  const username = requireProfileText(input.username, "Username", 30).toLowerCase();
  if (!/^[a-z0-9_]{3,30}$/.test(username)) {
    throw new ApiError(400, "Username harus 3–30 karakter, hanya huruf, angka, atau garis bawah.");
  }
  return {
    username,
    full_name: requireProfileText(input.full_name, "Nama lengkap", 120),
    phone: optionalProfileText(input.phone, "Nomor telepon", 40),
    address: optionalProfileText(input.address, "Alamat", 240),
    bio: optionalProfileText(input.bio, "Bio", 500),
  };
}
