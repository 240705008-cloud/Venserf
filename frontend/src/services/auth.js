import { supabase } from "../lib/supabase.js";
import { apiRequest } from "../lib/api.js";

function getClient() {
  if (!supabase) {
    throw new Error("Supabase belum dikonfigurasi. Isi variabel VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY.");
  }
  return supabase;
}

export async function getCurrentProfile() {
  const client = getClient();
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  if (!sessionData.session) return null;

  return apiRequest("/auth/me");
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
  const { data, error } = await getClient().auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
        username,
        phone,
        role,
        ...(vendorSignup ? { vendor_signup: vendorSignup } : {}),
      },
      emailRedirectTo: new URL("/account.html#profile", window.location.origin).href,
    },
  });
  if (error) throw error;
  return data;
}

export async function signIn(email, password) {
  const { data, error } = await getClient().auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signOut() {
  const { error } = await getClient().auth.signOut();
  if (error) throw error;
}

export async function updateCurrentProfile(profile) {
  return apiRequest("/auth/profile", { method: "PUT", body: profile });
}
