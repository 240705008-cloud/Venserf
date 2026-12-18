import { apiRequest } from "../lib/api.js";

export function getVendorDetail(vendorId) {
  return apiRequest(`/vendors/${vendorId}`).then((result) => result.vendor);
}

export function getReviews(vendorId) {
  return apiRequest(`/reviews?vendorId=${vendorId}`);
}

export function submitReview(payload) {
  return apiRequest("/reviews", { method: "POST", body: payload });
}

export function updateReview(reviewId, payload) {
  return apiRequest(`/reviews/${reviewId}`, { method: "PATCH", body: payload });
}

export function deleteReview(reviewId) {
  return apiRequest(`/reviews/${reviewId}`, { method: "DELETE" });
}

export function getVendorContacts() {
  return apiRequest("/vendor/contacts");
}

export function saveVendorContacts(payload) {
  return apiRequest("/vendor/contacts", { method: "PUT", body: payload });
}

export function getServiceImages(serviceId) {
  return apiRequest(`/vendor/services/${serviceId}/images`);
}

export function saveServiceImages(serviceId, images) {
  return apiRequest(`/vendor/services/${serviceId}/images`, {
    method: "PUT",
    body: { images },
  });
}

export function getConversations() {
  return apiRequest("/conversations");
}

export function startConversation(payload) {
  return apiRequest("/conversations", { method: "POST", body: payload });
}

export function getMessages(conversationId) {
  return apiRequest(`/conversations/${conversationId}/messages`);
}

export function sendMessage(conversationId, body) {
  return apiRequest(`/conversations/${conversationId}/messages`, {
    method: "POST",
    body: { body },
  });
}

export function markConversationRead(conversationId) {
  return apiRequest(`/conversations/${conversationId}/read`, { method: "PATCH" });
}
