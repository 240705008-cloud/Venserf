import { supabase } from "../lib/supabase.js";

function getClient() {
  if (!supabase) {
    throw new Error("Supabase belum dikonfigurasi. Isi VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY di .env.local.");
  }

  return supabase;
}

export async function getVendorCatalog() {
  const { data, error } = await getClient()
    .from("vendors")
    .select("id, name, location, description, is_verified, service_categories(name), services!inner(id, name, price, price_unit, minimum_order, image_url, is_active), reviews(rating)")
    .eq("is_active", true)
    .eq("services.is_active", true)
    .order("name");

  if (error) throw error;
  return data;
}

export async function getMyVendor() {
  const client = getClient();
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) throw new Error("Silakan masuk terlebih dahulu.");

  const { data, error } = await client
    .from("vendors")
    .select("id, name, category_id, location, description, phone, is_verified, is_active")
    .eq("owner_id", authData.user.id)
    .maybeSingle();
  if (error) throw error;
  return { vendor: data, user: authData.user };
}

export async function saveMyVendor(vendorId, vendor) {
  const client = getClient();
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) throw new Error("Silakan masuk terlebih dahulu.");

  const result = vendorId
    ? await client.from("vendors").update(vendor).eq("id", vendorId)
    : await client.from("vendors").insert({ ...vendor, owner_id: authData.user.id });
  if (result.error) throw result.error;
}

export async function getServiceCategories() {
  const { data, error } = await getClient()
    .from("service_categories")
    .select("id, name")
    .order("name");

  if (error) throw error;
  return data;
}

