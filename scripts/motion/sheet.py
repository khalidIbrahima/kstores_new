"""Planche-contact : images JPEG côte à côte (avec le temps et les bandes des zones sûres Reels en option).
Usage : python3 scripts/motion/sheet.py sortie.jpg [--safe] img1.jpg img2.jpg ..."""
import sys
from PIL import Image, ImageDraw
args = sys.argv[1:]; out = args.pop(0); safe = '--safe' in args; files = [a for a in args if a != '--safe']
cols = min(4, len(files)); rows = (len(files) + cols - 1) // cols; w, h = 360, 640
sheet = Image.new('RGB', (cols * w + (cols + 1) * 12, rows * (h + 34) + 12), '#1b1b1f'); d = ImageDraw.Draw(sheet)
for i, f in enumerate(files):
    im = Image.open(f).convert('RGB').resize((w, h), Image.LANCZOS)
    if safe:
        o = Image.new('RGBA', im.size, (0, 0, 0, 0)); od = ImageDraw.Draw(o)
        od.rectangle([0, 0, w, 250 * h // 1920], fill=(255, 0, 0, 60)); od.rectangle([0, h - 400 * h // 1920, w, h], fill=(255, 0, 0, 60))
        im = Image.alpha_composite(im.convert('RGBA'), o).convert('RGB')
    x, y = 12 + (i % cols) * (w + 12), 12 + (i // cols) * (h + 34)
    sheet.paste(im, (x, y)); name = f.rsplit('/', 1)[-1].rsplit('.', 1)[0]
    try: n = int(name.split('-')[-1]); label = f'{name}  {n / 30:.2f} s'
    except ValueError: label = name
    d.text((x + 4, y + h + 8), label, fill='#ddd')
sheet.save(out, quality=86)
