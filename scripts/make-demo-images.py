"""Draws the illustrated cover pictures for the fictional demo listings (public/demo/N.jpg and N-thumb.jpg).
They are original illustrations made by this script, not photographs, and carry no real brands or text.
Run: python3 scripts/make-demo-images.py   (needs Pillow). Real photos replace them when real listings arrive."""
import math, random
from PIL import Image, ImageDraw, ImageFilter

W, H = 1280, 960
CATS = ['food'] * 5 + ['places'] * 5 + ['shops'] * 3 + ['fashion'] * 3   # same order as the demo list

def lerp(a, b, t): return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))

def gradient(top, bottom):
    im = Image.new('RGB', (W, H)); d = ImageDraw.Draw(im)
    for y in range(H): d.line([(0, y), (W, y)], fill=lerp(top, bottom, y / H))
    return im

def food(r):
    palettes = [((196, 120, 64), (120, 66, 38)), ((60, 96, 88), (30, 52, 50)), ((178, 96, 74), (96, 48, 40))]
    top, bot = r.choice(palettes); im = gradient(top, bot).convert('RGBA')
    sh = Image.new('RGBA', (W, H), (0, 0, 0, 0)); ImageDraw.Draw(sh).ellipse([200, 300, 1090, 900], fill=(0, 0, 0, 110))
    im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(28)))
    d = ImageDraw.Draw(im)
    d.ellipse([180, 220, 1100, 860], fill=(247, 243, 235)); d.ellipse([250, 290, 1030, 790], fill=(236, 228, 214))
    d.ellipse([260, 300, 1020, 780], outline=(214, 204, 186), width=6)
    for _ in range(3):                                         # rice mound
        x, y = r.randint(380, 560), r.randint(430, 560); d.ellipse([x, y, x + 330, y + 250], fill=(250, 240, 208))
    for _ in range(260):
        x, y = r.randint(400, 840), r.randint(450, 720); d.ellipse([x, y, x + 14, y + 7], fill=(255, 250, 230))
    d.ellipse([650, 360, 960, 560], fill=(160, 84, 38)); d.ellipse([690, 380, 930, 520], fill=(184, 108, 54))   # stew / chicken
    for i in range(5): d.ellipse([590 + i * 52, 600 + (i % 2) * 26, 640 + i * 52, 650 + (i % 2) * 26], fill=(88, 134, 60))
    for k in range(3):                                         # steam
        x0 = 520 + k * 150
        pts = [(x0 + 26 * math.sin(t / 22), 210 - t) for t in range(0, 150, 6)]
        d.line(pts, fill=(255, 255, 255, 120), width=9)
    return im.convert('RGB')

def soup(r):
    top, bot = r.choice([((52, 76, 96), (26, 40, 56)), ((120, 84, 52), (66, 42, 28))]); im = gradient(top, bot).convert('RGBA')
    sh = Image.new('RGBA', (W, H), (0, 0, 0, 0)); ImageDraw.Draw(sh).ellipse([210, 250, 1070, 900], fill=(0, 0, 0, 120))
    im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(30))); d = ImageDraw.Draw(im)
    d.ellipse([200, 200, 1080, 840], fill=(232, 226, 216)); d.ellipse([240, 240, 1040, 800], fill=(170, 60, 28))   # bowl + broth
    d.ellipse([270, 270, 1010, 770], fill=(196, 80, 34))
    for _ in range(26):
        x, y = r.randint(380, 820), r.randint(360, 640); d.ellipse([x, y, x + r.randint(60, 120), y + r.randint(40, 80)], fill=r.choice([(236, 214, 170), (96, 60, 40), (86, 130, 60)]))
    for _ in range(90):
        x, y = r.randint(300, 980), r.randint(300, 740); d.ellipse([x, y, x + 10, y + 10], fill=(238, 150, 60))
    for k in range(4):
        x0 = 430 + k * 130; d.line([(x0 + 22 * math.sin(t / 20), 190 - t) for t in range(0, 140, 6)], fill=(255, 255, 255, 120), width=9)
    return im.convert('RGB')

def bakery(r):
    im = gradient((228, 196, 150), (160, 116, 76)).convert('RGBA'); d = ImageDraw.Draw(im)
    d.rectangle([0, 640, W, H], fill=(120, 80, 50))
    for y in range(660, H, 46): d.line([(0, y), (W, y)], fill=(104, 68, 42), width=3)
    for i in range(4):
        x = 150 + i * 270; d.ellipse([x, 400, x + 240, 640], fill=(200, 130, 60)); d.ellipse([x + 20, 410, x + 220, 600], fill=(222, 156, 80))
        for c in range(4): d.line([(x + 50 + c * 42, 440), (x + 70 + c * 42, 520)], fill=(176, 104, 44), width=8)
    for i in range(3):
        x = 260 + i * 330; d.ellipse([x, 210, x + 200, 330], fill=(206, 140, 70)); d.ellipse([x + 18, 218, x + 182, 300], fill=(228, 170, 96))
    return im.convert('RGB')

def places(r):
    skies = [((250, 176, 96), (216, 98, 78)), ((120, 176, 214), (246, 214, 170)), ((60, 70, 128), (236, 128, 92))]
    top, bot = r.choice(skies); im = gradient(top, bot); d = ImageDraw.Draw(im)
    d.ellipse([820, 230, 1000, 410], fill=(255, 240, 200))
    sea_y = 560
    for y in range(sea_y, H): d.line([(0, y), (W, y)], fill=lerp((60, 140, 160), (18, 70, 96), (y - sea_y) / (H - sea_y)))
    for _ in range(70):
        x, y = r.randint(0, W), r.randint(sea_y + 8, H - 10); d.line([(x, y), (x + r.randint(30, 120), y)], fill=(255, 235, 190), width=3)
    d.polygon([(0, sea_y + 20), (0, 420), (240, 330), (520, 470), (700, sea_y + 20)], fill=(40, 84, 60))
    d.polygon([(560, sea_y + 20), (900, 400), (1280, 480), (1280, sea_y + 20)], fill=(28, 62, 48))
    d.polygon([(0, 960), (0, 800), (420, 740), (900, 820), (1280, 760), (1280, 960)], fill=(224, 190, 130))   # sand
    d.line([(250, 870), (330, 640), (310, 520)], fill=(70, 46, 30), width=22)                              # palm
    for ang in range(-70, 250, 38):
        a = math.radians(ang); x2, y2 = 310 + 200 * math.cos(a), 520 - 90 + 120 * math.sin(a) * -1
        d.polygon([(310, 520), ((310 + x2) / 2, (520 + y2) / 2 - 36), (x2, y2 + 30)], fill=(30, 92, 54))
    return im

def shops(r):
    walls = [(236, 214, 178), (190, 214, 206), (232, 190, 170)]
    im = gradient(r.choice(walls), (170, 150, 128)); d = ImageDraw.Draw(im)
    cols = r.choice([((178, 64, 40), (246, 238, 224)), ((30, 96, 112), (246, 238, 224)), ((196, 146, 40), (60, 40, 30))])
    for i in range(10): d.polygon([(100 + i * 108, 130), (208 + i * 108, 130), (230 + i * 108, 260), (78 + i * 108, 260)], fill=cols[i % 2])
    d.rectangle([110, 270, 1170, 900], fill=(78, 62, 52)); d.rectangle([140, 300, 800, 700], fill=(222, 232, 232))
    for row in range(3):
        d.rectangle([160, 400 + row * 100, 780, 410 + row * 100], fill=(120, 90, 66))
        for c in range(9): d.rectangle([180 + c * 66, 340 + row * 100, 226 + c * 66, 400 + row * 100], fill=r.choice([(214, 96, 60), (60, 130, 150), (232, 190, 70), (110, 156, 84)]))
    d.rectangle([860, 330, 1120, 900], fill=(120, 78, 50)); d.ellipse([1070, 600, 1094, 624], fill=(240, 210, 120))
    d.rectangle([0, 900, W, H], fill=(120, 108, 98))
    return im

def fashion(r):
    sets = [[(204, 74, 44), (250, 218, 92), (26, 70, 96), (250, 244, 232)], [(28, 110, 98), (246, 196, 64), (150, 40, 70), (250, 244, 232)], [(60, 44, 120), (240, 130, 60), (240, 214, 120), (250, 244, 232)]]
    c = r.choice(sets); im = Image.new('RGB', (W, H), c[3]); d = ImageDraw.Draw(im)
    for gy in range(-1, 9):
        for gx in range(-1, 11):
            x, y = gx * 150 + (75 if gy % 2 else 0), gy * 130
            for rad, col in ((62, c[0]), (46, c[3]), (34, c[1]), (16, c[2])): d.ellipse([x - rad, y - rad, x + rad, y + rad], fill=col)
    d.polygon([(640, 150), (560, 260), (600, 470), (470, 880), (810, 880), (680, 470), (720, 260)], fill=(30, 28, 34))   # dress silhouette
    d.ellipse([610, 110, 670, 170], outline=(30, 28, 34), width=8)
    return im.filter(ImageFilter.GaussianBlur(1.2))

def food_any(r, n):
    return (food, soup, bakery, food, soup)[n % 5](r)

SCENES = {'food': None, 'places': places, 'shops': shops, 'fashion': fashion}
for n, cat in enumerate(CATS, 1):
    rr = random.Random(n * 7919)
    im = (food_any(rr, n) if cat == 'food' else SCENES[cat](rr)).convert('RGB')
    im.save(f'public/demo/{n}.jpg', quality=80, optimize=True, progressive=True)
    im.resize((320, 240)).save(f'public/demo/{n}-thumb.jpg', quality=78, optimize=True)
print(len(CATS), 'images written')
