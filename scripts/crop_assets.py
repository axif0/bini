#!/usr/bin/env python3
"""
Crop product views from spec sheets, remove third-party laurel-wreath chest mark,
generate responsive WebP/JPG assets, favicon, apple-touch-icon, and 1200x630 OG image.
"""
import os
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS_DIR = os.path.join(os.path.dirname(ROOT), "assets")
OUT_IMG = os.path.join(ROOT, "public", "img")
PUBLIC_DIR = os.path.join(ROOT, "public")

os.makedirs(OUT_IMG, exist_ok=True)

PRODUCTS = [
    {
        "id": "bini-polo-olive-brown",
        "file": "olive-brown.jpg",
        "patch_src": (185, 188, 250, 244),
        "laurel_box": (198, 124, 264, 182),
    },
    {
        "id": "bini-polo-off-white",
        "file": "off-white.jpg",
        "patch_src": (185, 188, 250, 244),
        "laurel_box": (198, 124, 264, 182),
    },
    {
        "id": "bini-polo-white-melange",
        "file": "white-melange.jpg",
        "patch_src": (185, 188, 250, 244),
        "laurel_box": (198, 124, 264, 182),
    },
]

# Coordinates on 1024x682 spec sheets
CROP_BOXES = {
    "front": (18, 40, 304, 370),
    "back": (306, 40, 592, 370),
    "collar": (612, 82, 822, 222),
    "cuff": (825, 82, 1018, 222),
    "fabric": (612, 236, 822, 356),
}

def clean_laurel_from_front(img: Image.Image, patch_src, laurel_box) -> Image.Image:
    """Replace the third-party laurel wreath on the chest with matching pique fabric texture."""
    out = img.copy()
    px1, py1, px2, py2 = patch_src
    lx1, ly1, lx2, ly2 = laurel_box
    pw, ph = lx2 - lx1, ly2 - ly1
    patch = out.crop((px1, py1, px2, py2)).resize((pw, ph), Image.Resampling.LANCZOS)
    # Create soft feathered mask so edges blend seamlessly
    mask = Image.new("L", (pw, ph), 255)
    draw = ImageDraw.Draw(mask)
    draw.rectangle((0, 0, pw - 1, ph - 1), outline=0, width=3)
    mask = mask.filter(ImageFilter.GaussianBlur(radius=3))
    out.paste(patch, (lx1, ly1), mask)
    return out

def save_responsive(img: Image.Image, out_dir: str, name: str):
    os.makedirs(out_dir, exist_ok=True)
    # Save 800w and 480w WebP + 800w JPG fallback
    w, h = img.size
    for target_w in (800, 480):
        target_h = int(h * (target_w / w))
        resized = img.resize((target_w, target_h), Image.Resampling.LANCZOS)
        resized.save(os.path.join(out_dir, f"{name}-{target_w}.webp"), "WEBP", quality=85, method=6)
    img_800 = img.resize((800, int(h * (800 / w))), Image.Resampling.LANCZOS)
    img_800.save(os.path.join(out_dir, f"{name}-800.jpg"), "JPEG", quality=85, optimize=True)

def main():
    for prod in PRODUCTS:
        src_path = os.path.join(ASSETS_DIR, prod["file"])
        if not os.path.exists(src_path):
            print(f"Skipping missing {src_path}")
            continue
        im = Image.open(src_path).convert("RGB")
        # Clean chest logo before cropping front
        im_clean = clean_laurel_from_front(im, prod["patch_src"], prod["laurel_box"])
        prod_dir = os.path.join(OUT_IMG, prod["id"])
        for view, box in CROP_BOXES.items():
            source_im = im_clean if view == "front" else im
            cropped = source_im.crop(box)
            save_responsive(cropped, prod_dir, view)
        print(f"Processed {prod['id']} -> {prod_dir}")

    # Logo & Favicons
    logo_src = os.path.join(ASSETS_DIR, "bini-polo-logo.png")
    if os.path.exists(logo_src):
        logo = Image.open(logo_src).convert("RGBA")
        # Crop tight around logo mark
        logo_web = logo.resize((320, 320), Image.Resampling.LANCZOS)
        logo_web.save(os.path.join(OUT_IMG, "bini-polo-logo.webp"), "WEBP", quality=90)
        logo_web.save(os.path.join(OUT_IMG, "bini-polo-logo.png"), "PNG", optimize=True)

        # Favicons
        logo.resize((32, 32), Image.Resampling.LANCZOS).save(os.path.join(PUBLIC_DIR, "favicon.ico"), format="ICO")
        logo.resize((192, 192), Image.Resampling.LANCZOS).save(os.path.join(PUBLIC_DIR, "favicon.png"), "PNG")
        logo.resize((180, 180), Image.Resampling.LANCZOS).save(os.path.join(PUBLIC_DIR, "apple-touch-icon.png"), "PNG")

        # 1200x630 Open Graph Image
        og = Image.new("RGB", (1200, 630), (11, 31, 77))  # #0B1F4D navy
        # White card on right for 3 polos
        draw = ImageDraw.Draw(og)
        draw.rounded_rectangle((460, 40, 1160, 590), radius=28, fill=(255, 255, 255))
        # Paste logo on left white pill
        draw.rounded_rectangle((40, 160, 420, 470), radius=24, fill=(255, 255, 255))
        og_logo = logo.resize((280, 280), Image.Resampling.LANCZOS)
        og.paste(og_logo, (90, 175), og_logo)

        # Paste 3 product fronts inside right card
        for idx, pid in enumerate(["bini-polo-olive-brown", "bini-polo-off-white", "bini-polo-white-melange"]):
            fpath = os.path.join(OUT_IMG, pid, "front-480.webp")
            if os.path.exists(fpath):
                pim = Image.open(fpath).convert("RGB")
                pim = pim.resize((210, 242), Image.Resampling.LANCZOS)
                og.paste(pim, (490 + idx * 220, 190))
        og.save(os.path.join(PUBLIC_DIR, "og-image.jpg"), "JPEG", quality=88, optimize=True)
        print("Generated favicons and og-image.jpg")

if __name__ == "__main__":
    main()
