import { createClient } from "@supabase/supabase-js";

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL?.trim();
  const key = (
    process.env.SUPABASE_PUBLISHABLE_KEY
    ?? process.env.SUPABASE_ANON_KEY
  )?.trim();
  return { url, key };
}

export function isSupabaseConfigured() {
  const { url, key } = getSupabaseConfig();
  return Boolean(url && key);
}

export function createSupabaseClient(accessToken) {
  const { url, key } = getSupabaseConfig();
  if (!url || !key) {
    throw new ApiError(
      503,
      "Backend belum dikonfigurasi. Isi SUPABASE_URL dan SUPABASE_PUBLISHABLE_KEY di backend/.env.",
    );
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    ...(accessToken
      ? { global: { headers: { Authorization: `Bearer ${accessToken}` } } }
      : {}),
  });
}

export function getDataOrThrow(result) {
  if (result.error) {
    const code = result.error.code ?? "unknown";
    console.error("Supabase query failed:", code);

    if (code === "42501") {
      throw new ApiError(403, "Anda tidak memiliki izin untuk melakukan tindakan ini.");
    }
    if (code === "PGRST116") {
      throw new ApiError(404, "Data tidak ditemukan.");
    }
    if (code === "23505" || code === "23503") {
      throw new ApiError(409, "Operasi bertentangan dengan data yang sudah ada.");
    }
    if (code.startsWith("22") || code === "23514" || code === "23502") {
      throw new ApiError(400, "Data yang dikirim tidak valid.");
    }
    throw new ApiError(502, "Database tidak dapat memproses permintaan.");
  }
  return result.data;
}
