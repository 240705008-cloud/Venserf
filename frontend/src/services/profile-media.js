// Cadangan URL media di perangkat. Dipakai saat kolom database belum tersedia
// sehingga foto yang baru diunggah tetap tampil untuk akun yang sedang login.
const AVATAR_KEY = "venserf:avatar:";
const LOGO_KEY = "venserf:vendor-logo:";

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Penyimpanan pribadi bisa diblokir browser; abaikan.
  }
}

export function getCachedAvatar(userId) {
  return userId ? read(`${AVATAR_KEY}${userId}`) : null;
}

export function cacheAvatar(userId, url) {
  if (userId) write(`${AVATAR_KEY}${userId}`, url);
}

export function getCachedVendorLogo(vendorId) {
  return vendorId ? read(`${LOGO_KEY}${vendorId}`) : null;
}

export function cacheVendorLogo(vendorId, url) {
  if (vendorId) write(`${LOGO_KEY}${vendorId}`, url);
}
