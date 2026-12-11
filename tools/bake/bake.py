#!/usr/bin/env python3
"""Bake the ED cubicle lightmap.

  1. export.html (headless Chrome) builds the room exactly as the app does -> scene.bin
  2. lmbake (C++) unwraps a UV atlas and path-traces irradiance per light group
  3. this script combines groups, denoises, dilates and writes
     assets/bake/lightmap.png + assets/bake/bake.json

Requirements: python3, numpy, pillow, playwright (+ Chrome), a C++17 compiler.
Serve the repository root over HTTP first, e.g.  python3 -m http.server 8765
Example:  python3 tools/bake/bake.py --url http://127.0.0.1:8765/ --spp 256
"""
import argparse, base64, json, os, subprocess, sys, time
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))

# Light-group radiance (three.js units). Panels were exported with unit radiance; the
# spot with its real-time intensity, so the patient and the room stay consistent.
DEFAULT_WEIGHTS = {'bay': 16.0, 'corridor': 12.0, 'spot': 1.0}
SCALE = 8.0        # lightmap RGB stores irradiance / SCALE (sRGB encoded)
SPOT_SCALE = 8.0   # lightmap alpha stores direct spot irradiance / SPOT_SCALE (linear)


def export_scene(url, path):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        pg = b.new_page()
        pg.on('console', lambda m: print('  [page]', m.text) if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: print('  [pageerror]', e))
        pg.goto(url.rstrip('/') + '/tools/bake/export.html')
        pg.wait_for_function('window.__bake', timeout=120000)
        data = pg.evaluate('window.__bake')
        b.close()
    raw = base64.b64decode(data['b64'])
    open(path, 'wb').write(raw)
    return data['info']


def build_baker():
    exe = os.path.join(HERE, 'lmbake')
    src = [os.path.join(HERE, 'lmbake.cpp'), os.path.join(HERE, 'third_party', 'xatlas', 'xatlas.cpp')]
    if not os.path.exists(exe) or any(os.path.getmtime(s) > os.path.getmtime(exe) for s in src):
        print('compiling lmbake…')
        subprocess.check_call(['g++', '-O3', '-std=c++17', '-pthread', *src, '-o', exe])
    return exe


def atrous(img, pos, nrm, mask, size, iters=4, sigma_c=None):
    """Edge-aware a-trous wavelet filter in texture space (guided by position + normal)."""
    H, W, _ = img.shape
    out = img.copy()
    k = np.array([1 / 16, 1 / 4, 3 / 8, 1 / 4, 1 / 16], np.float32)
    m = mask.astype(np.float32)
    for it in range(iters):
        step = 1 << it
        acc = np.zeros_like(out); wsum = np.zeros((H, W), np.float32)
        lum = out.mean(axis=2)
        for dy in range(-2, 3):
            for dx in range(-2, 3):
                oy, ox = dy * step, dx * step
                sh = lambda a: np.roll(np.roll(a, oy, axis=0), ox, axis=1)
                q_img, q_pos, q_nrm, q_m = sh(out), sh(pos), sh(nrm), sh(m)
                w = k[dy + 2] * k[dx + 2] * q_m
                dp = np.sum((q_pos - pos) ** 2, axis=2)
                sp = (size * (1.5 + step)) ** 2 + 1e-8
                w = w * np.exp(-dp / sp)
                dn = np.clip(np.sum(q_nrm * nrm, axis=2), 0, 1)
                w = w * dn ** 32
                if sigma_c is not None:
                    dl = (sh(lum) - lum) ** 2
                    w = w * np.exp(-dl / (sigma_c * (lum + 0.05) ** 2 * (0.5 ** it) + 1e-6))
                acc += q_img * w[..., None]; wsum += w
        out = np.where(wsum[..., None] > 1e-8, acc / np.maximum(wsum, 1e-8)[..., None], out) * m[..., None]
    return out


def dilate(img, mask, n):
    img = img.copy(); m = mask.copy()
    for _ in range(n):
        acc = np.zeros_like(img); cnt = np.zeros(m.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            acc += np.roll(np.roll(img * m[..., None], dy, 0), dx, 1)
            cnt += np.roll(np.roll(m.astype(np.float32), dy, 0), dx, 1)
        grow = (~m) & (cnt > 0)
        img[grow] = acc[grow] / cnt[grow][:, None]
        m = m | grow
    return img, m


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--url', default='http://127.0.0.1:8765/ed-vr-sim/', help='URL where the repository root is served')
    ap.add_argument('--work', default=os.path.join(HERE, 'work'))
    ap.add_argument('--size', type=int, default=2048)
    ap.add_argument('--spp', type=int, default=256)
    ap.add_argument('--bounces', type=int, default=4)
    ap.add_argument('--threads', type=int, default=os.cpu_count() or 2)
    ap.add_argument('--skip-export', action='store_true')
    ap.add_argument('--skip-trace', action='store_true')
    ap.add_argument('--bay', type=float, default=DEFAULT_WEIGHTS['bay'])
    ap.add_argument('--corridor', type=float, default=DEFAULT_WEIGHTS['corridor'])
    ap.add_argument('--spot', type=float, default=DEFAULT_WEIGHTS['spot'])
    ap.add_argument('--exposure', type=float, default=0.88, help='tone-mapping exposure the app uses with this bake')
    ap.add_argument('--out', default=os.path.join(ROOT, 'assets', 'bake'))
    a = ap.parse_args()
    os.makedirs(a.work, exist_ok=True); os.makedirs(a.out, exist_ok=True)
    t0 = time.time()
    scene = os.path.join(a.work, 'scene.bin')
    info_path = os.path.join(a.work, 'scene.json')
    if not a.skip_export:
        print('exporting room…')
        info = export_scene(a.url, scene)
        json.dump(info, open(info_path, 'w'))
        print(f"  {len(info['meshes'])} lightmapped meshes, {info['occluders']} occluders, {info['triangles']} triangles")
    info = json.load(open(info_path))
    if not a.skip_trace:
        exe = build_baker()
        subprocess.check_call([exe, scene, a.work, '--size', str(a.size), '--spp', str(a.spp), '--bounces', str(a.bounces), '--threads', str(a.threads), '--weights', f'{a.bay},{a.corridor},{a.spot}'])

    W, H, NG = [int(v) for v in open(os.path.join(a.work, 'meta.txt')).read().split()[:3]]
    rd = lambda n, c, dt=np.float32: np.fromfile(os.path.join(a.work, n), dt).reshape(H, W, c) if c > 1 else np.fromfile(os.path.join(a.work, n), dt).reshape(H, W)
    groups = [rd(f'g{k}.f32', 3) for k in range(NG)]
    spot = rd('spot.f32', 1); valid = rd('valid.u8', 1, np.uint8)
    pos = rd('pos.f32', 3); nrm = rd('nrm.f32', 3); size = rd('size.f32', 1)
    wts = [a.bay, a.corridor, a.spot]
    E = sum(g * w for g, w in zip(groups, wts))
    good = valid == 1
    # fill texels that ended up inside geometry from their neighbours before filtering
    E, m2 = dilate(E, good, 3)
    S, _ = dilate(np.repeat(spot[..., None] * a.spot, 3, 2), good, 3)
    filt_mask = m2 & (valid > 0)
    E = atrous(E, pos, nrm, filt_mask, size, iters=4, sigma_c=1.5)
    S = atrous(S, pos, nrm, filt_mask, size, iters=3)
    occupied = valid > 0
    E, _ = dilate(E, occupied, 6); S, _ = dilate(S, occupied, 6)
    rgb = np.clip(E / SCALE, 0, 1) ** (1 / 2.2)  # approx. sRGB; decoded exactly enough by the GPU
    # exact sRGB OETF
    lin = np.clip(E / SCALE, 0, 1)
    rgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1 / 2.4) - 0.055)
    alpha = np.clip(S[..., 0] / SPOT_SCALE, 0, 1)
    rng = np.random.default_rng(1)
    dither = (rng.random((H, W, 1), np.float32) - 0.5) / 255
    img = np.concatenate([np.clip(rgb + dither, 0, 1), alpha[..., None]], axis=2)
    Image.fromarray((img * 255 + 0.5).astype(np.uint8), 'RGBA').save(os.path.join(a.out, 'lightmap.png'), optimize=True)

    # UV sets
    raw = open(os.path.join(a.work, 'uv.bin'), 'rb').read()
    off = 0
    def take(n, dt):
        nonlocal off
        arr = np.frombuffer(raw, dt, n, off); off += arr.nbytes; return arr
    n = int(take(1, np.uint32)[0])
    assert n == len(info['meshes']), (n, len(info['meshes']))
    meshes = []
    for i in range(n):
        vc, ic = [int(v) for v in take(2, np.uint32)]
        xref = take(vc, np.uint32); uv = take(vc * 2, np.float32); idx = take(ic, np.uint32)
        m = dict(info['meshes'][i])
        m.update(xref=base64.b64encode(xref.tobytes()).decode(), uv=base64.b64encode(uv.astype(np.float32).tobytes()).decode(),
                 index=base64.b64encode(idx.tobytes()).decode(), outVertices=vc)
        meshes.append(m)
    meta = {
        'version': 1, 'lightmap': 'lightmap.png', 'width': W, 'height': H,
        'scale': SCALE, 'spotScale': SPOT_SCALE, 'panelRadiance': a.bay, 'corridorRadiance': a.corridor,
        'spotLensCapture': 1.0, 'capture': [0, 1.35, 0.1], 'exposure': a.exposure,
        'spp': a.spp, 'bounces': a.bounces, 'baked': time.strftime('%Y-%m-%d %H:%M'),
        'meshes': meshes,
    }
    json.dump(meta, open(os.path.join(a.out, 'bake.json'), 'w'), separators=(',', ':'))
    print(f"wrote {a.out}/lightmap.png ({os.path.getsize(os.path.join(a.out, 'lightmap.png')) / 1e6:.1f} MB) and bake.json "
          f"({os.path.getsize(os.path.join(a.out, 'bake.json')) / 1e6:.1f} MB) in {time.time() - t0:.0f}s")


if __name__ == '__main__':
    main()
