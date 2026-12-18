"""Generate 1080x1080 promotional posters for the 20 seeded Venserf vendors.

Usage: python marketing/generate_posters.py
Output: marketing/promo/<no>-<slug>.png

Fallback for environments where the AI image generator is unavailable:
posters are drawn programmatically with Pillow (no external API needed).
"""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "promo"
OUT.mkdir(parents=True, exist_ok=True)

W = H = 1080
FONT_DIR = Path("C:/Windows/Fonts")
BOLD = str(FONT_DIR / "arialbd.ttf")
REG = str(FONT_DIR / "arial.ttf")

GREEN_DARK = (12, 42, 33)
GREEN = (26, 67, 53)
GOLD = (229, 184, 66)
CREAM = (247, 243, 233)
MUTED = (176, 198, 187)

THEMES = {
    "Katering": ((196, 106, 60), (240, 173, 103)),
    "Venue": ((46, 104, 120), (110, 175, 186)),
    "Pemateri & MC": ((105, 74, 140), (171, 140, 203)),
    "Dekorasi & Dekor": ((150, 70, 92), (226, 148, 168)),
}

VENDORS = [
    ("01", "Cahaya Senja Decor", "Dekorasi & Dekor", "Langsa", "Paket Dekorasi Pernikahan", 3250000, "paket"),
    ("02", "Dapur Rasa Aceh", "Katering", "Banda Aceh", "Paket Nasi Kotak Rapat", 128000, "porsi"),
    ("03", "Gedung Teungku Chik", "Venue", "Aceh Besar", "Sewa Aula Setengah Hari", 1900000, "paket"),
    ("04", "Ballroom Ujong", "Venue", "Langsa", "Sewa Ballroom Full Day", 4250000, "paket"),
    ("05", "Bumbu Kuala Catering", "Katering", "Meulaboh", "Paket Nasi Kotak Rapat", 128000, "porsi"),
    ("06", "Aula Serambi Hall", "Venue", "Banda Aceh", "Sewa Aula Setengah Hari", 1800000, "paket"),
    ("07", "Studio Narasumber Aceh", "Pemateri & MC", "Aceh Besar", "MC Acara Profesional", 1150000, "sesi"),
    ("08", "Talkshow Serambi", "Pemateri & MC", "Sigli", "MC Acara Profesional", 950000, "sesi"),
    ("09", "Dekor Melati", "Dekorasi & Dekor", "Meulaboh", "Dekorasi Booth & Backdrop", 1250000, "paket"),
    ("10", "MC Rahmawati", "Pemateri & MC", "Banda Aceh", "Sesi Pemateri Seminar", 1850000, "sesi"),
    ("11", "Pemateri Inspira", "Pemateri & MC", "Lhokseumawe", "MC Acara Profesional", 950000, "sesi"),
    ("12", "Aceh Decor Atelier", "Dekorasi & Dekor", "Banda Aceh", "Dekorasi Booth & Backdrop", 1350000, "paket"),
    ("13", "MC Andi Pratama", "Pemateri & MC", "Banda Aceh", "MC Acara Profesional", 950000, "sesi"),
    ("14", "Katering Lambeut", "Katering", "Aceh Besar", "Paket Prasmanan Pernikahan", 385000, "porsi"),
    ("15", "Sajian Sederhana", "Katering", "Sigli", "Paket Nasi Kotak Rapat", 28000, "porsi"),
    ("16", "Rumoh Hias", "Dekorasi & Dekor", "Banda Aceh", "Dekorasi Booth & Backdrop", 1300000, "paket"),
    ("17", "Citarasa Nusantara", "Katering", "Lhokseumawe", "Paket Nasi Kotak Rapat", 78000, "porsi"),
    ("18", "Bunga & Lampu Studio", "Dekorasi & Dekor", "Aceh Besar", "Dekorasi Booth & Backdrop", 1450000, "paket"),
    ("19", "Rumoh Gadang Venue", "Venue", "Banda Aceh", "Sewa Ballroom Full Day", 4350000, "paket"),
    ("20", "Taman Meuligoe", "Venue", "Tapaktuan", "Sewa Aula Setengah Hari", 1900000, "paket"),
]


def slug(text):
    text = text.lower().replace("&", "dan")
    return "".join(c if c.isalnum() else "-" for c in text).strip("-")


def rupiah(n):
    return "Rp " + f"{n:,}".replace(",", ".")


def font(size, bold=False):
    return ImageFont.truetype(BOLD if bold else REG, size)


def fit_font(text, max_width, start, bold=True):
    size = start
    while size > 24:
        f = font(size, bold)
        if f.getlength(text) <= max_width:
            return f
        size -= 2
    return font(24, bold)


def center_text(d, y, text, f, fill, width=W):
    box = d.textbbox((0, 0), text, font=f)
    d.text(((width - (box[2] - box[0])) / 2 - box[0], y), text, font=f, fill=fill)


def gradient_vertical(img, top, bottom):
    d = ImageDraw.Draw(img)
    for y in range(H):
        t = y / (H - 1)
        c = tuple(int(top[i] * (1 - t) + bottom[i] * t) for i in range(3))
        d.line([(0, y), (W, y)], fill=c)


def draw_illustration(d, category, box):
    x0, y0, x1, y1 = box
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
    dark, light = THEMES[category]

    if category == "Katering":
        d.ellipse((cx - 205, cy - 145, cx + 205, cy + 175), fill=(250, 248, 242))
        d.ellipse((cx - 165, cy - 105, cx + 165, cy + 135), fill=(233, 227, 213))
        d.ellipse((cx - 120, cy - 60, cx + 40, cy + 90), fill=(252, 250, 244))
        d.ellipse((cx + 45, cy - 75, cx + 135, cy + 5), fill=(191, 78, 58))
        d.ellipse((cx + 30, cy + 15, cx + 130, cy + 95), fill=(226, 158, 66))
        d.ellipse((cx - 130, cy + 70, cx - 50, cy + 130), fill=(91, 143, 84))
        for dx in (-70, -40, -10):
            d.ellipse((cx + dx - 8, cy - 30, cx + dx + 8, cy - 14), fill=(90, 150, 80))
    elif category == "Venue":
        d.rounded_rectangle((cx - 220, cy - 145, cx + 220, cy - 25), radius=12, fill=(250, 248, 242))
        d.rectangle((cx - 180, cy - 110, cx + 180, cy - 55), fill=dark)
        for row in range(3):
            for col in range(6):
                x = cx - 195 + col * 68
                y = cy + 10 + row * 52
                d.rounded_rectangle((x, y, x + 46, y + 34), radius=8, fill=light)
                d.rectangle((x + 6, y + 34, x + 10, y + 46), fill=(250, 248, 242))
                d.rectangle((x + 36, y + 34, x + 40, y + 46), fill=(250, 248, 242))
        for x in range(cx - 200, cx + 220, 70):
            d.line((x, cy - 190, x, cy - 165), fill=GOLD, width=3)
            d.ellipse((x - 9, cy - 168, x + 9, cy - 150), fill=GOLD)
    elif category == "Pemateri & MC":
        d.rounded_rectangle((cx - 120, cy + 10, cx + 120, cy + 160), radius=10, fill=(250, 248, 242))
        d.polygon([(cx - 145, cy + 10), (cx + 145, cy + 10), (cx + 120, cy + 160), (cx - 120, cy + 160)], fill=dark)
        d.rounded_rectangle((cx - 16, cy - 120, cx + 16, cy + 40), radius=14, fill=(250, 248, 242))
        d.ellipse((cx - 32, cy - 160, cx + 32, cy - 96), fill=GOLD)
        for r in (70, 100, 130):
            d.arc((cx - r, cy - 160 - r, cx + r, cy - 160 + r), 20, 160, fill=GOLD, width=5)
    else:  # Dekorasi
        for ox, oy, scale in [(-150, -40, 1.0), (0, -90, 1.25), (150, -20, 0.9)]:
            fx, fy = cx + ox, cy + oy
            for a in range(0, 360, 60):
                import math
                rad = math.radians(a)
                px = fx + math.cos(rad) * 42 * scale
                py = fy + math.sin(rad) * 42 * scale
                d.ellipse((px - 26 * scale, py - 26 * scale, px + 26 * scale, py + 26 * scale),
                          fill=light)
            d.ellipse((fx - 26 * scale, fy - 26 * scale, fx + 26 * scale, fy + 26 * scale), fill=GOLD)
        for i in range(9):
            x = cx - 200 + i * 50
            y = cy + 100 + (i % 3) * 18
            d.line((x, cy + 60, x, y), fill=GOLD, width=3)
            d.ellipse((x - 10, y, x + 10, y + 20), fill=GOLD)


def poster(v):
    no, name, category, location, service, price, unit = v
    img = Image.new("RGB", (W, H))
    gradient_vertical(img, GREEN_DARK, GREEN)
    d = ImageDraw.Draw(img)

    # Decorative rings
    d.ellipse((-160, -160, 260, 260), outline=(40, 82, 66), width=3)
    d.ellipse((W - 240, H - 240, W + 160, H + 160), outline=(40, 82, 66), width=3)

    # Brand badge
    d.rounded_rectangle((60, 52, 356, 108), radius=28, fill=GOLD)
    d.text((118, 64), "VENSERF", font=font(34, True), fill=GREEN_DARK)
    d.text((380, 66), "JASA ACARA", font=font(28), fill=MUTED)
    d.text((60, 150), f"KATEGORI  •  {category.upper()}", font=font(26, True), fill=GOLD)

    # Illustration panel
    panel = (70, 205, W - 70, 585)
    dark, light = THEMES[category]
    d.rounded_rectangle(panel, radius=40, fill=dark)
    d.rounded_rectangle((panel[0] + 14, panel[1] + 14, panel[2] - 14, panel[3] - 14),
                        radius=32, fill=light, outline=GOLD, width=3)
    draw_illustration(d, category, panel)

    # Vendor name
    f = fit_font(name, W - 100, 78)
    center_text(d, 620, name, f, CREAM)

    # Location
    center_text(d, 620 + f.size + 14, f"LOKASI  •  {location.upper()}", font(26), MUTED)

    # Service
    fs = fit_font(service, W - 140, 44, bold=False)
    center_text(d, 770, service, fs, GOLD)

    # Price pill
    price_text = f"Mulai {rupiah(price)} / {unit}"
    fp = fit_font(price_text, W - 200, 42)
    tw = fp.getlength(price_text)
    d.rounded_rectangle(((W - tw - 90) / 2, 846, (W + tw + 90) / 2, 936), radius=45, fill=GOLD)
    center_text(d, 866, price_text, fp, GREEN_DARK)

    # Footer
    d.line((80, 976, W - 80, 976), fill=(58, 100, 82), width=2)
    center_text(d, 992, "Booking sekarang di Venserf", font(30, True), CREAM)
    center_text(d, 1034, "venserf.vercel.app", font(20), MUTED)

    filename = OUT / f"{no}-{slug(name)}.png"
    img.save(filename)
    return filename


for vendor in VENDORS:
    print(poster(vendor))
print(f"Selesai: {len(VENDORS)} poster di {OUT}")
