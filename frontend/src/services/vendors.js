import { apiRequest } from "../lib/api.js";

export async function getVendorCatalog() {
  return apiRequest("/vendors");
}

export async function getMyVendor() {
  return apiRequest("/vendor/profile");
}

export async function saveMyVendor(_vendorId, vendor) {
  return apiRequest("/vendor/profile", { method: "PUT", body: vendor });
}

export async function getServiceCategories() {
  return apiRequest("/categories");
}

