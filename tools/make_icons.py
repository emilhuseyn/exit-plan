# Draws the Exit Plan icon set: an emergency-exit green tile with a running
# figure (Material Icons "directions_run") and an amber arrow.
import sys
from PIL import Image, ImageDraw, ImageFont

root = sys.argv[1]
font_path = root + '/app/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialIcons.ttf'
RUN = chr(58726)
GREEN = (29, 122, 58, 255)
AMBER = (245, 180, 0, 255)
DARK = (11, 15, 20, 255)


def glyph(size, box, color):
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    f = ImageFont.truetype(font_path, box)
    d = ImageDraw.Draw(img)
    bb = d.textbbox((0, 0), RUN, font=f)
    w, h = bb[2] - bb[0], bb[3] - bb[1]
    d.text(((size - w) / 2 - bb[0] - size * 0.06, (size - h) / 2 - bb[1]), RUN, font=f, fill=color)
    return img


def arrow(d, size, color):
    s = size
    y = s * 0.5
    x0, x1 = s * 0.66, s * 0.86
    t = s * 0.045
    d.rectangle([x0, y - t / 2, x1 - s * 0.05, y + t / 2], fill=color)
    d.polygon([(x1, y), (x1 - s * 0.09, y - s * 0.075), (x1 - s * 0.09, y + s * 0.075)], fill=color)


def tile(size, radius_frac=0.22, bg=GREEN):
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=int(size * radius_frac), fill=bg)
    img.alpha_composite(glyph(size, int(size * 0.62), (255, 255, 255, 255)))
    arrow(ImageDraw.Draw(img), size, AMBER)
    return img


out = root + '/app/assets/images/'
tile(1024).save(out + 'icon.png')
# Adaptive icon foreground: content inside the 66% safe zone, transparent bg.
fg = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
inner = tile(680, radius_frac=0.0)
fg.alpha_composite(inner, (172, 172))
fg.save(out + 'adaptive-icon.png')
sp = tile(400)
sp.save(out + 'splash-icon.png')
tile(96).save(out + 'favicon.png')
tile(512).save(root + '/proxy/public/favicon.png')
print('ok')
