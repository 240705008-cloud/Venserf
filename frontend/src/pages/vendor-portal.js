import { getCurrentProfile, signOut, updateUserMedia } from "../services/auth.js";
import {
  getMyVendor,
  getServiceCategories,
  saveMyVendor,
} from "../services/vendors.js";
import {
  deleteService,
  deleteSlot,
  getServicesForVendor,
  getSlotsForVendor,
  getVendorInbox,
  respondToBooking,
  saveService,
  saveSlot,
  sendQuotation,
  setServiceStatus,
} from "../services/marketplace.js";
import { uploadImageWithFallback } from "../services/media.js";
import { cacheVendorLogo, getCachedVendorLogo } from "../services/profile-media.js";
import {
  getServiceImages,
  getVendorContacts,
  saveServiceImages,
  saveVendorContacts,
} from "../services/social.js";
import { createChat } from "../ui/chat.js";

const status = document.querySelector("#vendorStatus");
const profileForm = document.querySelector("#vendorProfileForm");
const serviceForm = document.querySelector("#serviceForm");
const serviceList = document.querySelector("#serviceList");
const slotForm = document.querySelector("#slotForm");
const slotService = document.querySelector("#slotService");
const slotList = document.querySelector("#slotList");
const bookingInbox = document.querySelector("#bookingInbox");
const rfqInbox = document.querySelector("#rfqInbox");
const activeServiceCount = document.querySelector("#activeServiceCount");
const availableSlotCount = document.querySelector("#availableSlotCount");
const pendingBookingCount = document.querySelector("#pendingBookingCount");
const openRfqCount = document.querySelector("#openRfqCount");
const cancelServiceEdit = document.querySelector("#cancelServiceEdit");
const vendorLogoInput = document.querySelector("#vendorLogoInput");
const vendorLogoUploadButton = document.querySelector("#vendorLogoUploadButton");
const vendorLogoPreview = document.querySelector("#vendorLogoPreview");
const serviceGalleryInput = document.querySelector("#serviceGalleryInput");
const serviceGalleryAddButton = document.querySelector("#serviceGalleryAddButton");
const serviceGallerySaveButton = document.querySelector("#serviceGallerySaveButton");
const serviceGalleryEditor = document.querySelector("#serviceGalleryEditor");
const serviceGalleryCount = document.querySelector("#serviceGalleryCount");
let currentVendor = null;
let currentProfile = null;
let currentLogoUrl = null;
let editingServiceId = null;
let galleryImages = [];

function readContactValues() {
  return {
    whatsapp: String(profileForm.elements.whatsapp?.value ?? "").trim() || null,
    contact_email: String(profileForm.elements.contact_email?.value ?? "").trim() || null,
    instagram: String(profileForm.elements.instagram?.value ?? "").trim() || null,
    telegram: String(profileForm.elements.telegram?.value ?? "").trim() || null,
    tiktok: String(profileForm.elements.tiktok?.value ?? "").trim() || null,
    website: String(profileForm.elements.website?.value ?? "").trim() || null,
  };
}

function setStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle("vendor-error", isError);
}

function addText(parent, tag, className, value) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = value;
  parent.append(element);
  return element;
}

function formatPrice(price) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(price);
}

function appendAction(parent, text, callback, danger = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = danger ? "text-button danger-button" : "text-button";
  button.textContent = text;
  button.addEventListener("click", callback);
  parent.append(button);
  return button;
}

function resetServiceForm() {
  serviceForm.reset();
  serviceForm.elements.id.value = "";
  serviceForm.elements.minimum_order.value = "1";
  cancelServiceEdit.hidden = true;
  editingServiceId = null;
  galleryImages = [];
  renderGalleryEditor();
}

function setPreview(element, url, name) {
  element.replaceChildren();
  if (url) {
    const image = document.createElement("img");
    image.src = url;
    image.alt = "";
    element.append(image);
  } else {
    element.textContent = String(name ?? "V").slice(0, 1).toUpperCase();
  }
}

function renderGalleryEditor() {
  serviceGalleryEditor.replaceChildren();
  serviceGalleryCount.textContent = `${galleryImages.length} foto tersimpan`;
  galleryImages.forEach((image, index) => {
    const figure = document.createElement("figure");
    if (index === 0) figure.classList.add("cover");
    const img = document.createElement("img");
    img.src = image.image_url;
    img.alt = "";
    const figcaption = document.createElement("figcaption");
    const caption = document.createElement("input");
    caption.type = "text";
    caption.maxLength = 200;
    caption.placeholder = "Caption opsional";
    caption.value = image.caption ?? "";
    caption.addEventListener("input", () => {
      galleryImages[index].caption = caption.value;
    });
    const actions = document.createElement("div");
    actions.className = "gallery-actions";
    if (index > 0) {
      const makeCover = document.createElement("button");
      makeCover.type = "button";
      makeCover.textContent = "Jadikan cover";
      makeCover.addEventListener("click", () => {
        const [cover] = galleryImages.splice(index, 1);
        galleryImages.unshift(cover);
        renderGalleryEditor();
      });
      actions.append(makeCover);
    }
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Hapus";
    remove.addEventListener("click", () => {
      galleryImages.splice(index, 1);
      renderGalleryEditor();
    });
    actions.append(remove);
    figcaption.append(caption, actions);
    figure.append(img, figcaption);
    serviceGalleryEditor.append(figure);
  });
}

async function loadGallery(serviceId) {
  editingServiceId = serviceId ? Number(serviceId) : null;
  if (!editingServiceId) {
    galleryImages = [];
    renderGalleryEditor();
    return;
  }
  try {
    galleryImages = await getServiceImages(editingServiceId);
    renderGalleryEditor();
  } catch (error) {
    setStatus(`Galeri gagal dimuat: ${error.message}`, true);
  }
}

async function loadVendorExtras() {
  try {
    const contacts = await getVendorContacts();
    for (const field of ["whatsapp", "contact_email", "instagram", "telegram", "tiktok", "website"]) {
      if (profileForm.elements[field]) profileForm.elements[field].value = contacts[field] ?? "";
    }
    currentLogoUrl = contacts.logo_url
      ?? getCachedVendorLogo(currentVendor?.id)
      ?? currentProfile?.vendor_logo_url
      ?? null;
    setPreview(vendorLogoPreview, currentLogoUrl, currentVendor?.name);
    if (contacts.schemaWarning) setStatus(contacts.schemaWarning, true);
  } catch (error) {
    setStatus(`Kontak vendor gagal dimuat: ${error.message}`, true);
  }
}

async function loadServices() {
  const services = await getServicesForVendor(currentVendor.id);
  serviceList.replaceChildren();
  slotService.replaceChildren();
  activeServiceCount.textContent = services.filter((service) => service.is_active).length;

  for (const service of services) {
    const option = document.createElement("option");
    option.value = service.id;
    option.textContent = service.name;
    slotService.append(option);

    const row = document.createElement("article");
    row.className = "admin-vendor-row";
    const details = document.createElement("div");
    addText(details, "h3", "", service.name);
    addText(details, "p", "", `${formatPrice(service.price)} / ${service.price_unit} · minimum ${service.minimum_order}`);
    addText(details, "p", "service-status", service.is_active ? "Aktif di katalog" : "Nonaktif");
    row.append(details);
    const actions = document.createElement("div");
    actions.className = "admin-actions";
    appendAction(actions, service.is_active ? "Nonaktifkan" : "Aktifkan", async (event) => {
      const toggleButton = event.currentTarget;
      toggleButton.disabled = true;
      try {
        await setServiceStatus(service.id, !service.is_active);
        await loadServices();
        setStatus(`Layanan "${service.name}" ${service.is_active ? "dinonaktifkan" : "diaktifkan"}.`);
      } catch (error) {
        toggleButton.disabled = false;
        setStatus(`Gagal mengubah status layanan: ${error.message}`, true);
      }
    });
    appendAction(actions, "Ubah", async () => {
      serviceForm.elements.id.value = service.id;
      serviceForm.elements.name.value = service.name;
      serviceForm.elements.price.value = service.price;
      serviceForm.elements.price_unit.value = service.price_unit;
      serviceForm.elements.minimum_order.value = service.minimum_order;
      serviceForm.elements.description.value = service.description ?? "";
      cancelServiceEdit.hidden = false;
      await loadGallery(service.id);
      serviceForm.scrollIntoView({ behavior: "smooth" });
    });
    appendAction(actions, "Hapus", async () => {
      if (!window.confirm(`Hapus layanan "${service.name}"?`)) return;
      try {
        await deleteService(service.id);
        await refreshVendorData();
        setStatus("Layanan dihapus.");
      } catch (error) {
        setStatus(`Gagal menghapus layanan: ${error.message}`, true);
      }
    }, true);
    row.append(actions);
    serviceList.append(row);
  }

  if (!services.length) addText(serviceList, "p", "vendor-message", "Belum ada layanan. Tambahkan layanan pertama.");
  slotForm.querySelector('button[type="submit"]').disabled = !services.length;
}

async function loadSlots() {
  const slots = await getSlotsForVendor(currentVendor.id);
  slotList.replaceChildren();
  availableSlotCount.textContent = slots.filter((slot) => slot.status === "available").length;
  for (const slot of slots) {
    const row = document.createElement("article");
    row.className = "admin-vendor-row";
    const details = document.createElement("div");
    const dateTime = new Date(slot.start_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
    const endTime = new Date(slot.end_at).toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta",
    });
    addText(details, "h3", "", slot.services.name);
    addText(details, "p", "", `${dateTime}–${endTime} · ${slot.status}`);
    row.append(details);
    if (slot.status === "available") {
      const actions = document.createElement("div");
      appendAction(actions, "Hapus slot", async () => {
        if (!window.confirm("Hapus slot ketersediaan ini?")) return;
        try {
          await deleteSlot(slot.id);
          await loadSlots();
        } catch (error) {
          setStatus(`Gagal menghapus slot: ${error.message}`, true);
        }
      }, true);
      row.append(actions);
    }
    slotList.append(row);
  }
  if (!slots.length) addText(slotList, "p", "vendor-message", "Belum ada slot kalender.");
}

async function loadInbox() {
  const { bookings, rfqs, vendorId } = await getVendorInbox();
  currentVendor.id = vendorId;
  bookingInbox.replaceChildren();

  const pendingBookings = bookings.filter((booking) => booking.item_status === "waiting_confirmation");
  pendingBookingCount.textContent = pendingBookings.length;
  openRfqCount.textContent = rfqs.length;
  if (!pendingBookings.length) addText(bookingInbox, "p", "vendor-message", "Belum ada permintaan pemesanan.");
  for (const booking of pendingBookings) {
    const row = document.createElement("article");
    row.className = "admin-vendor-row";
    const details = document.createElement("div");
    addText(details, "h3", "", `${booking.event_name} · ${booking.service_name}`);
    addText(details, "p", "", `${booking.event_date} ${booking.event_time ?? ""} · ${booking.event_location} · ${booking.quantity} unit`);
    addText(details, "p", "", `Pemesan: ${booking.customer_name}`);
    if (booking.vendor_note) addText(details, "p", "vendor-note", `Catatan: ${booking.vendor_note}`);
    row.append(details);
    const actions = document.createElement("div");
    actions.className = "admin-actions";
    appendAction(actions, "Terima", async () => {
      try {
        await respondToBooking(booking.order_item_id, true);
        setStatus("Permintaan pemesanan diterima.");
        await refreshVendorData();
      } catch (error) {
        setStatus(`Gagal menerima pemesanan: ${error.message}`, true);
      }
    });
    appendAction(actions, "Tolak", async () => {
      if (!window.confirm("Tolak permintaan ini?")) return;
      try {
        await respondToBooking(booking.order_item_id, false);
        setStatus("Permintaan pemesanan ditolak.");
        await refreshVendorData();
      } catch (error) {
        setStatus(`Gagal menolak pemesanan: ${error.message}`, true);
      }
    }, true);
    row.append(actions);
    bookingInbox.append(row);
  }

  rfqInbox.replaceChildren();
  if (!rfqs.length) addText(rfqInbox, "p", "vendor-message", "Belum ada RFQ untuk kategori Anda.");
  for (const rfq of rfqs) {
    const row = document.createElement("article");
    row.className = "admin-vendor-row rfq-row";
    const details = document.createElement("div");
    addText(details, "h3", "", rfq.title);
    addText(details, "p", "", `${rfq.service_categories.name} · ${rfq.event_date} · ${rfq.location}`);
    addText(details, "p", "", rfq.brief);
    if (rfq.budget !== null) addText(details, "p", "", `Anggaran indikatif ${formatPrice(rfq.budget)}`);
    row.append(details);
    const quoteForm = document.createElement("form");
    quoteForm.className = "quote-form";
    quoteForm.innerHTML = '<label>Harga penawaran<input name="amount" type="number" min="0" required></label><label>Pesan/ruang lingkup<textarea name="brief" required rows="2"></textarea></label><label>Berlaku sampai<input name="valid_until" type="date"></label><button class="primary-button" type="submit">Kirim penawaran</button>';
    quoteForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const data = new FormData(quoteForm);
      const validUntil = data.get("valid_until");
      try {
        await sendQuotation({
          rfq_id: rfq.id,
          vendor_id: currentVendor.id,
          brief: String(data.get("brief")).trim(),
          amount: Number(data.get("amount")),
          valid_until: validUntil ? new Date(`${validUntil}T23:59:59`).toISOString() : null,
        });
        setStatus("Penawaran berhasil dikirim.");
        quoteForm.remove();
      } catch (error) {
        setStatus(`Gagal mengirim penawaran: ${error.message}`, true);
      }
    });
    row.append(quoteForm);
    rfqInbox.append(row);
  }
}

async function refreshVendorData() {
  await Promise.all([loadServices(), loadSlots(), loadInbox()]);
}

async function initialize() {
  try {
    const profile = await getCurrentProfile();
    if (!profile) {
      window.location.href = "/account.html#login";
      return;
    }
    currentProfile = profile;
    if (profile.role !== "vendor") {
      window.location.href = "/";
      return;
    }
    document.querySelector("#vendorGreeting").textContent = `Halo, ${profile.full_name}`;
    document.querySelector("#vendorSidebarName").textContent = profile.full_name;

    const categories = await getServiceCategories();
    const categorySelect = document.querySelector("#vendorCategory");
    for (const category of categories) {
      const option = document.createElement("option");
      option.value = category.id;
      option.textContent = category.name;
      categorySelect.append(option);
    }

    const result = await getMyVendor();
    currentVendor = result.vendor;
    if (currentVendor) {
      profileForm.elements.name.value = currentVendor.name;
      profileForm.elements.category_id.value = currentVendor.category_id;
      profileForm.elements.location.value = currentVendor.location;
      profileForm.elements.phone.value = currentVendor.phone ?? "";
      profileForm.elements.description.value = currentVendor.description ?? "";
      await Promise.all([refreshVendorData(), loadVendorExtras()]);
    } else {
      await loadVendorExtras();
      setStatus("Lengkapi profil vendor terlebih dahulu untuk mengelola layanan dan jadwal.");
      serviceList.textContent = "Simpan profil vendor untuk mulai mengelola layanan.";
      slotList.textContent = "Simpan profil vendor untuk mengelola kalender.";
      bookingInbox.textContent = "Simpan profil vendor untuk melihat pesanan.";
      rfqInbox.textContent = "Simpan profil vendor untuk melihat RFQ.";
    }
  } catch (error) {
    setStatus(`Gagal membuka dashboard: ${error.message}`, true);
  }
}

profileForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = new FormData(profileForm);
  const vendor = {
    name: String(data.get("name")).trim(),
    category_id: Number(data.get("category_id")),
    location: String(data.get("location")).trim(),
    phone: String(data.get("phone")).trim() || null,
    description: String(data.get("description")).trim() || null,
  };
  try {
    await saveMyVendor(currentVendor?.id, vendor);
    const contactPayload = readContactValues();
    if (currentLogoUrl && !/^data:image\//i.test(currentLogoUrl)) {
      contactPayload.logo_url = currentLogoUrl;
    }
    await saveVendorContacts(contactPayload);
    const result = await getMyVendor();
    currentVendor = result.vendor;
    setStatus(/^data:image\//i.test(currentLogoUrl ?? "")
      ? "Profil dan kontak tersimpan. Logo masih tersimpan di perangkat ini sampai SQL media dijalankan."
      : "Profil dan kontak vendor tersimpan.");
    await refreshVendorData();
  } catch (error) {
    setStatus(`Gagal menyimpan profil: ${error.message}`, true);
  }
});

vendorLogoInput.addEventListener("change", () => {
  const file = vendorLogoInput.files?.[0];
  if (!file) return;
  setPreview(vendorLogoPreview, URL.createObjectURL(file), currentVendor?.name);
});

vendorLogoUploadButton.addEventListener("click", async () => {
  const file = vendorLogoInput.files?.[0];
  if (!file) {
    setStatus("Pilih gambar logo terlebih dahulu.", true);
    return;
  }
  vendorLogoUploadButton.disabled = true;
  setStatus("Mengunggah logo vendor...");
  try {
    const { url: logoUrl, persisted: storagePersisted } = await uploadImageWithFallback(file, "vendor-logos");
    if (!currentVendor) {
      const result = await getMyVendor();
      currentVendor = result.vendor;
    }
    const contactPayload = readContactValues();
    // Data URL terlalu besar untuk kolom database; cukup disimpan di browser.
    if (storagePersisted) contactPayload.logo_url = logoUrl;
    const saved = await saveVendorContacts(contactPayload);
    if (storagePersisted) {
      await updateUserMedia("vendor_logo_url", logoUrl);
      if (currentProfile) currentProfile.vendor_logo_url = logoUrl;
    }
    currentLogoUrl = logoUrl;
    cacheVendorLogo(currentVendor?.id, currentLogoUrl);
    setPreview(vendorLogoPreview, currentLogoUrl, currentVendor?.name);
    vendorLogoInput.value = "";
    const needsSql = !storagePersisted || Boolean(saved.schemaWarning);
    setStatus(needsSql
      ? "Logo tampil di akun Anda. Supabase belum punya bucket/kolom logo vendor, jadi belum tampil untuk pengunjung lain. Jalankan database/fixes/20261219000000_profile_media.sql di SQL Editor lalu unggah ulang."
      : "Logo vendor berhasil diunggah dan disimpan.", needsSql);
  } catch (error) {
    setStatus(`Gagal menyimpan logo vendor: ${error.message}`, true);
  } finally {
    vendorLogoUploadButton.disabled = false;
  }
});

serviceGalleryAddButton.addEventListener("click", async () => {
  const files = [...(serviceGalleryInput.files ?? [])];
  if (!files.length) {
    setStatus("Pilih satu atau beberapa foto paket terlebih dahulu.", true);
    return;
  }
  if (galleryImages.length + files.length > 10) {
    setStatus("Maksimal 10 foto per layanan.", true);
    return;
  }
  serviceGalleryAddButton.disabled = true;
  setStatus("Mengunggah foto galeri...");
  try {
    let anyInline = false;
    for (const file of files) {
      const result = await uploadImageWithFallback(file, "services");
      galleryImages.push({ image_url: result.url, caption: "" });
      anyInline = anyInline || !result.persisted;
    }
    serviceGalleryInput.value = "";
    renderGalleryEditor();
    if (editingServiceId) {
      galleryImages = await saveServiceImages(
        editingServiceId,
        galleryImages.map((image, position) => ({
          image_url: image.image_url,
          caption: image.caption?.trim() || null,
          position,
        })),
      );
      renderGalleryEditor();
      setStatus(anyInline
        ? "Foto galeri tersimpan di akun layanan. Jalankan SQL perbaikan media agar foto juga tampil untuk pengunjung lain."
        : "Foto berhasil diunggah dan disimpan ke galeri layanan.", anyInline);
    } else {
      setStatus(anyInline
        ? "Foto siap disimpan. Klik 'Simpan layanan' untuk menyimpan bersama layanan."
        : "Foto berhasil diunggah. Klik 'Simpan layanan' untuk menyimpan bersama layanan.", anyInline);
    }
  } catch (error) {
    setStatus(`Gagal mengunggah foto galeri: ${error.message}`, true);
  } finally {
    serviceGalleryAddButton.disabled = false;
  }
});

serviceGallerySaveButton.addEventListener("click", async () => {
  if (!editingServiceId) {
    setStatus("Pilih 'Ubah' pada layanan atau simpan layanan baru terlebih dahulu.", true);
    return;
  }
  serviceGallerySaveButton.disabled = true;
  setStatus("Menyimpan susunan galeri...");
  try {
    galleryImages = await saveServiceImages(
      editingServiceId,
      galleryImages.map((image, position) => ({
        image_url: image.image_url,
        caption: image.caption?.trim() || null,
        position,
      })),
    );
    renderGalleryEditor();
    setStatus("Susunan galeri berhasil disimpan.");
  } catch (error) {
    setStatus(`Gagal menyimpan galeri: ${error.message}`, true);
  } finally {
    serviceGallerySaveButton.disabled = false;
  }
});

serviceForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentVendor) return;
  const data = new FormData(serviceForm);
  const serviceId = data.get("id") ? Number(data.get("id")) : null;
  try {
    const saved = await saveService(serviceId, {
      vendor_id: currentVendor.id,
      name: String(data.get("name")).trim(),
      description: String(data.get("description")).trim() || null,
      price: Number(data.get("price")),
      price_unit: String(data.get("price_unit")).trim(),
      minimum_order: Number(data.get("minimum_order")),
      image_url: galleryImages[0]?.image_url ?? null,
    });
    const savedId = Number(saved?.id ?? serviceId);
    if (savedId && (galleryImages.length > 0 || serviceId)) {
      await saveServiceImages(
        savedId,
        galleryImages.map((image, position) => ({
          image_url: image.image_url,
          caption: image.caption?.trim() || null,
          position,
        })),
      );
    }
    resetServiceForm();
    await loadServices();
    setStatus("Layanan dan galeri tersimpan.");
  } catch (error) {
    setStatus(`Gagal menyimpan layanan: ${error.message}`, true);
  }
});

cancelServiceEdit.addEventListener("click", resetServiceForm);
slotForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = new FormData(slotForm);
  const start = new Date(`${data.get("start_at")}:00+07:00`);
  const end = new Date(`${data.get("end_at")}:00+07:00`);
  if (end <= start) {
    setStatus("Waktu selesai harus setelah waktu mulai.", true);
    return;
  }
  try {
    await saveSlot(null, {
      service_id: Number(data.get("service_id")),
      start_at: start.toISOString(),
      end_at: end.toISOString(),
      status: "available",
    });
    slotForm.reset();
    await loadSlots();
    setStatus("Slot kalender ditambahkan.");
  } catch (error) {
    setStatus(`Gagal menambahkan slot: ${error.message}`, true);
  }
});

const chat = createChat(getCurrentProfile, (error) => {
  setStatus(`Pesan gagal: ${error.message}`, true);
});
const vendorOpenChat = document.querySelector("#vendorOpenChat");
if (vendorOpenChat) {
  vendorOpenChat.addEventListener("click", () => chat.open());
}

document.querySelector("#vendorSignOut").addEventListener("click", async () => {
  try {
    await signOut();
    window.location.href = "/";
  } catch (error) {
    setStatus(`Gagal keluar: ${error.message}`, true);
  }
});

document.querySelectorAll(".dashboard-nav a[href^='#']").forEach((link) => {
  link.addEventListener("click", () => {
    document.querySelectorAll(".dashboard-nav a").forEach((item) => item.classList.remove("active"));
    link.classList.add("active");
  });
});

initialize();
