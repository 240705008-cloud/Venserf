import {
  deleteReview,
  getReviews,
  getVendorDetail,
  submitReview,
  updateReview,
} from "../services/social.js";
import { uploadImageWithFallback } from "../services/media.js";
import { contactLinks, createAvatar, openLightbox } from "./media.js";

function stars(rating) {
  const value = Number(rating) || 0;
  return `${"★".repeat(value)}${"☆".repeat(5 - value)}`;
}

function formatPrice(price) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(price);
}

export function createVendorDialog({ getProfile, openChat, onAddToCart, onError, root = null }) {
  // root diberikan → render sebagai halaman penuh (bukan modal).
  const inline = Boolean(root);
  const dialog = inline ? null : document.createElement("dialog");
  const host = inline ? root : dialog;

  if (!inline) {
    dialog.className = "app-dialog vendor-dialog";
    dialog.setAttribute("aria-label", "Detail vendor");
    dialog.innerHTML = `
      <div class="dialog-content">
        <button type="button" class="dialog-close" aria-label="Tutup detail vendor">×</button>
        <div id="vendorDetailBody"><p class="vendor-message">Memuat detail vendor...</p></div>
      </div>
    `;
    document.body.append(dialog);
  }

  const body = host.querySelector("#vendorDetailBody");
  const closeDetail = () => { if (dialog) dialog.close(); };
  if (!inline) {
    host.querySelector(".dialog-close").addEventListener("click", closeDetail);
    host.addEventListener("click", (event) => {
      if (event.target === host) closeDetail();
    });
  }

  const report = (error) => {
    if (onError) onError(error);
    else console.error("Detail vendor gagal:", error);
  };

  function renderGallery(vendor) {
    const images = [];
    for (const service of vendor.services ?? []) {
      if (service.image_url) images.push({ url: service.image_url, caption: service.name });
      for (const image of service.service_images ?? []) {
        images.push({ url: image.image_url, caption: image.caption || service.name });
      }
    }
    if (!images.length) return "";
    const main = images[0].url;
    const thumbs = images.map((image, index) => `
      <button type="button" class="${index === 0 ? "active" : ""}" data-index="${index}" aria-label="Lihat foto ${index + 1}">
        <img src="${image.url}" alt="" />
      </button>
    `).join("");
    return `
      <section class="vendor-section">
        <h3>Galeri produk</h3>
        <img class="gallery-main" src="${main}" alt="${vendor.name}" />
        <div class="gallery-thumbs">${thumbs}</div>
        <p class="upload-hint">Klik gambar untuk memperbesar. ${images.length} foto tersedia.</p>
      </section>
    `;
  }

  function renderReviews(vendor, reviews, profile) {
    const average = reviews.length
      ? reviews.reduce((sum, review) => sum + Number(review.rating), 0) / reviews.length
      : null;
    const summary = average === null
      ? "Belum ada ulasan"
      : `★ ${average.toFixed(1)} · ${reviews.length} ulasan`;
    const items = reviews.map((review) => {
      const isOwn = profile?.role === "customer" && profile.id && review.customerId === profile.id;
      return `
      <article class="review-item">
        ${createAvatarOuter(review.customer?.avatar_url, review.customer?.full_name)}
        <div class="review-item-body">
          <div class="review-item-head">
            <strong>${escapeHtml(review.customer?.full_name ?? "Pengguna Venserf")}</strong>
            <span class="review-stars">${stars(review.rating)}</span>
            <time>${new Date(review.created_at).toLocaleDateString("id-ID")}</time>
          </div>
          ${review.title ? `<p><strong>${escapeHtml(review.title)}</strong></p>` : ""}
          ${review.comment ? `<p>${escapeHtml(review.comment)}</p>` : ""}
          ${review.image_url ? `<img class="review-photo" src="${review.image_url}" alt="Foto hasil acara" />` : ""}
          ${isOwn ? `
            <div class="review-actions">
              <button type="button" class="text-button" data-review-edit="${review.id}">Ubah</button>
              <button type="button" class="text-button" data-review-delete="${review.id}">Hapus</button>
            </div>
          ` : ""}
        </div>
      </article>
    `;
    }).join("");
    const form = profile?.role === "customer"
      ? `
        <form class="review-form" id="vendorReviewForm">
          <h4>Beri ulasan untuk ${escapeHtml(vendor.name)}</h4>
          <div class="star-picker" role="radiogroup" aria-label="Rating bintang">
            ${[5, 4, 3, 2, 1].map((value) => `
              <input type="radio" id="star-${value}" name="rating" value="${value}" ${value === 5 ? "checked" : ""} />
              <label for="star-${value}" title="${value} bintang">★</label>
            `).join("")}
          </div>
          <label>Judul ulasan<input name="title" maxlength="120" placeholder="Pengalaman acara Anda" /></label>
          <label>Komentar<textarea name="comment" rows="3" maxlength="1000" placeholder="Ceritakan kualitas layanan vendor"></textarea></label>
          <label>Foto hasil acara (opsional)<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" /></label>
          <button class="primary-button" type="submit">Kirim ulasan</button>
        </form>
      `
      : profile
        ? "<p class=\"upload-hint\">Hanya akun pelanggan yang dapat memberi ulasan.</p>"
        : `<p class="upload-hint"><a href="/account.html#login">Masuk</a> untuk memberi ulasan.</p>`;

    return `
      <section class="vendor-section">
        <h3>Ulasan · <span class="review-stars">${summary}</span></h3>
        ${items || '<p class="upload-hint">Belum ada ulasan untuk vendor ini.</p>'}
        ${form}
      </section>
    `;
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[character]);
  }

  function createAvatarOuter(url, name) {
    const element = createAvatar(url, name ?? "Pengguna Venserf", "avatar avatar-sm");
    return element.outerHTML;
  }

  function bindGallery(vendor) {
    const images = [];
    for (const service of vendor.services ?? []) {
      if (service.image_url) images.push(service.image_url);
      for (const image of service.service_images ?? []) images.push(image.image_url);
    }
    const mainImage = body.querySelector(".gallery-main");
    if (mainImage) {
      mainImage.addEventListener("click", () => openLightbox(images, 0));
      body.querySelectorAll(".gallery-thumbs button").forEach((button) => {
        button.addEventListener("click", () => {
          const index = Number(button.dataset.index);
          mainImage.src = images[index];
          body.querySelectorAll(".gallery-thumbs button").forEach((item) => item.classList.remove("active"));
          button.classList.add("active");
        });
      });
    }
    body.querySelectorAll(".review-photo").forEach((image) => {
      image.addEventListener("click", () => openLightbox([image.src], 0));
    });
  }

  function bindReviewForm(vendor) {
    const form = body.querySelector("#vendorReviewForm");
    if (!form) return;
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const submitButton = form.querySelector('button[type="submit"]');
      submitButton.disabled = true;
      try {
        const file = data.get("photo");
        const imageUrl = file && file.size > 0
          ? (await uploadImageWithFallback(file, "reviews")).url
          : null;
        await submitReview({
          vendor_id: vendor.id,
          rating: Number(data.get("rating")),
          title: String(data.get("title")).trim() || null,
          comment: String(data.get("comment")).trim() || null,
          image_url: imageUrl,
        });
        await refreshReviews();
      } catch (error) {
        report(error);
      } finally {
        submitButton.disabled = false;
      }
    });
  }

  let activeVendor = null;
  let activeReviews = [];

  function openReviewEditor(button) {
    const reviewId = Number(button.dataset.reviewEdit);
    const review = activeReviews.find((item) => item.id === reviewId);
    if (!review) return;
    const article = button.closest(".review-item");
    const content = article.querySelector(".review-item-body");
    content.innerHTML = `
      <form class="review-form review-edit-form">
        <h4>Ubah ulasan</h4>
        <label>Rating<select name="rating">
          ${[5, 4, 3, 2, 1].map((value) => `<option value="${value}" ${value === Number(review.rating) ? "selected" : ""}>${value} bintang</option>`).join("")}
        </select></label>
        <label>Judul ulasan<input name="title" maxlength="120" value="${escapeHtml(review.title ?? "")}" /></label>
        <label>Komentar<textarea name="comment" rows="3" maxlength="1000">${escapeHtml(review.comment ?? "")}</textarea></label>
        <div class="admin-actions">
          <button class="primary-button" type="submit">Simpan perubahan</button>
          <button type="button" class="text-button" data-review-cancel>Batal</button>
        </div>
      </form>
    `;
    content.querySelector("[data-review-cancel]").addEventListener("click", () => {
      content.innerHTML = reviewMarkup(review, true);
      bindReviewActions();
    });
    content.querySelector("form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const submitButton = event.currentTarget.querySelector('button[type="submit"]');
      submitButton.disabled = true;
      try {
        await updateReview(reviewId, {
          rating: Number(data.get("rating")),
          title: String(data.get("title")).trim() || null,
          comment: String(data.get("comment")).trim() || null,
        });
        await refreshReviews();
      } catch (error) {
        report(error);
        submitButton.disabled = false;
      }
    });
  }

  function reviewMarkup(review, isOwn) {
    return `
      <div class="review-item-head">
        <strong>${escapeHtml(review.customer?.full_name ?? "Pengguna Venserf")}</strong>
        <span class="review-stars">${stars(review.rating)}</span>
        <time>${new Date(review.created_at).toLocaleDateString("id-ID")}</time>
      </div>
      ${review.title ? `<p><strong>${escapeHtml(review.title)}</strong></p>` : ""}
      ${review.comment ? `<p>${escapeHtml(review.comment)}</p>` : ""}
      ${review.image_url ? `<img class="review-photo" src="${review.image_url}" alt="Foto hasil acara" />` : ""}
      ${isOwn ? `
        <div class="review-actions">
          <button type="button" class="text-button" data-review-edit="${review.id}">Ubah</button>
          <button type="button" class="text-button" data-review-delete="${review.id}">Hapus</button>
        </div>
      ` : ""}
    `;
  }

  async function refreshReviews() {
    if (!activeVendor) return;
    const [reviews, profile] = await Promise.all([getReviews(activeVendor.id), getProfile()]);
    activeReviews = reviews;
    body.innerHTML = renderBody(activeVendor, reviews, profile);
    bindVendorBody(activeVendor);
  }

  function bindReviewActions() {
    body.querySelectorAll("[data-review-delete]").forEach((button) => {
      button.addEventListener("click", async () => {
        if (!window.confirm("Hapus ulasan ini?")) return;
        try {
          await deleteReview(Number(button.dataset.reviewDelete));
          await refreshReviews();
        } catch (error) {
          report(error);
        }
      });
    });
    body.querySelectorAll("[data-review-edit]").forEach((button) => {
      button.addEventListener("click", () => openReviewEditor(button));
    });
  }

  function bindVendorBody(vendor) {
    bindGallery(vendor);
    bindReviewForm(vendor);
    bindReviewActions();
    body.querySelector("#vendorChatButton")?.addEventListener("click", () => {
      closeDetail();
      openChat({ vendorId: vendor.id, vendorName: vendor.name });
    });
    body.querySelectorAll("[data-add-service]").forEach((button) => {
      button.addEventListener("click", () => {
        const service = (vendor.services ?? []).find((item) => item.id === Number(button.dataset.addService));
        if (service && onAddToCart) onAddToCart(vendor, service);
      });
    });
    body.querySelectorAll("[data-chat-service]").forEach((button) => {
      button.addEventListener("click", () => {
        closeDetail();
        openChat({
          vendorId: vendor.id,
          vendorName: vendor.name,
          serviceId: Number(button.dataset.chatService),
        });
      });
    });
  }

  function renderBody(vendor, reviews, profile) {
    const links = contactLinks(vendor, vendor.services?.[0]?.name);
    const contact = links.length
      ? `<div class="contact-links">${links.map((link) => `<a class="contact-chip" href="${link.href}" target="_blank" rel="noopener">${escapeHtml(link.label)}</a>`).join("")}</div>`
      : '<p class="contact-empty">Vendor belum mengisi kanal kontak eksternal. Gunakan chat dalam platform.</p>';
    const services = (vendor.services ?? []).map((service) => `
      <div class="service-mini">
        <div><strong>${escapeHtml(service.name)}</strong><span>${formatPrice(service.price)} / ${escapeHtml(service.price_unit)}</span></div>
        <div class="service-mini-actions">
          ${onAddToCart ? `<button type="button" class="service-add" data-add-service="${service.id}">Tambah</button>` : ""}
          <button type="button" class="text-button" data-chat-service="${service.id}">Chat paket ini</button>
        </div>
      </div>
    `).join("");
    return `
      <div class="vendor-dialog-head">
        ${createAvatarOuter(vendor.logo_url, vendor.name).replace("avatar avatar-sm", "avatar avatar-lg")}
        <div>
          <h2>${escapeHtml(vendor.name)}</h2>
          <p>${escapeHtml(vendor.service_categories?.name ?? "Vendor")} · ${escapeHtml(vendor.location)}${vendor.is_verified ? " · ✓ Terverifikasi" : ""}</p>
        </div>
        <button type="button" class="primary-button" id="vendorChatButton" style="margin-left:auto">Chat vendor</button>
      </div>
      <section class="vendor-section"><h3>Kontak</h3>${contact}</section>
      ${renderGallery(vendor)}
      <section class="vendor-section">
        <h3>Layanan &amp; paket</h3>
        ${services || '<p class="upload-hint">Belum ada layanan aktif.</p>'}
      </section>
      ${renderReviews(vendor, reviews, profile)}
    `;
  }

  async function open(vendorId) {
    if (dialog) dialog.showModal();
    body.innerHTML = '<p class="vendor-message">Memuat detail vendor...</p>';
    try {
      const [vendor, reviews, profile] = await Promise.all([
        getVendorDetail(vendorId),
        getReviews(vendorId),
        getProfile(),
      ]);
      activeVendor = vendor;
      activeReviews = reviews;
      body.innerHTML = renderBody(vendor, reviews, profile);
      bindVendorBody(vendor);
    } catch (error) {
      body.innerHTML = `<p class="vendor-message vendor-error">Detail vendor gagal dimuat: ${escapeHtml(error.message)}</p>`;
      report(error);
    }
  }

  return { open, close: closeDetail };
}
