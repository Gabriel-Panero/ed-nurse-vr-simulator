"""Step 3: paint skin textures for the fitted body in its UV layout. Everything is defined in 3D
(on the body surface), so there are no seams between UV islands: tone matched to Roberto's neck
and hands, gentle colour variation, redder knees/elbows/knuckles, areolae, a little chest hair,
pores and fine wrinkles in the normal map, and navy briefs painted on for modesty.
Writes bare_color.jpg, bare_normal.jpg, bare_rough.jpg and region masks for the shader."""
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
WORK = _os.environ.get('BARE_WORK', _os.path.join(HERE, 'work')); _os.makedirs(WORK, exist_ok=True)
ROOT = _os.path.abspath(_os.path.join(HERE, '..', '..'))
MH = _os.environ.get('MH_DATA', _os.path.join(HERE, 'makehuman', 'makehuman', 'data'))
import json, numpy as np
from PIL import Image, ImageFilter

S = 2048
d = np.load(WORK + '/fitted.npz')
P, N, UV, I, SRC = d['P'], d['N'], d['UV'], d['I'], d['SRC']
rb = json.load(open(WORK + '/rb.json'))
M4 = lambda a: np.array(a).reshape(4, 4, order='F')
J = {n.replace('Bip01_', ''): np.linalg.inv(M4(bi))[:3, 3] for n, bi in zip(rb['bones'], rb['boneInverses'])}

# ---------------------------------------------------------------- rasterise position + normal into UV space
pos = np.zeros((S, S, 3), np.float32); nrm = np.zeros((S, S, 3), np.float32); cov = np.zeros((S, S), bool)
uvp = np.stack([UV[:, 0] * S, (1 - UV[:, 1]) * S], 1)       # image rows from the top (texture flipY)
for t in I:
    a, b, c = uvp[t]
    x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1
    x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1
    x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, S - 1), min(y1, S - 1)
    if x1 < x0 or y1 < y0: continue
    xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
    den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
    if abs(den) < 1e-9: continue
    w0 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / den
    w1 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / den
    w2 = 1 - w0 - w1
    m = (w0 >= -0.02) & (w1 >= -0.02) & (w2 >= -0.02)
    if not m.any(): continue
    yy, xx = (ys[m] - 0.5).astype(int), (xs[m] - 0.5).astype(int)
    pos[yy, xx] = w0[m, None] * P[t[0]] + w1[m, None] * P[t[1]] + w2[m, None] * P[t[2]]
    nrm[yy, xx] = w0[m, None] * N[t[0]] + w1[m, None] * N[t[1]] + w2[m, None] * N[t[2]]
    cov[yy, xx] = True
print('coverage', cov.mean().round(3))

# ---------------------------------------------------------------- 3D noise
rng = np.random.default_rng(7)
PERM = rng.permutation(256); PERM = np.concatenate([PERM, PERM])
GR = rng.normal(size=(256, 3)); GR /= np.linalg.norm(GR, axis=1, keepdims=True)
def noise3(p):
    pi = np.floor(p).astype(int); pf = p - pi
    f = pf * pf * pf * (pf * (pf * 6 - 15) + 10)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = PERM[PERM[PERM[(pi[..., 0] + dx) & 255] + ((pi[..., 1] + dy) & 255)] + ((pi[..., 2] + dz) & 255)]
                g = GR[h]
                dot = (g[..., 0] * (pf[..., 0] - dx) + g[..., 1] * (pf[..., 1] - dy) + g[..., 2] * (pf[..., 2] - dz))
                wx = f[..., 0] if dx else 1 - f[..., 0]; wy = f[..., 1] if dy else 1 - f[..., 1]; wz = f[..., 2] if dz else 1 - f[..., 2]
                out = out + dot * wx * wy * wz
    return out
def fbm(p, oct=4, lac=2.0, g=0.5):
    s, a, f = 0, 1, 1
    for _ in range(oct): s = s + a * noise3(p * f); f *= lac; a *= g
    return s

X, Y, Z = pos[..., 0], pos[..., 1], pos[..., 2]
sm = lambda e0, e1, x: np.clip((x - e0) / (e1 - e0), 0, 1) ** 2 * (3 - 2 * np.clip((x - e0) / (e1 - e0), 0, 1))
dist = lambda q: np.linalg.norm(pos - np.array(q, np.float32), axis=-1)
def seg_dist(a, b):
    a, b = np.array(a, np.float32), np.array(b, np.float32); ab = b - a
    t = np.clip(((pos - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(pos - (a + t[..., None] * ab), axis=-1), t

# ---------------------------------------------------------------- colour
neck = np.array([186, 121, 95], np.float32) / 255; hand = np.array([192, 134, 112], np.float32) / 255
base = (neck * 0.8 + hand * 0.2) * 0.95 * np.array([1.0, 0.95, 0.92], np.float32)   # matched to his neck as rendered
torso_pale = np.array([1.0, 1.0, 1.0], np.float32)
col = np.broadcast_to(base, pos.shape).copy()
covered = sm(150, 135, Z) * (1 - sm(118, 104, Z) * 0)            # below the collar line
col *= 1 + (torso_pale - 1) * covered[..., None]
lf = fbm(pos * 0.06, 3) ; mf = fbm(pos * 0.35 + 11, 3); hf = fbm(pos * 2.2 + 3, 2)
col *= (1 + 0.07 * lf)[..., None]
col *= (1 + 0.025 * mf)[..., None]
red = np.array([1.06, 0.93, 0.9], np.float32)
def tint(mask, c, k):
    global col
    col = col * (1 + (np.array(c, np.float32) - 1) * (mask * k)[..., None])
# redder knees, elbows, knuckles; slightly darker armpits; ruddy sun-touched forearms and neck
for s in 'LR':
    tint(np.exp(-(dist(J[f'{s}_Calf']) / 5.5) ** 2), red, 0.9)
    tint(np.exp(-(dist(J[f'{s}_Forearm']) / 4.0) ** 2), red, 0.8)
    for f in '1234':
        tint(np.exp(-(dist(J[f'{s}_Finger{f}']) / 1.4) ** 2), red, 0.7)
    tint(np.exp(-(dist(J[f'{s}_UpperArm'] + np.array([-np.sign(J[f'{s}_UpperArm'][0]) * 3, 0, -6])) / 5.0) ** 2), [0.9, 0.86, 0.86], 0.8)
    fd, ft = seg_dist(J[f'{s}_Forearm'], J[f'{s}_Hand'])
    tint((fd < 8) * sm(0.1, 0.5, ft), [1.03, 0.96, 0.92], 0.6)
# areolae and nipples (on the chest surface, from the body's own breast joints)
Vfit = d['Vfit']
pec = [Vfit[8451], Vfit[1779]]          # the MakeHuman skeleton's breast joints sit on the nipples
for c in pec:
    r = dist(c)
    ar = 1 - sm(1.3, 1.75, r + 0.12 * hf)
    tint(ar, [0.78, 0.64, 0.62], 1.0)
    tint(1 - sm(0.35, 0.55, r), [0.86, 0.72, 0.72], 1.0)
print('areola centres', [np.round(c, 1).tolist() for c in pec])
# a little greying chest hair: short dark-grey speckles, densest on the sternum and around the areolae
sternum, _ = seg_dist(J['Spine2'] + np.array([0, -12, 6]), J['Spine1'] + np.array([0, -14, 0]))
hairy = (Y < -2) * (np.exp(-(sternum / 6.5) ** 2) * 0.8 + sum(np.exp(-(dist(c) / 5) ** 2) * 0.5 for c in pec)) * sm(118, 125, Z) * (1 - sm(146, 150, Z))
speck = (fbm(pos * 9.0 + 5, 2) > 0.28 - 0.25 * hairy) * hairy
col = col * (1 - 0.35 * speck[..., None]) + np.array([0.42, 0.38, 0.36], np.float32) * 0.35 * speck[..., None]

# ---------------------------------------------------------------- briefs (navy, with an elastic band)
pel = J['Pelvis']; waist = pel[2] + 6.5
inbrief = (Z < waist) & (Z > pel[2] - 22)
leg_ok = np.ones_like(Z, bool)
for s in 'LR':
    td, tt = seg_dist(J[f'{s}_Thigh'], J[f'{s}_Calf'])
    along = tt * np.linalg.norm(J[f'{s}_Calf'] - J[f'{s}_Thigh'])
    lat = np.abs(X) - abs(J[f'{s}_Thigh'][0])                  # outer side of the thigh is higher cut
    onleg = (td < 13) & (np.sign(X) == (1 if s == 'L' else -1))
    leg_ok &= ~(onleg & (along > 7.5 - 0.35 * np.clip(lat, -6, 6)))     # leg openings: lower at the groin, higher at the hip
brief = inbrief & leg_ok & (np.abs(X) < 21) & (np.abs(Y) < 22)       # torso only (not the hands hanging beside the hips)
band = brief & (Z > waist - 2.2)
fab = 0.85 + 0.15 * fbm(pos * 4.0, 2)
navy = np.array([0.12, 0.15, 0.24], np.float32)
col = np.where(brief[..., None], navy * fab[..., None], col)
col = np.where(band[..., None], navy * 1.35 * fab[..., None], col)
skin_region = (~brief).astype(np.float32)

# ---------------------------------------------------------------- normal map (pores, fine wrinkles, fabric)
height = 0.5 * fbm(pos * 4.5 + 2, 2) + 0.35 * fbm(pos * 9.0 + 7, 1) + 0.1 * hf
height = np.where(brief, 0.5 * fbm(pos * 12, 1) * 0.6, height)
g = np.asarray(Image.fromarray(((height - height.min()) / (np.ptp(height) + 1e-6) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6)), np.float32) / 255
dx = np.zeros_like(g); dy = np.zeros_like(g)
dx[:, 1:-1] = (g[:, 2:] - g[:, :-2]) * 0.5; dy[1:-1] = (g[2:] - g[:-2]) * 0.5
strength = 1.1
nmap = np.stack([-dx * strength, dy * strength, np.ones_like(g)], -1)
nmap /= np.linalg.norm(nmap, axis=-1, keepdims=True)

rough = np.clip(0.56 + 0.06 * mf + 0.08 * hf, 0, 1)
rough = np.where(brief, 0.92, rough)

# ---------------------------------------------------------------- fill the gutters between UV islands, save
def dilate(img, mask, n=12):
    img = img.copy(); m = mask.copy()
    for _ in range(n):
        acc = np.zeros_like(img); cnt = np.zeros(m.shape, np.float32)
        for sy, sx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            sh = np.roll(np.roll(img, sy, 0), sx, 1); shm = np.roll(np.roll(m, sy, 0), sx, 1)
            acc += sh * shm[..., None] if img.ndim == 3 else sh * shm; cnt += shm
        grow = (~m) & (cnt > 0)
        img[grow] = (acc[grow] / cnt[grow][..., None]) if img.ndim == 3 else acc[grow] / cnt[grow]
        m = m | grow
    return img
col = dilate(np.clip(col, 0, 1), cov); nmap = dilate(nmap, cov); rough = dilate(rough, cov)
Image.fromarray((col * 255).astype(np.uint8)).save(WORK + '/bare_color.jpg', quality=90)
Image.fromarray(((nmap * 0.5 + 0.5) * 255).astype(np.uint8)).save(WORK + '/bare_normal.jpg', quality=92)
Image.fromarray((rough * 255).astype(np.uint8)).resize((1024, 1024)).save(WORK + '/bare_rough.jpg', quality=90)
# per-vertex regions for the clinical skin shader (skin vs fabric) and where sweat shows
uvi = np.clip(uvp.astype(int), 0, S - 1)
vskin = skin_region[uvi[:, 1], uvi[:, 0]]
vbrief = brief[uvi[:, 1], uvi[:, 0]]
vsweat = np.clip(0.12 + 0.33 * sm(115, 140, P[:, 2]) * (P[:, 1] < 0), 0, 1) * vskin      # sweat shows most on the upper chest
np.savez(WORK + '/regions.npz', skin=vskin.astype(np.float32), sweat=vsweat.astype(np.float32), brief=vbrief)
print('done; briefs texels', brief.sum(), 'skin verts', int(vskin.sum()), 'of', len(vskin))
