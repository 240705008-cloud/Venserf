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

// Avatar opsional: null/'' dinormalisasi menjadi null. Selain URL http/https,
// data URL gambar kecil diterima untuk projek yang belum punya bucket Storage.
const INLINE_IMAGE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=\s]+$/i;

export function optionalAvatarUrl(value) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.length > 180_000) {
    throw new ApiError(400, "URL avatar maksimal 180000 karakter.");
  }
  const url = value.trim();
  if (INLINE_IMAGE.test(url)) return url.replace(/\s/g, "");
  if (!/^https?:\/\/\S+$/i.test(url)) {
    throw new ApiError(400, "URL avatar harus http/https atau data gambar.");
  }
  return url;
}

export function validateProfile(input) {
  const username = requireProfileText(input.username, "Username", 30).toLowerCase();
  if (!/^[a-z0-9_]{3,30}$/.test(username)) {
    throw new ApiError(400, "Username harus 3–30 karakter, hanya huruf, angka, atau garis bawah.");
  }
  const profile = {
    username,
    full_name: requireProfileText(input.full_name, "Nama lengkap", 120),
    phone: optionalProfileText(input.phone, "Nomor telepon", 40),
    address: optionalProfileText(input.address, "Alamat", 240),
    bio: optionalProfileText(input.bio, "Bio", 500),
  };
  // Hanya sertakan avatar_url bila dikirim klien agar klien lama tetap kompatibel.
  if (Object.prototype.hasOwnProperty.call(input, "avatar_url")) {
    profile.avatar_url = optionalAvatarUrl(input.avatar_url);
  }
  return profile;
}
