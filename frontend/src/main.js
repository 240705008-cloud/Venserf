import { getCurrentProfile } from "./services/auth.js";
import {
  createBooking,
  createRfq,
  getSlotsForDate,
} from "./services/marketplace.js";
import {
  getServiceCategories,
  getVendorCatalog,
} from "./services/vendors.js";

const searchForm = document.querySelector("#eventSearch");
const toast = document.querySelector("#toast");
const menuButton = document.querySelector("#menuButton");
const navLinks = document.querySelector(".nav-links");
const vendorGrid = document.querySelector("#vendorGrid");
const bookingDialog = document.querySelector("#bookingDialog");
const bookingForm = document.querySelector("#bookingForm");
const bookingItems = document.querySelector("#bookingItems");
const bookingTotal = document.querySelector("#bookingTotal");
const rfqDialog = document.querySelector("#rfqDialog");
const rfqForm = document.querySelector("#rfqForm");
const CART_STORAGE_KEY = "venserf-cart-v1";
let vendors = [];
let cart = restoreCart();
let bookingSlots = [];
let profile = null;

function restoreCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? "[]");
    if (!Array.isArray(saved)) throw new TypeError("Format keranjang tidak valid.");
    return saved.filter((item) =>
      item
      && Number.isSafeInteger(item.serviceId)
      && typeof item.vendorName === "string"
      && typeof item.serviceName === "string"
      && Number.isFinite(item.price)
      && typeof item.priceUnit === "string"
      && Number.isSafeInteger(item.minimumOrder)
      && item.minimumOrder > 0
      && Number.isSafeInteger(item.quantity)
      && item.quantity >= item.minimumOrder);
  } catch (error) {
    console.error("Keranjang tersimpan tidak dapat dibaca:", error);
    return [];
  }
}

function persistCart() {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    return true;
  } catch (error) {
    console.error("Keranjang tidak dapat disimpan:", error);
    return false;
  }
}

const showToast = (message) => {
  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 2800);
};

function formatPrice(price) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(price);
}

function addText(parent, tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  parent.append(element);
  return element;
}

function updateCartCount() {
  const quantity = cart.reduce((total, item) => total + item.quantity, 0);
  document.querySelector("#cartCount").textContent = String(quantity);
  document.querySelector("#openCart").setAttribute(
    "aria-label",
    `Buka keranjang, ${quantity} unit`,
  );
}

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addToCart(vendor, service) {
  const existing = cart.find((item) => item.serviceId === service.id);
  if (existing) existing.quantity += 1;
  else cart.push({
    serviceId: service.id,
    vendorName: vendor.name,
    serviceName: service.name,
    price: service.price,
    priceUnit: service.price_unit,
    minimumOrder: service.minimum_order,
    quantity: service.minimum_order,
  });
  const saved = persistCart();
  updateCartCount();
  showToast(saved
    ? `${service.name} ditambahkan ke keranjang acara.`
    : "Layanan ditambahkan, tetapi keranjang tidak dapat disimpan di perangkat ini.");
}

function renderVendors(items) {
  vendorGrid.replaceChildren();

  if (!items.length) {
    addText(vendorGrid, "p", "vendor-message", "Belum ada vendor yang cocok. Coba ubah kategori, tanggal, atau lokasi.");
    return;
  }

  for (const vendor of items) {
    const card = document.createElement("article");
    card.className = "vendor-card";
    const imageArea = document.createElement("div");
    imageArea.className = "vendor-image";
    const imageUrl = vendor.services.find((service) => service.image_url)?.image_url;

    if (imageUrl) {
      const image = document.createElement("img");
      image.src = imageUrl;
      image.alt = vendor.name;
      imageArea.append(image);
    } else {
      addText(imageArea, "div", "vendor-placeholder", vendor.name.slice(0, 1).toUpperCase());
    }

    if (vendor.is_verified) addText(imageArea, "span", "verified", "✓ Terverifikasi");
    card.append(imageArea);
    const info = document.createElement("div");
    info.className = "vendor-info";
    addText(info, "span", "vendor-category", vendor.service_categories?.name ?? "VENDOR");
    addText(info, "h3", "", vendor.name);
    addText(info, "p", "vendor-location", vendor.location);

    const ratingValues = vendor.reviews.map((review) => review.rating);
    const average = ratingValues.length
      ? ratingValues.reduce((sum, rating) => sum + rating, 0) / ratingValues.length
      : null;
    const rating = document.createElement("div");
    rating.className = "rating";
    addText(rating, "b", "", average === null ? "Belum ada ulasan" : `★ ${average.toFixed(1)}`);
    if (average !== null) addText(rating, "span", "", `(${ratingValues.length} ulasan)`);
    info.append(rating);

    const serviceList = document.createElement("div");
    serviceList.className = "service-list";
    for (const service of vendor.services) {
      const serviceRow = document.createElement("div");
      serviceRow.className = "service-row";
      const serviceInfo = document.createElement("div");
      addText(serviceInfo, "strong", "", service.name);
      addText(serviceInfo, "span", "service-price", `${formatPrice(service.price)} / ${service.price_unit}`);
      serviceRow.append(serviceInfo);
      const addButton = document.createElement("button");
      addButton.type = "button";
      addButton.className = "service-add";
      addButton.textContent = "Tambah";
      addButton.addEventListener("click", () => addToCart(vendor, service));
      serviceRow.append(addButton);
      serviceList.append(serviceRow);
    }
    info.append(serviceList);
    card.append(info);
    vendorGrid.append(card);
  }
}

async function filterVendors() {
  const need = document.querySelector("#needInput").value.trim().toLocaleLowerCase("id");
  const location = document.querySelector("#locationInput").value.trim().toLocaleLowerCase("id");
  const date = document.querySelector("#dateInput").value;
  let availableServiceIds = null;

  if (date) {
    try {
      const serviceIds = vendors.flatMap((vendor) => vendor.services.map((service) => service.id));
      const slots = await getSlotsForDate(serviceIds, date);
      availableServiceIds = new Set(slots.map((slot) => slot.service_id));
    } catch (error) {
      showToast(`Gagal memeriksa jadwal: ${error.message}`);
      return null;
    }
  }

  const filtered = vendors.map((vendor) => {
    const category = vendor.service_categories?.name ?? "";
    const matchesLocation = !location || vendor.location.toLocaleLowerCase("id").includes(location);
    const matchingServices = vendor.services.filter((service) => {
      const matchesNeed = !need
        || `${vendor.name} ${category} ${service.name}`.toLocaleLowerCase("id").includes(need);
      const matchesAvailability = !availableServiceIds || availableServiceIds.has(service.id);
      return matchesNeed && matchesAvailability;
    });
    return { ...vendor, services: matchingServices, matchesLocation };
  }).filter((vendor) => vendor.matchesLocation && vendor.services.length > 0);

  renderVendors(filtered);
  return filtered.length;
}

async function loadVendors() {
  try {
    vendors = await getVendorCatalog();
    renderVendors(vendors);
  } catch (error) {
    console.error("Gagal memuat katalog vendor:", error);
    vendorGrid.replaceChildren();
    addText(vendorGrid, "p", "vendor-message vendor-error", `Gagal memuat katalog: ${error.message}`);
  }
}

async function refreshProfile() {
  try {
    profile = await getCurrentProfile();
  } catch (error) {
    if (!error.message.includes("Supabase belum dikonfigurasi")) {
      console.error("Gagal memuat profil:", error);
    }
  }

  if (profile) {
    document.querySelector("#signInLink").hidden = true;
    document.querySelector("#signUpLink").textContent = "Akun";
    document.querySelector("#signUpLink").href = "/account.html";
    if (profile.role === "vendor") document.querySelector("#vendorPortalLink").hidden = false;
  }
}

function formatDateTime(value) {
  return new Date(value).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

async function refreshBookingSlots() {
  const date = bookingForm.elements.event_date.value;
  const serviceIds = cart.map((item) => item.serviceId);
  const status = document.querySelector("#bookingStatus");
  bookingItems.replaceChildren();
  bookingTotal.textContent = cart.length
    ? `Perkiraan total: ${formatPrice(cart.reduce((total, item) => total + item.price * item.quantity, 0))}`
    : "";
  const submitButton = bookingForm.querySelector('button[type="submit"]');
  if (!cart.length) {
    status.textContent = "Keranjang masih kosong. Tambahkan layanan dari katalog.";
    submitButton.disabled = true;
    return;
  }
  if (!date) {
    status.textContent = "Pilih tanggal acara untuk memeriksa ketersediaan.";
    submitButton.disabled = true;
    return;
  }

  try {
    bookingSlots = await getSlotsForDate(serviceIds, date);
    let everyServiceHasSlot = true;
    for (const item of cart) {
      const row = document.createElement("div");
      row.className = "cart-row";
      const label = document.createElement("label");
      const description = document.createElement("span");
      description.textContent = `${item.serviceName} · ${item.vendorName}`;
      const quantity = document.createElement("input");
      quantity.type = "number";
      quantity.min = String(item.minimumOrder);
      quantity.value = String(item.quantity);
      quantity.className = "cart-quantity";
      quantity.setAttribute("aria-label", `Jumlah ${item.serviceName}`);
      quantity.addEventListener("change", () => {
        item.quantity = Math.max(item.minimumOrder, Number(quantity.value) || item.minimumOrder);
        quantity.value = String(item.quantity);
        persistCart();
        updateCartCount();
        bookingTotal.textContent = `Perkiraan total: ${formatPrice(cart.reduce((total, cartItem) => total + cartItem.price * cartItem.quantity, 0))}`;
      });
      label.append(description, quantity);
      const slotSelect = document.createElement("select");
      slotSelect.dataset.serviceId = String(item.serviceId);
      slotSelect.required = true;
      slotSelect.setAttribute("aria-label", `Pilih jadwal untuk ${item.serviceName}`);
      const options = bookingSlots.filter((slot) => slot.service_id === item.serviceId);
      if (!options.length) everyServiceHasSlot = false;
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = options.length ? "Pilih slot tersedia" : "Tidak ada slot tersedia di tanggal ini";
      slotSelect.append(placeholder);
      for (const slot of options) {
        const option = document.createElement("option");
        option.value = slot.id;
        option.textContent = `${formatDateTime(slot.start_at)}–${formatDateTime(slot.end_at)}`;
        slotSelect.append(option);
      }
      label.append(slotSelect);
      row.append(label);
      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "cart-remove";
      removeButton.textContent = "Hapus";
      removeButton.setAttribute("aria-label", `Hapus ${item.serviceName} dari keranjang`);
      removeButton.addEventListener("click", async () => {
        cart = cart.filter((cartItem) => cartItem.serviceId !== item.serviceId);
        persistCart();
        updateCartCount();
        await refreshBookingSlots();
        if (!cart.length) bookingDialog.close();
      });
      row.append(removeButton);
      bookingItems.append(row);
    }
    submitButton.disabled = !everyServiceHasSlot;
    status.textContent = everyServiceHasSlot
      ? "Pilih satu slot tersedia untuk setiap layanan."
      : "Satu atau lebih layanan belum memiliki slot pada tanggal tersebut.";
  } catch (error) {
    status.textContent = `Jadwal gagal dimuat: ${error.message}`;
    submitButton.disabled = true;
  }
}

async function openBookingDialog() {
  if (!cart.length) {
    showToast("Tambahkan layanan ke keranjang terlebih dahulu.");
    return;
  }
  if (!profile) {
    window.location.href = "/account.html#login";
    return;
  }
  if (profile.role !== "customer") {
    showToast("Pemesanan hanya tersedia untuk akun pelanggan.");
    return;
  }

  bookingForm.elements.customer_name.value = profile.full_name;
  bookingForm.elements.event_date.min = localDateString();
  bookingForm.elements.event_date.value = document.querySelector("#dateInput").value
    || bookingForm.elements.event_date.min;
  bookingDialog.showModal();
  bookingForm.querySelector('button[type="submit"]').disabled = true;
  await refreshBookingSlots();
}

async function loadRfqCategories() {
  const select = document.querySelector("#rfqCategory");
  try {
    const categories = await getServiceCategories();
    select.replaceChildren();
    for (const category of categories) {
      const option = document.createElement("option");
      option.value = category.id;
      option.textContent = category.name;
      select.append(option);
    }
  } catch (error) {
    document.querySelector("#rfqStatus").textContent = `Kategori gagal dimuat: ${error.message}`;
  }
}

searchForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = searchForm.querySelector('button[type="submit"]');
  button.disabled = true;
  let count;
  try {
    count = await filterVendors();
  } finally {
    button.disabled = false;
  }
  if (count === null) return;
  const date = document.querySelector("#dateInput").value;
  showToast(date
    ? `${count} vendor tersedia pada tanggal pilihan.`
    : `${count} vendor ditemukan.`);
  vendorGrid.scrollIntoView({ behavior: "smooth", block: "center" });
});

document.querySelectorAll(".category-card").forEach((card) => {
  card.addEventListener("click", async () => {
    document.querySelector("#needInput").value = card.dataset.category;
    const count = await filterVendors();
    if (count === null) return;
    showToast(`${count} vendor untuk kategori ${card.dataset.category}`);
    vendorGrid.scrollIntoView({ behavior: "smooth", block: "center" });
  });
});

document.querySelector("#openCart").addEventListener("click", openBookingDialog);
bookingForm.elements.event_date.addEventListener("change", refreshBookingSlots);
bookingForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const status = document.querySelector("#bookingStatus");
  const chosenItems = [...bookingItems.querySelectorAll("select")].map((select) => ({
    serviceId: Number(select.dataset.serviceId),
    slotId: Number(select.value),
    quantity: cart.find((item) => item.serviceId === Number(select.dataset.serviceId)).quantity,
  }));
  if (chosenItems.some((item) => !item.slotId)) {
    status.textContent = "Pilih slot untuk semua layanan.";
    return;
  }

  const formData = new FormData(bookingForm);
  status.textContent = "Mengirim permintaan...";
  const submitButton = bookingForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  try {
    const orderId = await createBooking({
      event: {
        name: formData.get("event_name"),
        date: formData.get("event_date"),
        time: formData.get("event_time"),
        location: formData.get("location"),
        participants: formData.get("participant_count"),
        customerName: formData.get("customer_name"),
        customerPhone: formData.get("customer_phone"),
      },
      items: chosenItems,
    });
    cart = [];
    persistCart();
    updateCartCount();
    bookingDialog.close();
    showToast(`Permintaan pemesanan #${orderId} dikirim ke vendor.`);
  } catch (error) {
    status.textContent = `Pemesanan gagal: ${error.message}`;
  } finally {
    if (bookingDialog.open) submitButton.disabled = false;
  }
});

document.querySelector("#openRfq").addEventListener("click", async () => {
  if (!profile) {
    window.location.href = "/account.html#login";
    return;
  }
  if (profile.role !== "customer") {
    showToast("RFQ hanya tersedia untuk akun pelanggan.");
    return;
  }
  await loadRfqCategories();
  rfqForm.elements.event_date.min = localDateString();
  rfqDialog.showModal();
});

rfqForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const status = document.querySelector("#rfqStatus");
  const formData = new FormData(rfqForm);
  status.textContent = "Mengirim RFQ...";
  try {
    await createRfq({
      customer_id: profile.id,
      category_id: Number(formData.get("category_id")),
      title: String(formData.get("title")).trim(),
      brief: String(formData.get("brief")).trim(),
      event_date: formData.get("event_date"),
      location: String(formData.get("location")).trim(),
      budget: formData.get("budget") ? Number(formData.get("budget")) : null,
    });
    rfqDialog.close();
    rfqForm.reset();
    showToast("RFQ berhasil dikirim ke vendor kategori terkait.");
  } catch (error) {
    status.textContent = `RFQ gagal dikirim: ${error.message}`;
  }
});

document.querySelectorAll("[data-close-dialog]").forEach((button) => {
  button.addEventListener("click", () => button.closest("dialog").close());
});
menuButton.addEventListener("click", () => {
  const expanded = menuButton.getAttribute("aria-expanded") === "true";
  navLinks.classList.toggle("open", !expanded);
  menuButton.setAttribute("aria-expanded", String(!expanded));
  menuButton.setAttribute("aria-label", expanded ? "Buka menu" : "Tutup menu");
});
navLinks.addEventListener("click", (event) => {
  if (event.target instanceof HTMLAnchorElement) {
    navLinks.classList.remove("open");
    menuButton.setAttribute("aria-expanded", "false");
    menuButton.setAttribute("aria-label", "Buka menu");
  }
});
document.querySelector("#searchToggle").addEventListener("click", () => {
  searchForm.scrollIntoView({ behavior: "smooth" });
  document.querySelector("#needInput").focus();
});

document.querySelector("#dateInput").min = localDateString();
updateCartCount();
refreshProfile();
loadVendors();
