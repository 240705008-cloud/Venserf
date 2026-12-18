import { apiRequest } from "../lib/api.js";

export async function getSlotsForDate(serviceIds, date) {
  if (!serviceIds.length || !date) return [];
  const params = new URLSearchParams({
    serviceIds: serviceIds.join(","),
    date,
  });
  return apiRequest(`/slots?${params}`);
}

export async function createBooking({ event, items, vendorNotes }) {
  const result = await apiRequest("/bookings", {
    method: "POST",
    body: {
      event,
      items: items.map((item) => ({
        serviceId: item.serviceId,
        slotId: item.slotId,
        quantity: item.quantity,
      })),
      vendorNotes: vendorNotes.map((vendorNote) => ({
        vendorId: vendorNote.vendorId,
        note: vendorNote.note,
      })),
    },
  });
  return result.orderId;
}

export async function getMyOrders() {
  return apiRequest("/orders");
}

export async function cancelMyOrder(orderId) {
  return apiRequest(`/orders/${orderId}/cancel`, { method: "PATCH" });
}

export async function getMyQuotations() {
  return apiRequest("/quotations");
}

export async function acceptQuotation(quotationId) {
  return apiRequest(`/quotations/${quotationId}/accept`, { method: "POST" });
}

export async function createRfq(rfq) {
  return apiRequest("/rfqs", { method: "POST", body: rfq });
}

export async function getServicesForVendor() {
  return apiRequest("/vendor/services");
}

export async function saveService(serviceId, service) {
  return apiRequest(
    serviceId ? `/vendor/services/${serviceId}` : "/vendor/services",
    { method: serviceId ? "PUT" : "POST", body: service },
  );
}

export async function deleteService(serviceId) {
  return apiRequest(`/vendor/services/${serviceId}`, { method: "DELETE" });
}

export async function setServiceStatus(serviceId, isActive) {
  return apiRequest(`/vendor/services/${serviceId}/status`, {
    method: "PATCH",
    body: { is_active: isActive },
  });
}

export async function getSlotsForVendor() {
  return apiRequest("/vendor/slots");
}

export async function saveSlot(slotId, slot) {
  if (slotId) throw new Error("Slot yang sudah ada tidak dapat diubah dari dashboard.");
  return apiRequest("/vendor/slots", { method: "POST", body: slot });
}

export async function deleteSlot(slotId) {
  return apiRequest(`/vendor/slots/${slotId}`, { method: "DELETE" });
}

export async function getVendorInbox() {
  return apiRequest("/vendor/inbox");
}

export async function respondToBooking(orderItemId, accept) {
  return apiRequest(`/vendor/bookings/${orderItemId}`, {
    method: "PATCH",
    body: { accept },
  });
}

export async function sendQuotation(quotation) {
  return apiRequest("/vendor/quotations", { method: "POST", body: quotation });
}
