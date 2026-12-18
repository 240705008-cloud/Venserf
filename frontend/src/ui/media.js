export function initials(name) {
  const parts = String(name ?? "Vendor").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "V";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toLocaleUpperCase("id");
}

export function createAvatar(url, name, className = "avatar") {
  const element = document.createElement("span");
  element.className = className;
  const fallback = () => {
    element.replaceChildren(document.createTextNode(initials(name)));
    element.classList.remove("has-image");
  };
  if (url && (/^https?:\/\//i.test(url) || /^data:image\//i.test(url))) {
    const image = document.createElement("img");
    image.src = url;
    image.alt = "";
    image.addEventListener("error", fallback, { once: true });
    element.append(image);
    element.classList.add("has-image");
  } else {
    fallback();
  }
  return element;
}

export function openLightbox(urls, startIndex = 0) {
  const images = urls.filter((url) => /^(https?:\/\/|data:image\/)/i.test(url));
  if (!images.length) return () => {};

  let index = Math.max(0, Math.min(startIndex, images.length - 1));
  const overlay = document.createElement("div");
  overlay.className = "media-lightbox";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Galeri gambar");
  overlay.innerHTML = `
    <button type="button" class="lightbox-close" aria-label="Tutup galeri">×</button>
    <button type="button" class="lightbox-nav lightbox-prev" aria-label="Gambar sebelumnya">‹</button>
    <img class="lightbox-image" alt="Foto produk" />
    <button type="button" class="lightbox-nav lightbox-next" aria-label="Gambar berikutnya">›</button>
    <span class="lightbox-counter"></span>
  `;
  const image = overlay.querySelector(".lightbox-image");
  const counter = overlay.querySelector(".lightbox-counter");

  const render = () => {
    image.src = images[index];
    counter.textContent = `${index + 1} / ${images.length}`;
  };
  const close = () => {
    document.removeEventListener("keydown", onKey);
    overlay.remove();
    document.body.style.overflow = "";
  };
  const move = (step) => {
    index = (index + step + images.length) % images.length;
    render();
  };
  const onKey = (event) => {
    if (event.key === "Escape") close();
    if (event.key === "ArrowLeft") move(-1);
    if (event.key === "ArrowRight") move(1);
  };

  overlay.querySelector(".lightbox-close").addEventListener("click", close);
  overlay.querySelector(".lightbox-prev").addEventListener("click", () => move(-1));
  overlay.querySelector(".lightbox-next").addEventListener("click", () => move(1));
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
  });
  document.addEventListener("keydown", onKey);
  document.body.style.overflow = "hidden";
  render();
  document.body.append(overlay);
  overlay.querySelector(".lightbox-close").focus();
  return close;
}

export function normalizeWhatsApp(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("620")) return digits;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

function httpUrl(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  return /^https?:\/\//i.test(text) ? text : `https://${text.replace(/^@/, "")}`;
}

export function contactLinks(vendor, context = "") {
  const message = context
    ? `Halo ${vendor.name}, saya tertarik dengan ${context} dan ingin tahu lebih lanjut via Venserf.`
    : `Halo ${vendor.name}, saya ingin menanyakan layanan Anda via Venserf.`;
  const encoded = encodeURIComponent(message);
  const links = [];
  const whatsapp = normalizeWhatsApp(vendor.whatsapp);
  if (whatsapp) links.push({ label: "WhatsApp", href: `https://wa.me/${whatsapp}?text=${encoded}`, kind: "whatsapp" });
  if (vendor.contact_email) {
    links.push({
      label: "Gmail",
      href: `mailto:${vendor.contact_email}?subject=${encodeURIComponent(`Pertanyaan Venserf untuk ${vendor.name}`)}&body=${encoded}`,
      kind: "email",
    });
  }
  const instagram = String(vendor.instagram ?? "").replace(/^@/, "").trim();
  if (instagram) links.push({ label: "Instagram", href: `https://instagram.com/${instagram}`, kind: "instagram" });
  if (vendor.telegram) links.push({ label: "Telegram", href: `https://t.me/${String(vendor.telegram).replace(/^@/, "")}`, kind: "telegram" });
  if (vendor.tiktok) links.push({ label: "TikTok", href: `https://www.tiktok.com/@${String(vendor.tiktok).replace(/^@/, "")}`, kind: "tiktok" });
  if (vendor.website) links.push({ label: "Website", href: httpUrl(vendor.website), kind: "website" });
  return links;
}
