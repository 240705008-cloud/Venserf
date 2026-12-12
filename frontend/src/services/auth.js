import { supabase } from "../lib/supabase.js";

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

  const { data: profile, error } = await client
    .from("profiles")
    .select("id, full_name, role")
    .eq("id", sessionData.session.user.id)
    .single();

  if (error) throw error;
  return { ...profile, email: sessionData.session.user.email };
}

export async function signUp({ fullName, email, password, role }) {
  const { data, error } = await getClient().auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName, role } },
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
