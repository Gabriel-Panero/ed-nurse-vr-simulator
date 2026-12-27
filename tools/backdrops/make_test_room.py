# Usage: python3 tools/backdrops/make_test_room.py assets/backdrops/test-room.jpg   (needs numpy and pillow)
# Synthetic equirectangular "test room" for lining up 360° photos in the simulator.
# Camera 1.6 m above the floor; +X (image centre) = FRONT; three.js equirect convention.
import sys, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
out = sys.argv[1]; W, H = 4096, 2048; SS = 2
X0, X1, Z0, Z1, YF, YC = -3.0, 4.0, -3.5, 3.0, -1.6, 1.1
PPM = 200
def font(px):
    for f in ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf']:
        try: return ImageFont.truetype(f, px)
        except Exception: pass
    return ImageFont.load_default()
def wall(width_m, base, title, sub, door=None, window=None, cabinet=None):
    w, h = int(width_m * PPM), int((YC - YF) * PPM)
    im = Image.new('RGB', (w, h), base); d = ImageDraw.Draw(im)
    for y in range(h):  # soft vertical light falloff
        k = 1.0 - 0.10 * (y / h)
        d.line([(0, y), (w, y)], fill=tuple(int(c * k) for c in base))
    yf = lambda m: int((YC - YF - m) * PPM)   # height above floor (m) -> pixel row
    d.rectangle([0, yf(0.1), w, h], fill=(120, 128, 136))                    # skirting
    d.rectangle([0, yf(0.97), w, yf(0.87)], fill=(176, 140, 98))             # crash rail
    if window: x0, x1 = [int(v * PPM) for v in window]; d.rectangle([x0, yf(2.2), x1, yf(1.0)], fill=(206, 228, 246), outline=(235, 238, 240), width=14); d.line([((x0 + x1) // 2, yf(2.2)), ((x0 + x1) // 2, yf(1.0))], fill=(235, 238, 240), width=10)
    if door: x0, x1 = [int(v * PPM) for v in door]; d.rectangle([x0, yf(2.1), x1, h], fill=(70, 112, 160)); d.rectangle([x1 - 40, yf(1.1), x1 - 20, yf(0.95)], fill=(220, 220, 220))
    if cabinet: x0, x1 = [int(v * PPM) for v in cabinet]; d.rectangle([x0, yf(0.9), x1, h - 1], fill=(236, 238, 241), outline=(170, 176, 182), width=6); d.rectangle([x0, yf(2.0), x1, yf(1.45)], fill=(236, 238, 241), outline=(170, 176, 182), width=6)
    for m in np.arange(0, width_m + 0.01, 1.0):   # 1 m ticks along the skirting
        x = int(m * PPM); d.line([(x, yf(0.1)), (x, yf(0.35))], fill=(40, 40, 40), width=6)
    f1, f2 = font(110), font(54)
    tw = d.textlength(title, font=f1); d.text(((w - tw) / 2, yf(2.45)), title, font=f1, fill=(25, 45, 70))
    tw = d.textlength(sub, font=f2); d.text(((w - tw) / 2, yf(1.75)), sub, font=f2, fill=(40, 60, 85))
    d.line([(0, 0), (0, h)], fill=(150, 150, 150), width=8); d.line([(w - 1, 0), (w - 1, h)], fill=(150, 150, 150), width=8)
    return np.asarray(im, dtype=np.float32) / 255
def floor():
    w, h = int((X1 - X0) * PPM), int((Z1 - Z0) * PPM)
    im = Image.new('RGB', (w, h), (196, 204, 200)); d = ImageDraw.Draw(im)
    for xm in np.arange(np.ceil(X0 * 2) / 2, X1 + 0.01, 0.5):
        x = int((xm - X0) * PPM); d.line([(x, 0), (x, h)], fill=(90, 98, 96) if abs(xm - round(xm)) < 1e-6 else (160, 168, 164), width=6 if abs(xm - round(xm)) < 1e-6 else 3)
    for zm in np.arange(np.ceil(Z0 * 2) / 2, Z1 + 0.01, 0.5):
        z = int((zm - Z0) * PPM); d.line([(0, z), (w, z)], fill=(90, 98, 96) if abs(zm - round(zm)) < 1e-6 else (160, 168, 164), width=6 if abs(zm - round(zm)) < 1e-6 else 3)
    cx, cz = int(-X0 * PPM), int(-Z0 * PPM)
    d.ellipse([cx - PPM, cz - PPM, cx + PPM, cz + PPM], outline=(200, 60, 60), width=10)
    d.polygon([(cx + int(0.9 * PPM), cz), (cx + int(0.55 * PPM), cz - 40), (cx + int(0.55 * PPM), cz + 40)], fill=(200, 60, 60))
    f = font(60); d.text((cx + int(1.1 * PPM), cz - 34), '1 m', font=f, fill=(200, 60, 60))
    return np.asarray(im, dtype=np.float32) / 255
def ceiling():
    w, h = int((X1 - X0) * PPM), int((Z1 - Z0) * PPM)
    im = Image.new('RGB', (w, h), (232, 233, 230)); d = ImageDraw.Draw(im)
    for xm in np.arange(X0, X1, 0.6): x = int((xm - X0) * PPM); d.line([(x, 0), (x, h)], fill=(196, 198, 196), width=4)
    for zm in np.arange(Z0, Z1, 0.6): z = int((zm - Z0) * PPM); d.line([(0, z), (w, z)], fill=(196, 198, 196), width=4)
    for (xm, zm) in [(0.6, -0.6), (0.6, 1.2), (2.4, -0.6), (2.4, 1.2), (-1.8, 0.3)]:
        x, z = int((xm - X0) * PPM), int((zm - Z0) * PPM); d.rectangle([x, z, x + int(0.58 * PPM), z + int(0.58 * PPM)], fill=(255, 255, 252))
    return np.asarray(im, dtype=np.float32) / 255
T = {
  'front': wall(Z1 - Z0, (214, 226, 236), 'FRONT', 'photo centre · turn 0°', window=(2.0, 4.4)),
  'right': wall(X1 - X0, (226, 232, 214), 'RIGHT', 'turn +90° brings this ahead', cabinet=(1.2, 3.0)),
  'back':  wall(Z1 - Z0, (236, 224, 214), 'BACK', '180°', door=(2.6, 3.6)),
  'left':  wall(X1 - X0, (230, 220, 232), 'LEFT', 'test room · 1 m ticks on the skirting', cabinet=(3.6, 5.6)),
  'floor': floor(), 'ceil': ceiling(),
}
def sample(tex, u, v):
    h, w, _ = tex.shape
    x = np.clip((u * (w - 1)).astype(np.int32), 0, w - 1); y = np.clip((v * (h - 1)).astype(np.int32), 0, h - 1)
    return tex[y, x]
WS, HS = W * SS, H * SS
img = np.zeros((HS, WS, 3), np.float32)
cols = (np.arange(WS) + 0.5) / WS
for r0 in range(0, HS, 256):
    rows = np.arange(r0, min(HS, r0 + 256))
    v = 1 - (rows + 0.5) / HS; lat = (v - 0.5) * np.pi
    a = (cols - 0.5) * 2 * np.pi
    LAT, A = np.meshgrid(lat, a, indexing='ij')
    dx, dy, dz = np.cos(LAT) * np.cos(A), np.sin(LAT), np.cos(LAT) * np.sin(A)
    with np.errstate(divide='ignore', invalid='ignore'):
        tx = np.where(dx > 0, X1 / dx, np.where(dx < 0, X0 / dx, np.inf))
        ty = np.where(dy > 0, YC / dy, np.where(dy < 0, YF / dy, np.inf))
        tz = np.where(dz > 0, Z1 / dz, np.where(dz < 0, Z0 / dz, np.inf))
    t = np.minimum(np.minimum(tx, ty), tz)
    px, py, pz = dx * t, dy * t, dz * t
    out_c = np.zeros(LAT.shape + (3,), np.float32)
    vw = (YC - py) / (YC - YF)
    m = (t == tx) & (dx > 0); out_c[m] = sample(T['front'], (pz[m] - Z0) / (Z1 - Z0), vw[m])
    m = (t == tx) & (dx < 0); out_c[m] = sample(T['back'], (Z1 - pz[m]) / (Z1 - Z0), vw[m])
    m = (t == tz) & (dz > 0); out_c[m] = sample(T['right'], (X1 - px[m]) / (X1 - X0), vw[m])
    m = (t == tz) & (dz < 0); out_c[m] = sample(T['left'], (px[m] - X0) / (X1 - X0), vw[m])
    m = (t == ty) & (dy < 0); out_c[m] = sample(T['floor'], (px[m] - X0) / (X1 - X0), (pz[m] - Z0) / (Z1 - Z0))
    m = (t == ty) & (dy > 0); out_c[m] = sample(T['ceil'], (px[m] - X0) / (X1 - X0), (pz[m] - Z0) / (Z1 - Z0))
    # gentle darkening into the room's corners and edges
    edge = np.minimum.reduce([np.abs(px - X0), np.abs(px - X1), np.abs(pz - Z0), np.abs(pz - Z1), np.abs(py - YF) + 9 * (t != ty), np.abs(py - YC) + 9 * (t != ty)])
    out_c *= (0.82 + 0.18 * np.clip(edge / 0.6, 0, 1))[..., None]
    img[rows] = out_c
im = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).resize((W, H), Image.LANCZOS)
im.save(out, quality=88, optimize=True, progressive=True)
print('saved', out, im.size)
