"""ナンバーパスのアイコン（オリジナルの図形）: python3 tools/make_icons.py"""
from PIL import Image, ImageDraw, ImageFont
import os
S = 1024
img = Image.new("RGB", (S, S), (13, 16, 22))
d = ImageDraw.Draw(img)
font = None
for f in ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"]:
    if os.path.exists(f):
        font = ImageFont.truetype(f, 120)
        break
n, cs, ox = 4, 220, 72
path = [0, 1, 2, 3, 7, 6, 5, 4, 8, 9, 10, 11, 15, 14, 13, 12][:11]
def ctr(c):
    return (ox + (c % n) * cs + cs / 2, ox + (c // n) * cs + cs / 2)
for c in range(16):
    x, y = ox + (c % n) * cs, ox + (c // n) * cs
    d.rounded_rectangle([x + 10, y + 10, x + cs - 10, y + cs - 10], radius=34, fill=(35, 49, 84) if c in path else (27, 33, 48))
d.line([ctr(c) for c in path], fill=(122, 162, 255), width=64, joint="curve")
for c in (path[0], path[-1]):
    cx, cy = ctr(c)
    d.ellipse([cx - 32, cy - 32, cx + 32, cy + 32], fill=(122, 162, 255))
for c, t in ((0, "1"), (12, "16")):
    cx, cy = ctr(c)
    d.ellipse([cx - 78, cy - 78, cx + 78, cy + 78], fill=(18, 23, 34), outline=(201, 212, 238), width=14)
    if font:
        bb = d.textbbox((0, 0), t, font=font)
        d.text((cx - (bb[2] - bb[0]) / 2 - bb[0], cy - (bb[3] - bb[1]) / 2 - bb[1]), t, font=font, fill=(236, 239, 245))
out = os.path.join(os.path.dirname(__file__), "..", "icons")
os.makedirs(out, exist_ok=True)
for k in (180, 192, 512):
    img.resize((k, k), Image.LANCZOS).save(os.path.join(out, f"icon-{k}.png"), optimize=True)
print("ok")
