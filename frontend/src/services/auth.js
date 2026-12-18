import { supabase } from "../lib/supabase.js";
import { apiRequest } from "../lib/api.js";
import { cacheAvatar, getCachedAvatar } from "./profile-media.js";

function getClient() {
  if (!supabase) {
    throw new Error("Supabase belum dikonfigurasi. Isi variabel VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY.");
  }
  return supabase;
}

function profileFromSession(user) {
  const metadata = user.user_metadata ?? {};
  const emailPrefix = user.email?.split("@")[0] ?? "user";
  return {
    id: user.id,
    username: metadata.username ?? null,
    full_name: metadata.full_name ?? emailPrefix ?? "Pengguna Venserf",
    phone: metadata.phone ?? null,
    address: metadata.address ?? null,
    bio: metadata.bio ?? null,
    avatar_url: metadata.avatar_url ?? null,
    vendor_logo_url: metadata.vendor_logo_url ?? null,
    role: metadata.role === "vendor" ? "vendor" : "customer",
    email: user.email,
    email_confirmed: Boolean(user.email_confirmed_at),
    vendor_signup: metadata.role === "vendor" ? (metadata.vendor_signup ?? null) : null,
  };
}

export async function getCurrentProfile() {
  const client = getClient();
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  if (!sessionData.session) return null;

  const userId = sessionData.session.user.id;
  try {
    const profile = await apiRequest("/auth/me");
    if (!profile.avatar_url) {
      const cached = getCachedAvatar(userId);
      if (cached) profile.avatar_url = cached;
    }
    return profile;
  } catch (error) {
    // Akun Supabase sudah valid. Profil backend boleh gagal sementara
    // (misal migrasi belum jalan) tanpa menggagalkan login/daftar.
    console.warn("Gagal memuat profil dari API, memakai data sesi:", error);
    const fallback = profileFromSession(sessionData.session.user);
    if (!fallback.avatar_url) fallback.avatar_url = getCachedAvatar(userId);
    return fallback;
  }
}

export async function signUp({
  fullName,
  username,
  phone,
  email,
  password,
  role,
  vendorSignup,
}) {
  const signUpOptions = {
    data: {
      full_name: fullName,
      username,
      phone,
      role,
      ...(vendorSignup ? { vendor_signup: vendorSignup } : {}),
    },
    emailRedirectTo: new URL("/account.html#profile", window.location.origin).href,
  };

  const { data, error } = await getClient().auth.signUp({
    email,
    password,
    options: signUpOptions,
  });

  // Supabase kadang menyimpan user lebih dulu lalu gagal saat kirim email
  // (rate limit / confirm email masih aktif). Jangan laporkan sebagai gagal.
  if (error) {
    // Supabase bisa menyimpan user lebih dulu lalu mengembalikan error
    // (email rate limit, Confirm email, atau "User already registered").
    // Coba masuk dengan kredensial yang sama sebelum menyatakan gagal.
    try {
      return await signIn(email, password);
    } catch (signInError) {
      const signInMessage = String(signInError.message ?? "");
      if (/email not confirmed/i.test(signInMessage)) {
        return {
          ...data,
          session: null,
          pendingVerification: true,
          notice: signInMessage,
        };
      }
      throw error;
    }
  }

  if (!data.session) {
    try {
      return await signIn(email, password);
    } catch (signInError) {
      return {
        ...data,
        session: null,
        pendingVerification: true,
        notice: String(signInError.message ?? ""),
      };
    }
  }

  return data;
}

export async function signIn(email, password) {
  const { data, error } = await getClient().auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function sendPasswordReset(email) {
  const { error } = await getClient().auth.resetPasswordForEmail(email, {
    redirectTo: new URL("/account.html#reset-password", window.location.origin).href,
  });
  if (error) throw error;
}

export async function updatePassword(password) {
  const { data, error } = await getClient().auth.updateUser({ password });
  if (error) throw error;
  return data;
}

export function onPasswordRecovery(callback) {
  return getClient().auth.onAuthStateChange((event) => {
    if (event === "PASSWORD_RECOVERY") callback();
  });
}

export function onAuthStateChange(callback) {
  return getClient().auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });
}

export async function signOut() {
  const { error } = await getClient().auth.signOut();
  if (error) throw error;
}

export async function updateCurrentProfile(profile) {
  // Simpan juga di metadata akun supaya perubahan tetap terbaca walau kolom
  // opsional di tabel profiles belum tersedia di database produksi.
  const metadata = {};
  for (const field of ["username", "full_name", "phone", "address", "bio", "avatar_url", "vendor_logo_url"]) {
    if (Object.prototype.hasOwnProperty.call(profile, field)) {
      metadata[field] = profile[field] ?? null;
    }
  }
  if (Object.keys(metadata).length) {
    const { error: metadataError } = await getClient().auth.updateUser({ data: metadata });
    if (metadataError) throw metadataError;
  }
  return apiRequest("/auth/profile", { method: "PUT", body: profile });
}

// Metadata akun Supabase dipakai sebagai penyimpanan cadangan foto. Tidak
// memerlukan kolom baru di tabel profiles maupun bucket Storage.
export async function updateUserMedia(field, value) {
  const { data, error } = await getClient().auth.updateUser({
    data: { [field]: value ?? null },
  });
  if (error) throw error;
  return data?.user?.id ?? null;
}

export async function updateCurrentAvatar(avatarUrl) {
  const userId = await updateUserMedia("avatar_url", avatarUrl);
  cacheAvatar(userId, avatarUrl ?? null);
  try {
    return await apiRequest("/auth/avatar", {
      method: "PATCH",
      body: { avatar_url: avatarUrl ?? null },
    });
  } catch (error) {
    // Foto sudah tersimpan di metadata akun. Kegagalan sinkron ke tabel
    // profiles tidak boleh membuat foto hilang lagi di layar.
    return { avatar_url: avatarUrl ?? null, persisted: false, warning: error.message };
  }
}
