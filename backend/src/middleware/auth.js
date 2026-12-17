import { ApiError, createSupabaseClient } from "../lib/supabase.js";

export const FULL_PROFILE_COLUMNS = "id, username, full_name, phone, address, bio, role, avatar_url";
const MEDIUM_PROFILE_COLUMNS = "id, username, full_name, phone, address, bio, role";
export const MIN_PROFILE_COLUMNS = "id, full_name, role";

export function isMissingColumnError(error) {
  if (!error) return false;
  return error.code === "42703"
    || error.code === "PGRST204"
    || /does not exist|column .* not found/i.test(error.message ?? "");
}

function canRetryWithoutOptionalColumns(error) {
  return isMissingColumnError(error)
    || error?.code === "23505"
    || error?.code === "23514";
}

export function profileFromUser(user) {
  const metadata = user.user_metadata || {};
  const emailPrefix = user.email?.split("@")[0] || "user";
  return {
    id: user.id,
    username: metadata.username || null,
    full_name: metadata.full_name || emailPrefix || "Pengguna Venserf",
    phone: metadata.phone || null,
    address: metadata.address || null,
    bio: metadata.bio || null,
    avatar_url: metadata.avatar_url || null,
    role: metadata.role === "vendor" ? "vendor" : "customer",
  };
}

export function normalizeProfile(row) {
  return {
    id: row.id,
    username: row.username ?? null,
    full_name: row.full_name ?? "Pengguna Venserf",
    phone: row.phone ?? null,
    address: row.address ?? null,
    bio: row.bio ?? null,
    avatar_url: row.avatar_url ?? null,
    role: row.role ?? "customer",
  };
}

async function selectProfile(client, userId) {
  let result = await client
    .from("profiles")
    .select(FULL_PROFILE_COLUMNS)
    .eq("id", userId)
    .maybeSingle();

  // Migrasi lama belum punya avatar_url / username / phone / address / bio.
  if (isMissingColumnError(result.error)) {
    result = await client
      .from("profiles")
      .select(MEDIUM_PROFILE_COLUMNS)
      .eq("id", userId)
      .maybeSingle();
  }
  if (isMissingColumnError(result.error)) {
    result = await client
      .from("profiles")
      .select(MIN_PROFILE_COLUMNS)
      .eq("id", userId)
      .maybeSingle();
  }

  if (result.error) {
    console.warn("Profil tidak bisa dibaca, pakai metadata pengguna:", result.error.message);
    return null;
  }
  return result.data ? normalizeProfile(result.data) : null;
}

export async function insertProfile(client, user) {
  const metadata = user.user_metadata || {};
  const emailPrefix = user.email?.split("@")[0] || "user";
  const defaultUsername = metadata.username || `${emailPrefix}_${user.id.slice(0, 6)}`;
  const baseProfile = {
    id: user.id,
    full_name: metadata.full_name || defaultUsername,
    role: metadata.role || "customer",
  };
  const legacyProfile = {
    ...baseProfile,
    username: defaultUsername,
    phone: metadata.phone || null,
    address: metadata.address || null,
    bio: metadata.bio || null,
  };
  const fullProfile = {
    ...legacyProfile,
    avatar_url: metadata.avatar_url || null,
  };

  let result = await client
    .from("profiles")
    .upsert(fullProfile)
    .select(FULL_PROFILE_COLUMNS)
    .single();

  // Kolom avatar_url belum ada di migrasi lama: coba tanpa kolom tersebut.
  if (canRetryWithoutOptionalColumns(result.error)) {
    result = await client
      .from("profiles")
      .upsert(legacyProfile)
      .select(MEDIUM_PROFILE_COLUMNS)
      .single();
  }
  if (canRetryWithoutOptionalColumns(result.error)) {
    result = await client
      .from("profiles")
      .upsert(baseProfile)
      .select(MIN_PROFILE_COLUMNS)
      .single();
  }

  if (result.error || !result.data) {
    console.warn("Auto-create profil gagal, pakai metadata pengguna:", result.error?.message);
    return null;
  }
  return normalizeProfile(result.data);
}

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

    let profile = await selectProfile(client, data.user.id);
    if (!profile) {
      profile = await insertProfile(client, data.user);
    }
    if (!profile) {
      profile = profileFromUser(data.user);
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
