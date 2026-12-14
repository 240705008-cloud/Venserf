export const CART_STORAGE_KEY = "venserf-cart-v1";

function isPositiveInteger(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function normalizeItem(item) {
  if (!item || !isPositiveInteger(item.serviceId) || !isPositiveInteger(item.vendorId)) return null;
  if (!isPositiveInteger(item.categoryId) || typeof item.categoryName !== "string") return null;
  if (typeof item.vendorName !== "string" || typeof item.serviceName !== "string") return null;
  if (!Number.isFinite(item.price) || item.price < 0 || typeof item.priceUnit !== "string") return null;
  if (!isPositiveInteger(item.minimumOrder) || !isPositiveInteger(item.quantity)) return null;
  if (item.quantity < item.minimumOrder) return null;

  return {
    serviceId: item.serviceId,
    vendorId: item.vendorId,
    vendorName: item.vendorName,
    categoryId: item.categoryId,
    categoryName: item.categoryName,
    serviceName: item.serviceName,
    price: item.price,
    priceUnit: item.priceUnit,
    minimumOrder: item.minimumOrder,
    quantity: item.quantity,
    slotId: isPositiveInteger(item.slotId) ? item.slotId : null,
  };
}

export function restoreCartState() {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? "{}");
    const source = Array.isArray(saved) ? { items: saved, vendorNotes: {} } : saved;
    const items = Array.isArray(source.items)
      ? source.items.map(normalizeItem).filter(Boolean)
      : [];
    const vendorNotes = source.vendorNotes && typeof source.vendorNotes === "object"
      ? Object.fromEntries(
          Object.entries(source.vendorNotes)
            .filter(([vendorId, note]) => isPositiveInteger(Number(vendorId)) && typeof note === "string")
            .map(([vendorId, note]) => [vendorId, note.slice(0, 500)]),
        )
      : {};
    return { items, vendorNotes };
  } catch (error) {
    console.error("Keranjang tersimpan tidak dapat dibaca:", error);
    return { items: [], vendorNotes: {} };
  }
}

export function persistCartState(items, vendorNotes) {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items, vendorNotes }));
    return true;
  } catch (error) {
    console.error("Keranjang tidak dapat disimpan:", error);
    return false;
  }
}

export function getCartCount(items) {
  return items.reduce((total, item) => total + item.quantity, 0);
}

export function getCartTotals(items) {
  const categoryTotals = new Map();
  const vendorTotals = new Map();
  let grandTotal = 0;

  for (const item of items) {
    const subtotal = item.price * item.quantity;
    grandTotal += subtotal;
    categoryTotals.set(
      item.categoryId,
      (categoryTotals.get(item.categoryId) ?? 0) + subtotal,
    );
    vendorTotals.set(
      item.vendorId,
      (vendorTotals.get(item.vendorId) ?? 0) + subtotal,
    );
  }

  return { categoryTotals, vendorTotals, grandTotal };
}
