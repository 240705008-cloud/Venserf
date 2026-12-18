import {
  getCurrentProfile,
  onAuthStateChange,
  signOut,
} from "./services/auth.js";
import {
  createBooking,
  createRfq,
  getSlotsForDate,
} from "./services/marketplace.js";
import {
  getServiceCategories,
  getVendorCatalog,
} from "./services/vendors.js";
import {
  getCartCount,
  getCartTotals,
  persistCartState,
  restoreCartState,
} from "./services/cart.js";
import {
  persistFavoriteVendorIds,
  restoreFavoriteVendorIds,
} from "./services/favorites.js";
import { createChat } from "./ui/chat.js";
import { createVendorDialog } from "./ui/vendor-dialog.js";

const searchForm = document.querySelector("#eventSearch");
const needInput = document.querySelector("#needInput");
const dateInput = document.querySelector("#dateInput");
const locationInput = document.querySelector("#locationInput");
const filterKeyword = document.querySelector("#filterKeyword");
const filterDate = document.querySelector("#filterDate");
const categoryFilterList = document.querySelector("#categoryFilterList");
const locationFilterList = document.querySelector("#locationFilterList");
const resetFiltersButton = document.querySelector("#resetFilters");
const vendorCount = document.querySelector("#vendorCount");
const toast = document.querySelector("#toast");
const menuButton = document.querySelector("#menuButton");
const navLinks = document.querySelector(".nav-links");
const profileMenu = document.querySelector("#profileMenu");
const profileMenuName = document.querySelector("#profileMenuName");
const profileMenuAvatar = document.querySelector("#profileMenuAvatar");
const profileMenuEmail = document.querySelector("#profileMenuEmail");
const profileVendorLink = document.querySelector("#profileVendorLink");
const profileBecomeVendorLink = document.querySelector("#profileBecomeVendorLink");
const profileSignOut = document.querySelector("#profileSignOut");
const mobileAccountLink = document.querySelector("#mobileAccountLink");
const vendorGrid = document.querySelector("#vendorGrid");
const bookingDialog = document.querySelector("#bookingDialog");
const bookingForm = document.querySelector("#bookingForm");
const bookingItems = document.querySelector("#bookingItems");
const bookingTotal = document.querySelector("#bookingTotal");
const rfqDialog = document.querySelector("#rfqDialog");
const rfqForm = document.querySelector("#rfqForm");
const searchToggle = document.querySelector("#searchToggle");
const searchOverlay = document.querySelector("#searchOverlay");
const searchOverlayPanel = searchOverlay.querySelector(".search-overlay-panel");
const overlaySearchForm = document.querySelector("#overlaySearchForm");
const overlaySearchInput = document.querySelector("#overlaySearchInput");
const searchSuggestions = document.querySelector("#searchSuggestions");
const searchResults = document.querySelector("#searchResults");
const searchResultsLabel = document.querySelector("#searchResultsLabel");
const searchResultList = document.querySelector("#searchResultList");
const cartState = restoreCartState();
let vendors = [];
let cart = cartState.items;
let vendorNotes = cartState.vendorNotes;
let bookingSlots = [];
let profile = null;
const favoriteVendorIds = restoreFavoriteVendorIds();
const popularSearches = ["Katering", "Venue", "Dekorasi", "Pemateri & MC", "Banda Aceh"];
let searchDebounceId = null;
let filterDebounceId = null;
let selectedCategory = "";
let selectedLocation = "";
let previouslyFocused = null;

function persistCart() {
  return persistCartState(cart, vendorNotes);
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
  const quantity = getCartCount(cart);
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
  const saved = persistCart();
  updateCartCount();
  showToast(saved
    ? `${service.name} ditambahkan ke keranjang acara.`
    : "Layanan ditambahkan, tetapi keranjang tidak dapat disimpan di perangkat ini.");
}

function createPinIcon() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>';
  return svg;
}

function hasActiveFilters() {
  return Boolean(
    needInput.value.trim()
    || locationInput.value.trim()
    || dateInput.value
    || selectedCategory
    || selectedLocation,
  );
}

function updateFilterUiState() {
  if (resetFiltersButton) {
    resetFiltersButton.hidden = !hasActiveFilters();
  }
}

function buildRadioOption(name, value, labelText, checked, onChange) {
  const label = document.createElement("label");
  label.className = "filter-radio";
  const input = document.createElement("input");
  input.type = "radio";
  input.name = name;
  input.value = value;
  input.checked = checked;
  input.addEventListener("change", () => {
    if (input.checked) onChange(value);
  });
  const text = document.createElement("span");
  text.textContent = labelText;
  label.append(input, text);
  return label;
}

function renderFilterOptions(items) {
  if (categoryFilterList) {
    const categories = [...new Set(
      items.map((vendor) => vendor.service_categories?.name?.trim()).filter(Boolean),
    )].sort((a, b) => a.localeCompare(b, "id"));

    categoryFilterList.replaceChildren(
      buildRadioOption("categoryFilter", "", "Semua Kategori", selectedCategory === "", (value) => {
        selectedCategory = value;
        filterVendors();
      }),
      ...categories.map((category) =>
        buildRadioOption("categoryFilter", category, category, selectedCategory === category, (value) => {
          selectedCategory = value;
          filterVendors();
        }),
      ),
    );
  }

  if (locationFilterList) {
    const locations = [...new Set(
      items.map((vendor) => vendor.location?.trim()).filter(Boolean),
    )].sort((a, b) => a.localeCompare(b, "id"));

    locationFilterList.replaceChildren(
      buildRadioOption("locationFilter", "", "Semua Lokasi", selectedLocation === "", (value) => {
        selectedLocation = value;
        locationInput.value = value;
        filterVendors();
      }),
      ...locations.map((location) =>
        buildRadioOption("locationFilter", location, location, selectedLocation === location, (value) => {
          selectedLocation = value;
          locationInput.value = value;
          filterVendors();
        }),
      ),
    );
  }
}

function renderVendors(items) {
  vendorGrid.replaceChildren();
  if (vendorCount) vendorCount.textContent = String(items.length);
  updateFilterUiState();

  if (!items.length) {
    addText(vendorGrid, "p", "vendor-message", "Belum ada vendor yang cocok. Coba ubah kategori, tanggal, atau lokasi.");
    return;
  }

  for (const vendor of items) {
    const card = document.createElement("article");
    card.className = "vendor-card";
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", `Lihat detail ${vendor.name}`);

    const imageArea = document.createElement("div");
    imageArea.className = "vendor-image";
    const imageUrl = vendor.services.find((service) => service.image_url)?.image_url;

    if (imageUrl) {
      const image = document.createElement("img");
      image.src = imageUrl;
      image.alt = vendor.name;
      image.loading = "lazy";
      imageArea.append(image);
    } else {
      addText(imageArea, "div", "vendor-placeholder", vendor.name.slice(0, 1).toUpperCase());
    }

    if (vendor.is_verified) addText(imageArea, "span", "verified", "✓ Terverifikasi");
    const favoriteButton = document.createElement("button");
    favoriteButton.type = "button";
    favoriteButton.className = "favorite";
    favoriteButton.textContent = "♡";
    favoriteButton.setAttribute("aria-label", `Simpan ${vendor.name}`);
    const updateFavoriteButton = () => {
      const saved = favoriteVendorIds.has(vendor.id);
      favoriteButton.classList.toggle("active", saved);
      favoriteButton.textContent = saved ? "♥" : "♡";
      favoriteButton.setAttribute("aria-pressed", String(saved));
      favoriteButton.setAttribute("aria-label",
        `${saved ? "Hapus" : "Simpan"} ${vendor.name}${saved ? " dari vendor tersimpan" : ""}`);
    };
    updateFavoriteButton();
    favoriteButton.addEventListener("click", (event) => {
      event.stopPropagation();
      const willBeSaved = !favoriteVendorIds.has(vendor.id);
      if (willBeSaved) favoriteVendorIds.add(vendor.id);
      else favoriteVendorIds.delete(vendor.id);
      const saved = persistFavoriteVendorIds(favoriteVendorIds);
      if (!saved) {
        if (willBeSaved) favoriteVendorIds.delete(vendor.id);
        else favoriteVendorIds.add(vendor.id);
      }
      updateFavoriteButton();
      showToast(saved
        ? favoriteVendorIds.has(vendor.id)
          ? `${vendor.name} disimpan ke akun tersimpan.`
          : `${vendor.name} dihapus dari vendor tersimpan.`
        : "Perubahan tidak dapat disimpan di perangkat ini.");
    });
    imageArea.append(favoriteButton);
    card.append(imageArea);

    const info = document.createElement("div");
    info.className = "vendor-info";
    addText(info, "h3", "vendor-title", vendor.name);

    const tags = document.createElement("div");
    tags.className = "vendor-tags";
    const categoryName = vendor.service_categories?.name?.trim();
    if (categoryName) addText(tags, "span", "vendor-tag", categoryName);
    const serviceTags = [...new Set(
      vendor.services.map((service) => service.name?.trim()).filter(Boolean),
    )].slice(0, 2);
    for (const serviceName of serviceTags) {
      if (serviceName.toLowerCase() !== categoryName?.toLowerCase()) {
        addText(tags, "span", "vendor-tag", serviceName);
      }
    }
    info.append(tags);

    const divider = document.createElement("div");
    divider.className = "vendor-divider";
    info.append(divider);

    const meta = document.createElement("div");
    meta.className = "vendor-meta";
    const locationEl = document.createElement("span");
    locationEl.className = "vendor-location";
    locationEl.append(createPinIcon(), document.createTextNode(vendor.location || "Lokasi belum diisi"));
    meta.append(locationEl);

    const ratingValues = vendor.reviews.map((review) => review.rating);
    const average = ratingValues.length
      ? ratingValues.reduce((sum, rating) => sum + rating, 0) / ratingValues.length
      : null;
    if (average !== null) {
      addText(meta, "span", "vendor-rating-chip", `★ ${average.toFixed(1)}`);
    } else if (vendor.services.length > 0) {
      const lowestPrice = Math.min(...vendor.services.map((service) => Number(service.price) || 0));
      if (lowestPrice > 0) {
        addText(meta, "span", "vendor-price-chip", `Mulai ${formatPrice(lowestPrice)}`);
      }
    }
    info.append(meta);

    card.append(info);
    card.addEventListener("click", () => vendorDialog.open(vendor.id));
    card.addEventListener("keydown", (event) => {
      if (event.target === favoriteButton) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        vendorDialog.open(vendor.id);
      }
    });
    vendorGrid.append(card);
  }
}

async function filterVendors() {
  const needTerms = normalizeSearchText(needInput.value)
    .split(/\s+/)
    .filter(Boolean);
  const location = (selectedLocation || locationInput.value).trim().toLocaleLowerCase("id");
  const categoryFilter = selectedCategory.trim().toLocaleLowerCase("id");
  const date = dateInput.value;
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
    const matchesCategory = !categoryFilter || category.trim().toLocaleLowerCase("id") === categoryFilter;
    const matchesLocation = !location || vendor.location.toLocaleLowerCase("id").includes(location);
    const matchingServices = vendor.services.filter((service) => {
      const matchesNeed = !needTerms.length
        || needTerms.every((term) => normalizeSearchText(
          `${vendor.name} ${category} ${vendor.location} ${service.name}`,
        ).includes(term));
      const matchesAvailability = !availableServiceIds || availableServiceIds.has(service.id);
      return matchesNeed && matchesAvailability;
    });
    return { ...vendor, services: matchingServices, matchesCategory, matchesLocation };
  }).filter((vendor) => vendor.matchesCategory && vendor.matchesLocation && vendor.services.length > 0);

  renderVendors(filtered);
  return filtered.length;
}

async function loadVendors() {
  try {
    vendors = await getVendorCatalog();
    renderFilterOptions(vendors);
    renderVendors(vendors);
  } catch (error) {
    console.error("Gagal memuat katalog vendor:", error);
    if (vendorCount) vendorCount.textContent = "0";
    vendorGrid.replaceChildren();
    addText(vendorGrid, "p", "vendor-message vendor-error", `Gagal memuat katalog: ${error.message}`);
  }
}

function normalizeSearchText(value) {
  return String(value ?? "").toLocaleLowerCase("id").trim();
}

function findMatchingVendors(query) {
  const terms = normalizeSearchText(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return vendors.filter((vendor) => {
    const haystack = normalizeSearchText(
      `${vendor.name} ${vendor.service_categories?.name ?? ""} ${vendor.location} `
      + vendor.services.map((service) => service.name).join(" "),
    );
    return terms.every((term) => haystack.includes(term));
  });
}

function renderSearchSuggestions() {
  searchSuggestions.replaceChildren();
  for (const suggestion of popularSearches) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "search-suggestion";
    button.textContent = suggestion;
    button.addEventListener("click", () => {
      overlaySearchInput.value = suggestion;
      renderSearchResults(suggestion);
      overlaySearchInput.focus();
    });
    searchSuggestions.append(button);
  }
}

function renderSearchResults(query) {
  const keyword = query.trim();
  if (!keyword) {
    searchResults.hidden = true;
    searchResultList.replaceChildren();
    return;
  }

  const matches = findMatchingVendors(keyword);
  searchResults.hidden = false;
  searchResultsLabel.textContent = `HASIL PENCARIAN — ${matches.length} VENDOR`;
  searchResultList.replaceChildren();

  if (!matches.length) {
    addText(
      searchResultList,
      "p",
      "search-empty",
      `Tidak ada vendor untuk "${keyword}". Coba kata kunci lain atau lihat semua hasil.`,
    );
    return;
  }

  for (const vendor of matches.slice(0, 6)) {
    const result = document.createElement("button");
    result.type = "button";
    result.className = "search-result";
    result.setAttribute("aria-label", `Tampilkan ${vendor.name} di katalog`);

    const avatar = document.createElement("span");
    avatar.className = "search-result-avatar";
    const imageUrl = vendor.services.find((service) => service.image_url)?.image_url;
    if (imageUrl) {
      const image = document.createElement("img");
      image.src = imageUrl;
      image.alt = "";
      avatar.append(image);
    } else {
      avatar.textContent = vendor.name.slice(0, 1).toLocaleUpperCase("id");
    }
    result.append(avatar);

    const info = document.createElement("span");
    info.className = "search-result-info";
    addText(info, "strong", "", vendor.name);
    addText(info, "span", "", `${vendor.service_categories?.name ?? "Vendor"} · ${vendor.location}`);
    result.append(info);
    addText(result, "span", "search-result-arrow", "→");
    result.addEventListener("click", () => applyOverlaySearch(vendor.name));
    searchResultList.append(result);
  }
}

async function applyOverlaySearch(keyword) {
  const query = keyword.trim();
  needInput.value = query;
  if (filterKeyword) filterKeyword.value = query;
  closeSearchOverlay();

  const button = searchForm.querySelector('button[type="submit"]');
  button.disabled = true;
  let count;
  try {
    count = await filterVendors();
  } finally {
    button.disabled = false;
  }
  if (count === null) return;
  showToast(query
    ? `${count} vendor ditemukan untuk "${query}".`
    : `${count} vendor ditemukan.`);
  vendorGrid.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function openSearchOverlay() {
  if (!searchOverlay.hidden) return;
  previouslyFocused = document.activeElement;
  searchOverlay.hidden = false;
  document.body.style.overflow = "hidden";
  searchToggle.setAttribute("aria-expanded", "true");
  overlaySearchInput.value = "";
  searchResults.hidden = true;
  searchResultList.replaceChildren();
  renderSearchSuggestions();
  window.requestAnimationFrame(() => overlaySearchInput.focus());
}

function closeSearchOverlay() {
  if (searchOverlay.hidden) return;
  searchOverlay.hidden = true;
  document.body.style.overflow = "";
  searchToggle.setAttribute("aria-expanded", "false");
  if (searchDebounceId) {
    window.clearTimeout(searchDebounceId);
    searchDebounceId = null;
  }
  const target = previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected
    ? previouslyFocused
    : searchToggle;
  target.focus();
  previouslyFocused = null;
}

async function refreshProfile() {
  try {
    profile = await getCurrentProfile();
  } catch (error) {
    if (!error.message.includes("Supabase belum dikonfigurasi")) {
      console.error("Gagal memuat profil:", error);
    }
    profile = null;
  }

  const signInLink = document.querySelector("#signInLink");
  const signUpLink = document.querySelector("#signUpLink");

  if (profile) {
    const displayName = profile.full_name?.trim()
      || (profile.username ? `@${profile.username}` : "Pengguna Venserf");
    const isVendor = profile.role === "vendor";
    signInLink.hidden = true;
    signUpLink.hidden = isVendor;
    if (!isVendor) {
      signUpLink.textContent = "Daftar Vendor";
      signUpLink.href = "/account.html?role=vendor#signup";
    }
    profileMenu.hidden = false;
    profileMenuName.textContent = displayName;
    profileMenuAvatar.replaceChildren();
    profileMenuAvatar.classList.toggle("has-image", Boolean(profile.avatar_url));
    if (profile.avatar_url) {
      const avatarImage = document.createElement("img");
      avatarImage.src = profile.avatar_url;
      avatarImage.alt = "";
      profileMenuAvatar.append(avatarImage);
    } else {
      profileMenuAvatar.textContent = displayName.slice(0, 1).toUpperCase();
    }
    if (profileMenuEmail) profileMenuEmail.textContent = profile.email || "-";
    document.querySelector("#profileMenuNameDetail").textContent = displayName;
    mobileAccountLink.textContent = "Profil";
    mobileAccountLink.href = "/account.html#profile";
    profileVendorLink.hidden = !isVendor;
    if (profileBecomeVendorLink) profileBecomeVendorLink.hidden = isVendor;
    document.querySelector("#vendorPortalLink").hidden = !isVendor;
  } else {
    signInLink.hidden = false;
    signUpLink.hidden = false;
    signUpLink.textContent = "Daftar Gratis";
    signUpLink.href = "/account.html?role=vendor#signup";
    profileMenu.hidden = true;
    profileMenu.removeAttribute("open");
    mobileAccountLink.textContent = "Masuk / Daftar";
    mobileAccountLink.href = "/account.html";
    profileVendorLink.hidden = true;
    if (profileBecomeVendorLink) profileBecomeVendorLink.hidden = true;
    document.querySelector("#vendorPortalLink").hidden = true;
  }
}

profileSignOut.addEventListener("click", async () => {
  profileSignOut.disabled = true;
  try {
    await signOut();
    window.location.reload();
  } catch (error) {
    profileSignOut.disabled = false;
    showToast(`Gagal keluar: ${error.message}`);
  }
});

function formatDateTime(value) {
  return new Date(value).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

function updateCartSummary() {
  const { categoryTotals, vendorTotals, grandTotal } = getCartTotals(cart);
  bookingTotal.textContent = cart.length
    ? `Perkiraan total: ${formatPrice(grandTotal)}`
    : "";

  bookingItems.querySelectorAll("[data-category-subtotal]").forEach((element) => {
    const categoryId = Number(element.dataset.categorySubtotal);
    element.textContent = formatPrice(categoryTotals.get(categoryId) ?? 0);
  });
  bookingItems.querySelectorAll("[data-vendor-subtotal]").forEach((element) => {
    const vendorId = Number(element.dataset.vendorSubtotal);
    element.textContent = formatPrice(vendorTotals.get(vendorId) ?? 0);
  });
}

function renderCartItems() {
  const categories = new Map();
  for (const item of cart) {
    if (!categories.has(item.categoryId)) {
      categories.set(item.categoryId, {
        name: item.categoryName,
        vendors: new Map(),
      });
    }
    const category = categories.get(item.categoryId);
    if (!category.vendors.has(item.vendorId)) {
      category.vendors.set(item.vendorId, {
        name: item.vendorName,
        items: [],
      });
    }
    category.vendors.get(item.vendorId).items.push(item);
  }

  let everyServiceHasSlot = true;
  for (const [categoryId, category] of categories) {
    const categorySection = document.createElement("section");
    categorySection.className = "cart-category";
    const categoryHeader = document.createElement("div");
    categoryHeader.className = "cart-group-header";
    addText(categoryHeader, "h3", "", category.name);
    const categorySubtotal = addText(categoryHeader, "span", "cart-group-total", "");
    categorySubtotal.dataset.categorySubtotal = String(categoryId);
    categorySection.append(categoryHeader);

    for (const [vendorId, vendor] of category.vendors) {
      const vendorSection = document.createElement("section");
      vendorSection.className = "cart-vendor";
      const vendorHeader = document.createElement("div");
      vendorHeader.className = "cart-group-header";
      addText(vendorHeader, "h4", "", vendor.name);
      const vendorSubtotal = addText(vendorHeader, "span", "cart-group-total", "");
      vendorSubtotal.dataset.vendorSubtotal = String(vendorId);
      vendorSection.append(vendorHeader);

      const noteLabel = document.createElement("label");
      noteLabel.className = "cart-vendor-note";
      addText(noteLabel, "span", "", "Catatan khusus untuk vendor");
      const noteInput = document.createElement("textarea");
      noteInput.rows = 2;
      noteInput.maxLength = 500;
      noteInput.value = vendorNotes[vendorId] ?? "";
      noteInput.placeholder = "Contoh: gunakan bahan tanpa kacang";
      noteInput.addEventListener("input", () => {
        vendorNotes[vendorId] = noteInput.value.slice(0, 500);
        persistCart();
      });
      noteLabel.append(noteInput);
      vendorSection.append(noteLabel);

      for (const item of vendor.items) {
        const row = document.createElement("div");
        row.className = "cart-row";
        const details = document.createElement("div");
        details.className = "cart-row-details";
        addText(details, "strong", "", item.serviceName);
        addText(details, "span", "cart-unit-price", `${formatPrice(item.price)} / ${item.priceUnit}`);
        row.append(details);

        const controls = document.createElement("div");
        controls.className = "cart-row-controls";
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
          updateCartSummary();
        });
        controls.append(quantity);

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
        const selectedSlotExists = options.some((slot) => slot.id === item.slotId);
        if (!selectedSlotExists) item.slotId = null;
        slotSelect.value = item.slotId ? String(item.slotId) : "";
        slotSelect.addEventListener("change", () => {
          item.slotId = slotSelect.value ? Number(slotSelect.value) : null;
          persistCart();
        });
        controls.append(slotSelect);
        row.append(controls);

        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.className = "cart-remove";
        removeButton.textContent = "Hapus";
        removeButton.setAttribute("aria-label", `Hapus ${item.serviceName} dari keranjang`);
        removeButton.addEventListener("click", async () => {
          cart = cart.filter((cartItem) => cartItem.serviceId !== item.serviceId);
          if (!cart.some((cartItem) => cartItem.vendorId === item.vendorId)) {
            delete vendorNotes[item.vendorId];
          }
          persistCart();
          updateCartCount();
          await refreshBookingSlots();
          if (!cart.length) bookingDialog.close();
        });
        row.append(removeButton);
        vendorSection.append(row);
      }
      categorySection.append(vendorSection);
    }
    bookingItems.append(categorySection);
  }

  updateCartSummary();
  return everyServiceHasSlot;
}

async function refreshBookingSlots() {
  const date = bookingForm.elements.event_date.value;
  const serviceIds = cart.map((item) => item.serviceId);
  const status = document.querySelector("#bookingStatus");
  bookingItems.replaceChildren();
  updateCartSummary();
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
    const everyServiceHasSlot = renderCartItems();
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
  if (filterKeyword) filterKeyword.value = needInput.value;
  if (filterDate) filterDate.value = dateInput.value;
  selectedLocation = "";
  renderFilterOptions(vendors);
  const button = searchForm.querySelector('button[type="submit"]');
  button.disabled = true;
  let count;
  try {
    count = await filterVendors();
  } finally {
    button.disabled = false;
  }
  if (count === null) return;
  const date = dateInput.value;
  showToast(date
    ? `${count} vendor tersedia pada tanggal pilihan.`
    : `${count} vendor ditemukan.`);
  vendorGrid.scrollIntoView({ behavior: "smooth", block: "nearest" });
});

if (filterKeyword) {
  filterKeyword.addEventListener("input", () => {
    needInput.value = filterKeyword.value;
    if (filterDebounceId) window.clearTimeout(filterDebounceId);
    filterDebounceId = window.setTimeout(() => {
      filterVendors();
      filterDebounceId = null;
    }, 150);
  });
}

if (filterDate) {
  filterDate.addEventListener("change", () => {
    dateInput.value = filterDate.value;
    filterVendors();
  });
}

if (resetFiltersButton) {
  resetFiltersButton.addEventListener("click", () => {
    needInput.value = "";
    locationInput.value = "";
    dateInput.value = "";
    if (filterKeyword) filterKeyword.value = "";
    if (filterDate) filterDate.value = "";
    selectedCategory = "";
    selectedLocation = "";
    renderFilterOptions(vendors);
    renderVendors(vendors);
  });
}

document.querySelectorAll(".category-card").forEach((card) => {
  card.addEventListener("click", async () => {
    const query = card.dataset.category;
    const matchedCategory = vendors
      .map((vendor) => vendor.service_categories?.name?.trim())
      .find((name) => name && name.toLocaleLowerCase("id").includes(query.toLocaleLowerCase("id")));
    if (matchedCategory) {
      selectedCategory = matchedCategory;
      needInput.value = "";
      if (filterKeyword) filterKeyword.value = "";
      renderFilterOptions(vendors);
    } else {
      needInput.value = query;
      if (filterKeyword) filterKeyword.value = query;
    }
    const count = await filterVendors();
    if (count === null) return;
    showToast(`${count} vendor untuk kategori ${card.dataset.category}`);
    vendorGrid.scrollIntoView({ behavior: "smooth", block: "nearest" });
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
      vendorNotes: Object.entries(vendorNotes)
        .filter(([, note]) => note.trim())
        .map(([vendorId, note]) => ({
          vendorId: Number(vendorId),
          note: note.trim(),
        })),
    });
    cart = [];
    vendorNotes = {};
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
searchToggle.addEventListener("click", openSearchOverlay);
document.querySelector("#closeSearchOverlay").addEventListener("click", closeSearchOverlay);
searchOverlay.querySelector("[data-close-search]").addEventListener("click", closeSearchOverlay);
document.querySelector("#overlayViewAll").addEventListener("click", () => applyOverlaySearch(overlaySearchInput.value));

overlaySearchInput.addEventListener("input", () => {
  if (searchDebounceId) window.clearTimeout(searchDebounceId);
  searchResultList.replaceChildren();
  searchResults.hidden = true;
  const query = overlaySearchInput.value;
  searchDebounceId = window.setTimeout(() => {
    renderSearchResults(query);
    searchDebounceId = null;
  }, 120);
});

overlaySearchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (searchDebounceId) {
    window.clearTimeout(searchDebounceId);
    searchDebounceId = null;
  }
  applyOverlaySearch(overlaySearchInput.value);
});

document.addEventListener("keydown", (event) => {
  if (searchOverlay.hidden) return;
  if (event.key === "Escape") {
    event.preventDefault();
    closeSearchOverlay();
    return;
  }
  if (event.key !== "Tab") return;
  const focusable = [
    ...searchOverlayPanel.querySelectorAll("button, input, [href], [tabindex]:not([tabindex='-1'])"),
  ].filter((element) => !element.disabled && element.offsetParent !== null);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

const chat = createChat(() => profile, (error) => showToast(error.message));
const vendorDialog = createVendorDialog({
  getProfile: async () => profile,
  openChat: (options) => chat.openWithVendor(options),
  onAddToCart: (vendor, service) => addToCart(vendor, service),
  onError: (error) => showToast(error.message),
});

dateInput.min = localDateString();
if (filterDate) filterDate.min = localDateString();
updateCartCount();
refreshProfile();
loadVendors();

try {
  const authListener = onAuthStateChange(() => {
    refreshProfile();
  });
  window.addEventListener(
    "pagehide",
    () => authListener.data.subscription.unsubscribe(),
    { once: true },
  );
} catch (error) {
  console.error("Status login tidak dapat dipantau:", error);
}
