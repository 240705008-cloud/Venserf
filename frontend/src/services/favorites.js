export const FAVORITES_STORAGE_KEY = "venserf-favorite-vendors-v1";

export function restoreFavoriteVendorIds() {
  try {
    const saved = JSON.parse(localStorage.getItem(FAVORITES_STORAGE_KEY) ?? "[]");
    return new Set(Array.isArray(saved)
      ? saved.filter((id) => Number.isSafeInteger(id) && id > 0)
      : []);
  } catch (error) {
    console.error("Vendor tersimpan tidak dapat dibaca:", error);
    return new Set();
  }
}

export function persistFavoriteVendorIds(ids) {
  try {
    localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify([...ids]));
    return true;
  } catch (error) {
    console.error("Vendor tersimpan tidak dapat disimpan:", error);
    return false;
  }
}
