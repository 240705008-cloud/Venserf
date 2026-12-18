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

// Supabase Storage bisa belum punya bucket venserf-media (projek lama).
// Foto tetap bisa dipakai dengan versi kecil yang disimpan di data akun.
const DATA_URL_MAX_CHARS = 180_000;

function isStorageUnavailable(error) {
  const text = `${error?.message ?? ""} ${error?.code ?? ""}`.toLowerCase();
  return /bucket|nosuchbucket|storage|not found|404/.test(text);
}

async function shrinkImage(file, maxSide = 360, quality = 0.72) {
  validateImageFile(file);
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = objectUrl;
    await image.decode();
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Browser tidak mendukung pengolahan gambar.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    if (dataUrl.length > DATA_URL_MAX_CHARS) {
      throw new Error("Foto terlalu besar untuk disimpan di akun. Gunakan gambar yang lebih kecil.");
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

// Mengembalikan { url, persisted }. persisted=false berarti Storage belum siap
// dan gambar disimpan sebagai data URL pada metadata akun Supabase Auth.
export async function uploadImageWithFallback(file, folder = "misc") {
  try {
    return { url: await uploadImage(file, folder), persisted: true };
  } catch (error) {
    if (!isStorageUnavailable(error)) throw error;
    return { url: await shrinkImage(file), persisted: false };
  }
}
