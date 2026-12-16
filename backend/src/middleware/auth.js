import { ApiError, createSupabaseClient } from "../lib/supabase.js";

export async function requireAuth(req, _res, next) {
  try {
    const authorization = req.get("authorization") ?? "";
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (!match) throw new ApiError(401, "Silakan masuk terlebih dahulu.");

    const token = match[1];
    const client = createSupabaseClient(token);
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) {
      throw new ApiError(401, "Sesi tidak valid atau sudah berakhir. Silakan masuk kembali.");
    }

    const { data: profile, error: profileError } = await client
      .from("profiles")
      .select("id, username, full_name, phone, address, bio, role")
      .eq("id", data.user.id)
      .single();
    if (profileError || !profile) {
      throw new ApiError(403, "Profil akun tidak ditemukan.");
    }

    req.supabase = client;
    req.user = data.user;
    req.profile = profile;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRole(role) {
  return (req, _res, next) => {
    if (req.profile?.role !== role) {
      next(new ApiError(403, "Akun Anda tidak memiliki akses ke fitur ini."));
      return;
    }
    next();
  };
}
