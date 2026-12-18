import {
  getCurrentProfile,
  onPasswordRecovery,
  sendPasswordReset,
  signIn,
  signOut,
  signUp,
  updateCurrentAvatar,
  updateCurrentProfile,
  updatePassword,
} from "../services/auth.js";
import {
  acceptQuotation,
  cancelMyOrder,
  getMyOrders,
  getMyQuotations,
  getServicesForVendor,
  getSlotsForVendor,
  getVendorInbox,
} from "../services/marketplace.js";
import {
  getMyVendor,
  getServiceCategories,
  getVendorCatalog,
  saveMyVendor,
} from "../services/vendors.js";
import { getVendorContacts } from "../services/social.js";
import { restoreFavoriteVendorIds } from "../services/favorites.js";
import { uploadImageWithFallback } from "../services/media.js";
import { cacheAvatar, getCachedVendorLogo } from "../services/profile-media.js";
import { createChat } from "../ui/chat.js";

const authCard = document.querySelector("#authCard");
const accountDashboard = document.querySelector("#accountDashboard");
const profileCard = document.querySelector("#profileCard");
const loginForm = document.querySelector("#loginForm");
const signupForm = document.querySelector("#signupForm");
const resetPasswordForm = document.querySelector("#resetPasswordForm");
const accountTabs = document.querySelector(".account-tabs");
const authSecondary = document.querySelector("#authSecondary");
const forgotPasswordButton = document.querySelector("#forgotPasswordButton");
const profileForm = document.querySelector("#profileForm");
const vendorSignupFields = document.querySelector("#vendorSignupFields");
const status = document.querySelector("#accountStatus");
const profileStatus = document.querySelector("#profileStatus");
const signOutButton = document.querySelector("#signOutButton");
const bookingsSection = document.querySelector("#myBookings");
const bookingList = document.querySelector("#myBookingList");
const quotesSection = document.querySelector("#myQuotes");
const quoteList = document.querySelector("#myQuoteList");
const savedVendorsSection = document.querySelector("#savedVendors");
const savedVendorList = document.querySelector("#savedVendorList");
const customerOrderCount = document.querySelector("#customerOrderCount");
const customerQuoteCount = document.querySelector("#customerQuoteCount");
const customerFavoriteCount = document.querySelector("#customerFavoriteCount");
const avatarInput = document.querySelector("#avatarInput");
const avatarUploadButton = document.querySelector("#avatarUploadButton");
const profileAvatarPreview = document.querySelector("#profileAvatarPreview");
const existingAccountVendorNotice = document.querySelector("#existingAccountVendorNotice");
const currentSessionSummary = document.querySelector("#currentSessionSummary");
const switchToVendorSignOut = document.querySelector("#switchToVendorSignOut");
const sidebarBecomeVendorLink = document.querySelector("#sidebarBecomeVendorLink");
const sidebarVendorProfileLink = document.querySelector("#sidebarVendorProfileLink");
const vendorMetrics = document.querySelector("#vendorMetrics");
const vendorBusinessPanel = document.querySelector("#vendorBusinessPanel");
const customerVendorCta = document.querySelector("#customerVendorCta");
const REMEMBERED_EMAIL_KEY = "venserf-remembered-email";
let activeProfile = null;

function showTab() {
  const signup = window.location.hash === "#signup";
  const resettingPassword = window.location.hash === "#reset-password";
  loginForm.hidden = signup || resettingPassword;
  signupForm.hidden = !signup || resettingPassword;
  resetPasswordForm.hidden = !resettingPassword;
  accountTabs.hidden = resettingPassword;
  authSecondary.hidden = signup || resettingPassword;
  document.querySelector("#loginTab").classList.toggle("active", !signup);
  document.querySelector("#signupTab").classList.toggle("active", signup);
  if (existingAccountVendorNotice) {
    existingAccountVendorNotice.hidden = !(signup && activeProfile);
  }
  status.textContent = "";
}

function setBusy(form, busy) {
  form.querySelector('button[type="submit"]').disabled = busy;
}

function getAuthErrorMessage(error) {
  const message = String(error?.message ?? "");
  if (/user not found|akun tidak ditemukan/i.test(message)) {
    return "Akun dengan email itu belum terdaftar. Coba daftar ulang atau cek ejaan email.";
  }
  if (/invalid login credentials/i.test(message)) {
    return "Email atau kata sandi tidak cocok. Coba kata sandi terakhir saat daftar, atau pakai Lupa kata sandi.";
  }
  if (/email not confirmed/i.test(message)) {
    return "Email belum diverifikasi. Matikan Confirm email di Supabase > Authentication > Providers > Email, atau buka tautan verifikasi.";
  }
  if (/email rate limit exceeded/i.test(message)) {
    return "Batas pengiriman email tercapai. Tunggu beberapa menit lalu coba lagi.";
  }
  if (/rate limit/i.test(message)) {
    return "Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.";
  }
  return message || "Terjadi kesalahan yang tidak diketahui.";
}

async function redirectForRole() {
  try {
    await getCurrentProfile();
  } catch (error) {
    console.warn("Profil belum siap, tetap membuka dashboard:", error);
  }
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

forgotPasswordButton.addEventListener("click", async () => {
  const email = String(loginForm.elements.email.value).trim();
  if (!email) {
    status.textContent = "Masukkan email akun terlebih dahulu.";
    loginForm.elements.email.focus();
    return;
  }

  forgotPasswordButton.disabled = true;
  status.textContent = "Mengirim tautan pemulihan...";
  try {
    await sendPasswordReset(email);
    status.textContent = "Jika email terdaftar, tautan pemulihan akan segera dikirim. Periksa kotak masuk dan folder spam.";
  } catch (error) {
    status.textContent = `Tautan pemulihan gagal dikirim: ${getAuthErrorMessage(error)}`;
  } finally {
    forgotPasswordButton.disabled = false;
  }
});

function validateResetPasswordConfirmation() {
  const password = resetPasswordForm.elements.password.value;
  const confirmation = resetPasswordForm.elements.password_confirmation;
  confirmation.setCustomValidity(
    confirmation.value && confirmation.value !== password
      ? "Kata sandi tidak sama."
      : "",
  );
}

resetPasswordForm.elements.password.addEventListener("input", validateResetPasswordConfirmation);
resetPasswordForm.elements.password_confirmation.addEventListener("input", validateResetPasswordConfirmation);
resetPasswordForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  setBusy(resetPasswordForm, true);
  status.textContent = "Memperbarui kata sandi...";
  try {
    await updatePassword(resetPasswordForm.elements.password.value);
    status.textContent = "Kata sandi berhasil diperbarui. Membuka dashboard...";
    await redirectForRole();
  } catch (error) {
    status.textContent = `Kata sandi gagal diperbarui: ${getAuthErrorMessage(error)}`;
  } finally {
    setBusy(resetPasswordForm, false);
  }
});

let recoveryListener = null;
try {
  recoveryListener = onPasswordRecovery(() => {
    window.location.hash = "#reset-password";
  });
} catch (error) {
  status.textContent = `Supabase: ${error.message}`;
}
if (recoveryListener) {
  window.addEventListener(
    "pagehide",
    () => recoveryListener.data.subscription.unsubscribe(),
    { once: true },
  );
}

signupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(signupForm);
  const enteredEmail = String(formData.get("email") ?? "").trim().toLowerCase();
  if (activeProfile && enteredEmail && enteredEmail === String(activeProfile.email ?? "").trim().toLowerCase()) {
    status.textContent = "Gunakan email yang berbeda untuk akun vendor, karena email ini sudah digunakan pada akun pelanggan Anda.";
    return;
  }
  const password = String(formData.get("password"));
  const passwordConfirmation = String(formData.get("password_confirmation"));
  if (password !== passwordConfirmation) {
    signupForm.elements.password_confirmation.setCustomValidity("Kata sandi tidak sama.");
    signupForm.reportValidity();
    return;
  }
  signupForm.elements.password_confirmation.setCustomValidity("");
  setBusy(signupForm, true);
  status.textContent = "Membuat akun...";
  let rateLimited = false;
  try {
    const data = formData;
    const role = String(data.get("role"));
    const vendorSignup = role === "vendor"
      ? {
          name: String(data.get("business_name")).trim(),
          category_id: Number(data.get("category_id")),
          location: String(data.get("location")).trim(),
          phone: String(data.get("business_phone")).trim(),
          description: String(data.get("business_description")).trim(),
        }
      : null;
    const result = await signUp({
      fullName: String(data.get("full_name")).trim(),
      username: String(data.get("username")).trim().toLowerCase(),
      phone: String(data.get("phone")).trim(),
      email: data.get("email"),
      password,
      role,
      vendorSignup,
    });
    if (result.session) {
      await redirectForRole();
    } else {
      window.location.hash = "#login";
      showTab();
      loginForm.elements.email.value = String(data.get("email")).trim();
      status.textContent = result.pendingVerification
        ? `Akun sudah dibuat dan tersimpan. Masuk dengan email dan kata sandi yang sama.${result.notice ? ` Catatan: ${result.notice}` : ""}`
        : role === "vendor"
          ? "Pendaftaran vendor dibuat. Verifikasi email dari tautan yang kami kirim; profil usaha akan disiapkan setelah verifikasi."
          : "Akun dibuat. Periksa email untuk verifikasi, lalu masuk.";
    }
  } catch (error) {
    const message = getAuthErrorMessage(error);
    status.textContent = `Pendaftaran gagal: ${message}`;
    if (/email rate limit exceeded/i.test(String(error?.message ?? ""))) {
      rateLimited = true;
      window.setTimeout(() => setBusy(signupForm, false), 60_000);
    }
  } finally {
    if (!rateLimited) setBusy(signupForm, false);
  }
});

function validatePasswordConfirmation() {
  const password = signupForm.elements.password.value;
  const confirmation = signupForm.elements.password_confirmation;
  confirmation.setCustomValidity(
    confirmation.value && confirmation.value !== password
      ? "Kata sandi tidak sama."
      : "",
  );
}

signupForm.elements.password.addEventListener("input", validatePasswordConfirmation);
signupForm.elements.password_confirmation.addEventListener("input", validatePasswordConfirmation);

signupForm.elements.role.addEventListener("change", async () => {
  const isVendor = signupForm.elements.role.value === "vendor";
  status.textContent = "";
  vendorSignupFields.hidden = !isVendor;
  for (const field of vendorSignupFields.querySelectorAll("input, select, textarea")) {
    field.disabled = !isVendor;
    field.required = isVendor;
  }
  if (!isVendor || vendorSignupFields.dataset.loaded === "true") return;

  const categorySelect = signupForm.elements.category_id;
  setBusy(signupForm, true);
  categorySelect.disabled = true;
  try {
    const categories = await getServiceCategories();
    for (const category of categories) {
      const option = document.createElement("option");
      option.value = String(category.id);
      option.textContent = category.name;
      categorySelect.append(option);
    }
    vendorSignupFields.dataset.loaded = "true";
    categorySelect.disabled = false;
  } catch (error) {
    status.textContent = `Kategori vendor gagal dimuat: ${error.message}`;
    categorySelect.disabled = false;
  } finally {
    setBusy(signupForm, false);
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
document.querySelectorAll(".dashboard-nav a[href^='#']").forEach((link) => {
  link.addEventListener("click", () => {
    document.querySelectorAll(".dashboard-nav a").forEach((item) => item.classList.remove("active"));
    link.classList.add("active");
  });
});
if (new URLSearchParams(window.location.search).get("role") === "vendor") {
  signupForm.elements.role.value = "vendor";
  signupForm.elements.role.dispatchEvent(new Event("change"));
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
const chat = createChat(getCurrentProfile, (error) => {
  profileStatus.textContent = `Pesan gagal: ${error.message}`;
});
document.querySelector("#customerChatFeature").addEventListener("click", (event) => {
  event.preventDefault();
  chat.open();
});
document.querySelector("#vendorChatFeature").addEventListener("click", (event) => {
  event.preventDefault();
  chat.open();
});

avatarInput.addEventListener("change", () => {
  const file = avatarInput.files?.[0];
  if (!file) return;
  const image = document.createElement("img");
  image.src = URL.createObjectURL(file);
  image.alt = "";
  profileAvatarPreview.replaceChildren(image);
});

avatarUploadButton.addEventListener("click", async () => {
  const file = avatarInput.files?.[0];
  if (!file) {
    profileStatus.classList.add("vendor-error");
    profileStatus.textContent = "Pilih gambar terlebih dahulu.";
    return;
  }
  avatarUploadButton.disabled = true;
  profileStatus.classList.remove("vendor-error");
  profileStatus.textContent = "Mengunggah foto profil...";
  try {
    const { url: avatarUrl, persisted: storagePersisted } = await uploadImageWithFallback(file, "avatars");
    const updated = storagePersisted
      ? await updateCurrentAvatar(avatarUrl)
      : { avatar_url: avatarUrl, persisted: false };
    if (!storagePersisted) cacheAvatar(activeProfile?.id, avatarUrl);
    activeProfile = { ...(activeProfile ?? {}), ...updated, avatar_url: avatarUrl };
    displayProfile(activeProfile);
    avatarInput.value = "";
    profileStatus.classList.remove("vendor-error");
    profileStatus.textContent = storagePersisted && updated?.persisted !== false
      ? "Foto profil berhasil disimpan."
      : "Foto profil tersimpan di akun ini. Supabase belum punya bucket/colom media, jadi foto belum tampil untuk pengguna lain. Jalankan database/fixes/20261219000000_profile_media.sql di SQL Editor lalu unggah ulang.";
  } catch (error) {
    profileStatus.classList.add("vendor-error");
    profileStatus.textContent = `Gagal menyimpan foto profil: ${error.message}`;
  } finally {
    avatarUploadButton.disabled = false;
  }
});

if (switchToVendorSignOut) {
  switchToVendorSignOut.addEventListener("click", async () => {
    switchToVendorSignOut.disabled = true;
    try {
      await signOut();
      window.location.reload();
    } catch (error) {
      status.textContent = `Gagal keluar: ${error.message}`;
      switchToVendorSignOut.disabled = false;
    }
  });
}

showTab();
getCurrentProfile()
  .then(async (profile) => {
    if (!profile) return;
    activeProfile = profile;

    const wantsVendorSignup = new URLSearchParams(window.location.search).get("role") === "vendor"
      && window.location.hash === "#signup";
    if (wantsVendorSignup && profile.role === "vendor") {
      window.location.href = "/vendor.html";
      return;
    }
    if (wantsVendorSignup && profile.role !== "vendor") {
      authCard.hidden = false;
      accountDashboard.hidden = true;
      if (existingAccountVendorNotice && currentSessionSummary) {
        currentSessionSummary.textContent = `${profile.full_name} (${profile.email})`;
        existingAccountVendorNotice.hidden = false;
      }
      if (!signupForm.elements.full_name.value) {
        signupForm.elements.full_name.value = profile.full_name ?? "";
      }
      if (!signupForm.elements.phone.value && profile.phone) {
        signupForm.elements.phone.value = profile.phone;
      }
      signupForm.elements.role.value = "vendor";
      signupForm.elements.role.dispatchEvent(new Event("change"));
      showTab();
      return;
    }

    if (existingAccountVendorNotice) existingAccountVendorNotice.hidden = true;
    authCard.hidden = true;
    accountDashboard.hidden = false;
    profileCard.hidden = false;
    displayProfile(profile);
    if (sidebarBecomeVendorLink) {
      sidebarBecomeVendorLink.hidden = profile.role === "vendor";
    }
    if (sidebarVendorProfileLink) {
      sidebarVendorProfileLink.hidden = profile.role !== "vendor";
    }
    if (customerVendorCta) {
      customerVendorCta.hidden = profile.role === "vendor";
    }

    const primaryAction = document.querySelector("#profilePrimaryAction");
    if (profile.role === "vendor") {
      primaryAction.href = "/vendor.html";
      primaryAction.textContent = "Buka dashboard vendor";
      if (vendorMetrics) vendorMetrics.hidden = false;
      if (vendorBusinessPanel) vendorBusinessPanel.hidden = false;
      await ensureVendorProfile(profile);
      await loadVendorSummaryForProfile(profile);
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

async function ensureVendorProfile(profile) {
  if (!profile.email_confirmed) return;
  const result = await getMyVendor();
  if (result.vendor || !profile.vendor_signup) return;
  await saveMyVendor(null, profile.vendor_signup);
  profileStatus.textContent = "Data usaha dari pendaftaran berhasil disiapkan. Profil dapat ditinjau di dashboard vendor.";
}

async function loadVendorSummaryForProfile(profile) {
  try {
    const [{ vendor }, categories, contacts] = await Promise.all([
      getMyVendor(),
      getServiceCategories().catch(() => []),
      getVendorContacts().catch(() => ({})),
    ]);

    const nameEl = document.querySelector("#vendorBusinessName");
    const metaEl = document.querySelector("#vendorBusinessMeta");
    const logoEl = document.querySelector("#vendorBusinessLogo");
    const verifyEl = document.querySelector("#vendorVerifyBadge");
    const categoryEl = document.querySelector("#vendorBusinessCategory");
    const locationEl = document.querySelector("#vendorBusinessLocation");
    const phoneEl = document.querySelector("#vendorBusinessPhone");
    const statusEl = document.querySelector("#vendorBusinessStatus");
    const descEl = document.querySelector("#vendorBusinessDescription");
    const contactsEl = document.querySelector("#vendorBusinessContacts");

    if (!vendor) {
      nameEl.textContent = profile.vendor_signup?.name || "Profil usaha belum disimpan";
      metaEl.textContent = "Buka Dashboard Vendor untuk melengkapi profil bisnis dan menambah layanan.";
      setAvatarElement(logoEl, { avatar_url: contacts?.logo_url ?? getCachedVendorLogo(vendor?.id) ?? activeProfile?.vendor_logo_url }, nameEl.textContent);
      verifyEl.textContent = "Belum lengkap";
      verifyEl.classList.remove("verified");
      categoryEl.textContent = "-";
      locationEl.textContent = profile.vendor_signup?.location || "-";
      phoneEl.textContent = profile.vendor_signup?.phone || "-";
      statusEl.textContent = "Belum aktif";
      descEl.textContent = profile.vendor_signup?.description || "";
      contactsEl.replaceChildren();
      return;
    }

    const categoryName = categories.find((c) => c.id === vendor.category_id)?.name ?? `Kategori #${vendor.category_id}`;
    nameEl.textContent = vendor.name;
    metaEl.textContent = `${categoryName} · ${vendor.location}`;
    setAvatarElement(logoEl, { avatar_url: contacts?.logo_url ?? getCachedVendorLogo(vendor.id) ?? activeProfile?.vendor_logo_url }, vendor.name);
    verifyEl.textContent = vendor.is_verified ? "✓ Terverifikasi" : "Menunggu verifikasi";
    verifyEl.classList.toggle("verified", Boolean(vendor.is_verified));
    categoryEl.textContent = categoryName;
    locationEl.textContent = vendor.location || "-";
    phoneEl.textContent = vendor.phone || "-";
    statusEl.textContent = vendor.is_active ? "Aktif di katalog" : "Nonaktif";
    descEl.textContent = vendor.description || "Belum ada deskripsi usaha.";

    contactsEl.replaceChildren();
    const channels = [
      contacts?.whatsapp ? `WhatsApp: ${contacts.whatsapp}` : null,
      contacts?.instagram ? `Instagram: @${contacts.instagram.replace(/^@/, "")}` : null,
      contacts?.contact_email ? `Email: ${contacts.contact_email}` : null,
      contacts?.website ? `Web: ${contacts.website}` : null,
    ].filter(Boolean);
    for (const label of channels) {
      const chip = document.createElement("span");
      chip.className = "contact-chip";
      chip.textContent = label;
      contactsEl.append(chip);
    }

    const [services, slots, inbox] = await Promise.all([
      getServicesForVendor(vendor.id).catch(() => []),
      getSlotsForVendor(vendor.id).catch(() => []),
      getVendorInbox().catch(() => ({ bookings: [] })),
    ]);
    document.querySelector("#vendorProfileServiceCount").textContent = String(
      services.filter((service) => service.is_active).length,
    );
    document.querySelector("#vendorProfileSlotCount").textContent = String(
      slots.filter((slot) => slot.status === "available").length,
    );
    document.querySelector("#vendorProfileBookingCount").textContent = String(
      (inbox.bookings ?? []).filter((booking) => booking.item_status === "waiting_confirmation").length,
    );
  } catch (error) {
    console.warn("Ringkasan bisnis vendor gagal dimuat:", error);
  }
}

function setAvatarElement(element, profile, name) {
  element.replaceChildren();
  if (profile?.avatar_url) {
    const image = document.createElement("img");
    image.src = profile.avatar_url;
    image.alt = "";
    element.append(image);
  } else {
    element.textContent = String(name ?? "V").slice(0, 1).toUpperCase();
  }
}

function displayProfile(profile) {
  const accountRole = profile.role === "vendor" ? "Pemilik vendor" : "Pelanggan";
  const isVendor = profile.role === "vendor";
  document.querySelector("#customerProfileFeatures").hidden = isVendor;
  document.querySelector("#vendorProfileFeatures").hidden = !isVendor;
  document.querySelector("#profileName").textContent = profile.full_name;
  document.querySelector("#dashboardWelcomeName").textContent = profile.full_name;
  document.querySelector("#accountWelcome").textContent = profile.role === "vendor"
    ? "Dashboard vendor"
    : "Dashboard pelanggan";
  document.querySelector("#profileUsername").textContent = profile.username
    ? `@${profile.username}`
    : "Belum diatur";
  document.querySelector("#profileEmail").textContent = profile.email;
  document.querySelector("#profileRole").textContent = accountRole;
  document.querySelector("#sidebarUserName").textContent = profile.full_name;
  document.querySelector("#sidebarUserRole").textContent = accountRole;
  setAvatarElement(document.querySelector("#sidebarAvatar"), profile, profile.full_name);
  document.querySelector("#sidebarVendorLink").hidden = profile.role !== "vendor";
  document.querySelector("#customerMetrics").hidden = profile.role !== "customer";
  document.querySelectorAll(".customer-dashboard-link").forEach((link) => {
    link.hidden = profile.role !== "customer";
  });
  const verificationBadge = document.querySelector("#accountVerificationBadge");
  verificationBadge.textContent = profile.email_confirmed ? "Email terverifikasi" : "Email belum terverifikasi";
  verificationBadge.classList.toggle("verified", profile.email_confirmed);
  document.querySelector("#profileRole").classList.toggle("vendor", profile.role === "vendor");
  setAvatarElement(document.querySelector("#profileAvatar"), profile, profile.full_name);
  setAvatarElement(profileAvatarPreview, profile, profile.full_name);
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
  customerFavoriteCount.textContent = String(favoriteIds.size);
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
  customerOrderCount.textContent = String(orders.length);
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
    const cancellable = ["draft", "waiting_confirmation", "waiting_payment", "paid", "confirmed"];
    if (cancellable.includes(order.status)) {
      const actions = document.createElement("div");
      actions.className = "admin-actions";
      const cancelButton = document.createElement("button");
      cancelButton.type = "button";
      cancelButton.className = "text-button";
      cancelButton.textContent = "Batalkan pesanan";
      cancelButton.addEventListener("click", async () => {
        if (!window.confirm(`Batalkan pesanan "${order.event_name}"?`)) return;
        cancelButton.disabled = true;
        try {
          await cancelMyOrder(order.id);
          await loadOrders(customerId);
        } catch (error) {
          window.alert(`Gagal membatalkan pesanan: ${error.message}`);
          cancelButton.disabled = false;
        }
      });
      actions.append(cancelButton);
      row.append(actions);
    }
    bookingList.append(row);
  }
}

async function loadQuotes(customerId) {
  const quotes = await getMyQuotations(customerId);
  customerQuoteCount.textContent = String(quotes.length);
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
