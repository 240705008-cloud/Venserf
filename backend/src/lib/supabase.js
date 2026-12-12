import { createClient } from "@supabase/supabase-js";

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function isSupabaseConfigured() {
  return Boolean(
    process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY,
  );
}

export function createSupabaseClient(accessToken) {
  const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key } = process.env;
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
    const status = result.error.code === "42501"
      ? 403
      : result.error.code === "23505"
        ? 409
        : result.error.code === "23503"
          ? 409
          : 400;
    throw new ApiError(status, result.error.message);
  }
  return result.data;
}
