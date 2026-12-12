import { supabase } from "./supabase.js";

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");

export async function apiRequest(path, { method = "GET", body } = {}) {
  if (!supabase) {
    throw new Error(
      "Supabase belum dikonfigurasi. Isi VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY di frontend/.env.local.",
    );
  }

  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;

  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (data.session?.access_token) {
    headers.Authorization = `Bearer ${data.session.access_token}`;
  }

  const response = await fetch(`${apiBaseUrl}/api${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const result = response.status === 204 ? null : await response.json();
  if (!response.ok) {
    throw new Error(result?.error ?? `Permintaan gagal (${response.status}).`);
  }
  return result;
}
