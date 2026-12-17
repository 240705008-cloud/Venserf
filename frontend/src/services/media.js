import { supabase } from "../lib/supabase.js";

export const MEDIA_BUCKET = "venserf-media";
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function validateImageFile(file) {
  if (!file) throw new Error("Pilih file gambar terlebih dahulu.");
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error("Format gambar harus JPG, PNG, atau WebP.");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error("Ukuran gambar maksimal 5 MB.");
  }
  return file;
}

export async function uploadImage(file, folder = "misc") {
  if (!supabase) {
    throw new Error("Supabase belum dikonfigurasi. Isi VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY.");
  }
  validateImageFile(file);
  const { data, error: userError } = await supabase.auth.getUser();
  if (userError || !data.user) throw new Error("Masuk terlebih dahulu untuk mengunggah gambar.");

  const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const safeFolder = String(folder).replace(/[^a-z0-9-]/gi, "") || "misc";
  const path = `${data.user.id}/${safeFolder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`;
  const { error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;

  const publicUrl = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path).data?.publicUrl;
  if (!publicUrl) throw new Error("URL gambar tidak dapat dibuat.");
  return publicUrl;
}
