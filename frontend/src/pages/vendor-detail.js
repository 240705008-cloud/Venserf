import { getCurrentProfile } from "../services/auth.js";
import { persistCartState, restoreCartState } from "../services/cart.js";
import { createChat } from "../ui/chat.js";
import { createVendorDialog } from "../ui/vendor-dialog.js";

const root = document.querySelector("#vendorDetailRoot");
const body = document.querySelector("#vendorDetailBody");
const backButton = document.querySelector("#backButton");
const toast = document.querySelector("#toast");

function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 2800);
}

function goBack() {
  let fromSameSite = false;
  try {
    fromSameSite = Boolean(document.referrer)
      && new URL(document.referrer).origin === window.location.origin;
  } catch {
    fromSameSite = false;
  }
  if (fromSameSite && window.history.length > 1) window.history.back();
  else window.location.href = "/#eventSearch";
}

backButton?.addEventListener("click", goBack);

const rawId = new URLSearchParams(window.location.search).get("id");
const vendorId = Number(rawId);

if (!Number.isSafeInteger(vendorId) || vendorId < 1) {
  body.innerHTML = '<p class="vendor-message vendor-error">Vendor tidak ditemukan. Silakan kembali ke katalog.</p>';
} else {
  let profile = null;
  try {
    profile = await getCurrentProfile();
  } catch (error) {
    console.warn("Profil tidak dapat dimuat:", error);
  }

  const chat = createChat(() => profile, (error) => showToast(error.message));
  const state = restoreCartState();

  const detail = createVendorDialog({
    root,
    getProfile: async () => profile,
    openChat: (options) => chat.openWithVendor(options),
    onError: (error) => showToast(error.message),
    onAddToCart: (vendor, service) => {
      const existing = state.items.find((item) => item.serviceId === service.id);
      if (existing) existing.quantity += 1;
      else state.items.push({
        serviceId: service.id,
        vendorId: vendor.id,
        vendorName: vendor.name,
        categoryId: vendor.category_id,
        categoryName: vendor.service_categories?.name ?? "Lainnya",
        serviceName: service.name,
        price: service.price,
        priceUnit: service.price_unit,
        minimumOrder: service.minimum_order,
        quantity: service.minimum_order,
      });
      const saved = persistCartState(state.items, state.vendorNotes);
      showToast(saved
        ? `${service.name} ditambahkan ke keranjang acara.`
        : "Layanan ditambahkan, tetapi keranjang tidak dapat disimpan di perangkat ini.");
    },
  });

  detail.open(vendorId);
}
