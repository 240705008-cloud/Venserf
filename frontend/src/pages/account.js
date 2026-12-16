import {
  getCurrentProfile,
  signIn,
  signOut,
  signUp,
  updateCurrentProfile,
} from "../services/auth.js";
import {
  acceptQuotation,
  getMyOrders,
  getMyQuotations,
} from "../services/marketplace.js";
import { getVendorCatalog } from "../services/vendors.js";
import { restoreFavoriteVendorIds } from "../services/favorites.js";

const authCard = document.querySelector("#authCard");
const profileCard = document.querySelector("#profileCard");
const loginForm = document.querySelector("#loginForm");
const signupForm = document.querySelector("#signupForm");
const profileForm = document.querySelector("#profileForm");
const status = document.querySelector("#accountStatus");
const profileStatus = document.querySelector("#profileStatus");
const signOutButton = document.querySelector("#signOutButton");
const bookingsSection = document.querySelector("#myBookings");
const bookingList = document.querySelector("#myBookingList");
const quotesSection = document.querySelector("#myQuotes");
const quoteList = document.querySelector("#myQuoteList");
const savedVendorsSection = document.querySelector("#savedVendors");
const savedVendorList = document.querySelector("#savedVendorList");
const REMEMBERED_EMAIL_KEY = "venserf-remembered-email";

function showTab() {
  const signup = window.location.hash === "#signup";
  loginForm.hidden = signup;
  signupForm.hidden = !signup;
  document.querySelector("#loginTab").classList.toggle("active", !signup);
  document.querySelector("#signupTab").classList.toggle("active", signup);
  status.textContent = "";
}

function setBusy(form, busy) {
  form.querySelector('button[type="submit"]').disabled = busy;
}

function getAuthErrorMessage(error) {
  const message = String(error?.message ?? "");
  if (/email rate limit exceeded/i.test(message)) {
    return "Batas pengiriman email telah tercapai. Tunggu beberapa menit lalu coba daftar lagi.";
  }
  if (/rate limit/i.test(message)) {
    return "Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.";
  }
  return message || "Terjadi kesalahan yang tidak diketahui.";
}

async function redirectForRole() {
  await getCurrentProfile();
  window.location.href = "/account.html#profile";
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  setBusy(loginForm, true);
  status.textContent = "Sedang masuk...";
  try {
    const data = new FormData(loginForm);
    const email = String(data.get("email")).trim();
    await signIn(email, data.get("password"));
    try {
      if (data.get("remember_email")) {
        localStorage.setItem(REMEMBERED_EMAIL_KEY, email);
      } else {
        localStorage.removeItem(REMEMBERED_EMAIL_KEY);
      }
    } catch (error) {
      console.error("Pilihan ingat email tidak dapat disimpan:", error);
    }
    await redirectForRole();
  } catch (error) {
    status.textContent = `Gagal masuk: ${getAuthErrorMessage(error)}`;
  } finally {
    setBusy(loginForm, false);
  }
});

signupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  setBusy(signupForm, true);
  status.textContent = "Membuat akun...";
  let rateLimited = false;
  try {
    const data = new FormData(signupForm);
    const result = await signUp({
      fullName: String(data.get("full_name")).trim(),
      email: data.get("email"),
      password: data.get("password"),
      role: data.get("role"),
    });
    if (result.session) {
      await redirectForRole();
    } else {
      window.location.hash = "#login";
      showTab();
      status.textContent = "Akun dibuat. Periksa email untuk verifikasi, lalu masuk.";
    }
  } catch (error) {
    const message = getAuthErrorMessage(error);
    status.textContent = `Gagal membuat akun: ${message}`;
    if (/email rate limit exceeded/i.test(String(error?.message ?? ""))) {
      rateLimited = true;
      window.setTimeout(() => setBusy(signupForm, false), 60_000);
    }
  } finally {
    if (!rateLimited) setBusy(signupForm, false);
  }
});

signOutButton.addEventListener("click", async () => {
  signOutButton.disabled = true;
  profileStatus.textContent = "Sedang keluar...";
  try {
    await signOut();
    window.location.reload();
  } catch (error) {
    profileStatus.textContent = `Gagal keluar: ${error.message}`;
    signOutButton.disabled = false;
  }
});

profileForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  setBusy(profileForm, true);
  profileStatus.textContent = "Menyimpan profil...";
  try {
    const data = new FormData(profileForm);
    const profile = await updateCurrentProfile({
      username: data.get("username"),
      full_name: data.get("full_name"),
      phone: data.get("phone"),
      address: data.get("address"),
      bio: data.get("bio"),
    });
    displayProfile(profile);
    profileStatus.textContent = "Profil berhasil disimpan.";
  } catch (error) {
    profileStatus.textContent = `Gagal menyimpan profil: ${error.message}`;
  } finally {
    setBusy(profileForm, false);
  }
});

window.addEventListener("hashchange", showTab);
if (new URLSearchParams(window.location.search).get("role") === "vendor") {
  signupForm.elements.role.value = "vendor";
}
try {
  const rememberedEmail = localStorage.getItem(REMEMBERED_EMAIL_KEY);
  if (rememberedEmail) {
    loginForm.elements.email.value = rememberedEmail;
    loginForm.elements.remember_email.checked = true;
  }
} catch (error) {
  console.error("Email tersimpan tidak dapat dibaca:", error);
}
showTab();
getCurrentProfile()
  .then(async (profile) => {
    if (!profile) return;

    authCard.hidden = true;
    profileCard.hidden = false;
    displayProfile(profile);

    const primaryAction = document.querySelector("#profilePrimaryAction");
    if (profile.role === "vendor") {
      primaryAction.href = "/vendor.html";
      primaryAction.textContent = "Buka dashboard vendor";
      savedVendorsSection.hidden = false;
      await loadSavedVendors();
      return;
    }

    bookingsSection.hidden = false;
    quotesSection.hidden = false;
    savedVendorsSection.hidden = false;
    await Promise.all([
      loadOrders(profile.id),
      loadQuotes(profile.id),
      loadSavedVendors(),
    ]);
  })
  .catch((error) => {
    status.textContent = `Supabase: ${error.message}`;
  });

function displayProfile(profile) {
  document.querySelector("#profileName").textContent = profile.full_name;
  document.querySelector("#profileUsername").textContent = profile.username
    ? `@${profile.username}`
    : "Belum diatur";
  document.querySelector("#profileEmail").textContent = profile.email;
  document.querySelector("#profileRole").textContent = profile.role === "vendor"
    ? "Pemilik vendor / Penyedia jasa"
    : "Pelanggan";
  document.querySelector("#profileAvatar").textContent = profile.full_name.slice(0, 1).toUpperCase();
  document.querySelector("#emailVerificationStatus").textContent = profile.email_confirmed
    ? "Email terverifikasi"
    : "Email belum terverifikasi";
  document.querySelector("#emailVerificationStatus").classList.toggle("verified", profile.email_confirmed);
  profileForm.elements.username.value = profile.username ?? "";
  profileForm.elements.full_name.value = profile.full_name;
  profileForm.elements.phone.value = profile.phone ?? "";
  profileForm.elements.address.value = profile.address ?? "";
  profileForm.elements.bio.value = profile.bio ?? "";
}

async function loadSavedVendors() {
  const favoriteIds = restoreFavoriteVendorIds();
  savedVendorList.replaceChildren();
  if (!favoriteIds.size) {
    savedVendorList.textContent = "Belum ada vendor yang disimpan.";
    return;
  }

  try {
    const vendors = await getVendorCatalog();
    const savedVendors = vendors.filter((vendor) => favoriteIds.has(vendor.id));
    if (!savedVendors.length) {
      savedVendorList.textContent = "Vendor tersimpan tidak tersedia lagi.";
      return;
    }

    for (const vendor of savedVendors) {
      const row = document.createElement("article");
      row.className = "saved-vendor-row";
      const name = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = vendor.name;
      const detail = document.createElement("span");
      detail.textContent = `${vendor.service_categories?.name ?? "Vendor"} · ${vendor.location}`;
      name.append(title, detail);
      const link = document.createElement("a");
      link.className = "primary-button";
      link.href = "/#vendor";
      link.textContent = "Lihat vendor";
      row.append(name, link);
      savedVendorList.append(row);
    }
  } catch (error) {
    savedVendorList.textContent = `Vendor tersimpan gagal dimuat: ${error.message}`;
  }
}

async function loadOrders(customerId) {
  const orders = await getMyOrders(customerId);
  bookingList.replaceChildren();
  if (!orders.length) {
    bookingList.textContent = "Belum ada pesanan.";
    return;
  }
  for (const order of orders) {
    const row = document.createElement("article");
    row.className = "admin-vendor-row";
    const details = document.createElement("div");
    const services = order.order_items.map((item) => `${item.services.name} × ${item.quantity}`).join(", ");
    const title = document.createElement("h3");
    title.textContent = order.event_name;
    const detail = document.createElement("p");
    detail.textContent = `${order.event_date} · ${order.location} · ${order.status}`;
    const serviceDetail = document.createElement("p");
    serviceDetail.textContent = services;
    details.append(title, detail, serviceDetail);
    row.append(details);
    bookingList.append(row);
  }
}

async function loadQuotes(customerId) {
  const quotes = await getMyQuotations(customerId);
  quoteList.replaceChildren();
  if (!quotes.length) {
    quoteList.textContent = "Belum ada penawaran untuk RFQ Anda.";
    return;
  }
  for (const quote of quotes) {
    const row = document.createElement("article");
    row.className = "admin-vendor-row";
    const details = document.createElement("div");
    const title = document.createElement("h3");
    title.textContent = quote.rfqs.title;
    const vendor = document.createElement("p");
    vendor.textContent = `${quote.vendors.name} · ${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(quote.amount)} · ${quote.status}`;
    const brief = document.createElement("p");
    brief.textContent = quote.brief;
    details.append(title, vendor, brief);
    row.append(details);
    if (quote.status === "sent") {
      const accept = document.createElement("button");
      accept.type = "button";
      accept.className = "primary-button";
      accept.textContent = "Terima penawaran";
      accept.addEventListener("click", async () => {
        accept.disabled = true;
        try {
          await acceptQuotation(quote.id);
          status.textContent = "Penawaran diterima.";
          await loadQuotes(customerId);
        } catch (error) {
          status.textContent = `Gagal menerima penawaran: ${error.message}`;
          accept.disabled = false;
        }
      });
      row.append(accept);
    }
    quoteList.append(row);
  }
}
