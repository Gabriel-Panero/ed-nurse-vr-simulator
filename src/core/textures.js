// Procedural PBR textures, generated on canvas at load time.
// No external image downloads are needed for the room, and the textures stay
// small enough for a standalone headset.
import * as THREE from 'three';

const ANISO = 8;

export function mkCanvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// Deterministic PRNG so the room looks the same every session.
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export function toTexture(canvas, { srgb = true, repeat = [1, 1], wrap = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (wrap) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = ANISO;
  return t;
}

// Tileable value noise (fractal) written into a Float32Array.
export function fractalNoise(size, { octaves = 4, base = 4, seed = 7, persistence = 0.5 } = {}) {
  const out = new Float32Array(size * size);
  const r = rng(seed);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const cells = base << o;
    const grid = new Float32Array(cells * cells);
    for (let i = 0; i < grid.length; i++) grid[i] = r();
    for (let y = 0; y < size; y++) {
      const gy = (y / size) * cells, y0 = Math.floor(gy), fy = gy - y0, y1 = (y0 + 1) % cells;
      const sy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * cells, x0 = Math.floor(gx), fx = gx - x0, x1 = (x0 + 1) % cells;
        const sx = fx * fx * (3 - 2 * fx);
        const a = grid[y0 * cells + x0], b = grid[y0 * cells + x1];
        const c = grid[y1 * cells + x0], d = grid[y1 * cells + x1];
        out[y * size + x] += amp * ((a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy);
      }
    }
    total += amp; amp *= persistence;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

// Height field (0..1 Float32Array) -> tangent-space normal map canvas.
export function heightToNormalCanvas(h, size, strength = 2) {
  const c = mkCanvas(size), ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size), d = img.data;
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
    const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const len = Math.hypot(dx, dy, 1);
    const i = (y * size + x) * 4;
    d[i] = (-dx / len * 0.5 + 0.5) * 255;
    d[i + 1] = (dy / len * 0.5 + 0.5) * 255;
    d[i + 2] = (1 / len * 0.5 + 0.5) * 255;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function grayCanvas(values, size, map = v => v) {
  const c = mkCanvas(size), ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size), d = img.data;
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, map(values[i]) * 255));
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

const cache = {};
function once(key, fn) { return cache[key] || (cache[key] = fn()); }

// ---------------------------------------------------------------- floor
// Safety vinyl (blue-grey with quartz flecks), typical of UK ED floors.
export function vinylFloor() {
  return once('vinyl', () => {
    const S = 1024, r = rng(11);
    const mottle = fractalNoise(S, { octaves: 5, base: 3, seed: 3 });
    const c = mkCanvas(S), ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S), d = img.data;
    const height = new Float32Array(S * S);
    for (let i = 0; i < S * S; i++) {
      const m = (mottle[i] - 0.5) * 18;
      d[i * 4] = 128 + m; d[i * 4 + 1] = 142 + m; d[i * 4 + 2] = 152 + m; d[i * 4 + 3] = 255;
    }
    // flecks
    for (let k = 0; k < 26000; k++) {
      const x = (r() * S) | 0, y = (r() * S) | 0, i = (y * S + x) * 4;
      const t = r();
      const col = t < 0.45 ? [214, 220, 224] : t < 0.8 ? [70, 82, 92] : t < 0.93 ? [158, 176, 196] : [230, 232, 236];
      const sz = r() < 0.15 ? 2 : 1;
      for (let oy = 0; oy < sz; oy++) for (let ox = 0; ox < sz; ox++) {
        const j = (((y + oy) % S) * S + ((x + ox) % S));
        d[j * 4] = col[0]; d[j * 4 + 1] = col[1]; d[j * 4 + 2] = col[2];
        height[j] = 0.6;
      }
      void i;
    }
    ctx.putImageData(img, 0, 0);
    // welded seam every tile (1 texture = 2 m)
    ctx.fillStyle = 'rgba(60,70,80,0.35)';
    ctx.fillRect(0, 0, S, 2);
    for (let x = 0; x < S; x++) { height[x] = 0.0; height[S + x] = 0.1; }
    const scuff = fractalNoise(512, { octaves: 4, base: 2, seed: 9 });
    const rough = grayCanvas(scuff, 512, v => 0.32 + v * 0.22);
    return {
      map: toTexture(c),
      normalMap: toTexture(heightToNormalCanvas(height, S, 0.6), { srgb: false }),
      roughnessMap: toTexture(rough, { srgb: false }),
    };
  });
}

// ---------------------------------------------------------------- walls
export function wallPaint(hex = '#e7e5dd') {
  return once('wall' + hex, () => {
    const S = 512;
    const n = fractalNoise(S, { octaves: 5, base: 8, seed: 21, persistence: 0.6 });
    const c = mkCanvas(S), ctx = c.getContext('2d');
    ctx.fillStyle = hex; ctx.fillRect(0, 0, S, S);
    const img = ctx.getImageData(0, 0, S, S), d = img.data;
    for (let i = 0; i < S * S; i++) { const m = (n[i] - 0.5) * 8; d[i * 4] += m; d[i * 4 + 1] += m; d[i * 4 + 2] += m; }
    ctx.putImageData(img, 0, 0);
    return {
      map: toTexture(c),
      normalMap: toTexture(heightToNormalCanvas(n, S, 1.2), { srgb: false }),
    };
  });
}

// ---------------------------------------------------------------- ceiling (600 mm mineral fibre tiles)
export function ceilingTiles() {
  return once('ceiling', () => {
    const S = 512, r = rng(5);
    const c = mkCanvas(S), ctx = c.getContext('2d');
    ctx.fillStyle = '#efeeea'; ctx.fillRect(0, 0, S, S);
    // fissures
    for (let k = 0; k < 2200; k++) {
      const x = r() * S, y = r() * S, l = 1 + r() * 4, a = r() * Math.PI;
      ctx.strokeStyle = `rgba(120,118,110,${0.15 + r() * 0.25})`; ctx.lineWidth = 0.8 + r();
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
    }
    // T-bar grid (1 texture = one 600 mm tile)
    ctx.fillStyle = '#d9d9d6'; ctx.fillRect(0, 0, S, 10); ctx.fillRect(0, 0, 10, S);
    ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(10, 10, S - 10, 3); ctx.fillRect(10, 10, 3, S - 10);
    const h = new Float32Array(S * S).fill(0.5);
    for (let i = 0; i < S; i++) for (let j = 0; j < 10; j++) { h[j * S + i] = 0; h[i * S + j] = 0; }
    return { map: toTexture(c), normalMap: toTexture(heightToNormalCanvas(h, S, 1.5), { srgb: false }) };
  });
}

// ---------------------------------------------------------------- privacy curtain fabric
export function curtainFabric() {
  return once('curtain', () => {
    const S = 512, r = rng(31);
    const c = mkCanvas(S), ctx = c.getContext('2d');
    ctx.fillStyle = '#5f9bb0'; ctx.fillRect(0, 0, S, S);
    // subtle printed motif (antimicrobial disposable curtain style)
    for (let y = 0; y < S; y += 64) for (let x = 0; x < S; x += 64) {
      const ox = (y / 64) % 2 ? 32 : 0;
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.beginPath(); ctx.arc(x + ox + 16, y + 16, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(20,60,80,0.10)';
      ctx.fillRect(x + ox + 40, y + 36, 14, 14);
    }
    // weave
    const h = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      h[y * S + x] = 0.5 + 0.25 * Math.sin(x * Math.PI / 2) * Math.sin(y * Math.PI / 2) + (r() - 0.5) * 0.1;
    }
    const img = ctx.getImageData(0, 0, S, S), d = img.data;
    for (let i = 0; i < S * S; i++) { const m = (h[i] - 0.5) * 14; d[i * 4] += m; d[i * 4 + 1] += m; d[i * 4 + 2] += m; }
    ctx.putImageData(img, 0, 0);
    return { map: toTexture(c), normalMap: toTexture(heightToNormalCanvas(h, S, 0.8), { srgb: false }) };
  });
}

// Open-weave mesh band at the top of the curtain (lets light and air through).
export function curtainMeshAlpha() {
  return once('curtainMesh', () => {
    const S = 256;
    const c = mkCanvas(S), ctx = c.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    for (let i = -S; i < S * 2; i += 16) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + S, S); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i, S); ctx.lineTo(i + S, 0); ctx.stroke();
    }
    return toTexture(c, { srgb: false });
  });
}

// ---------------------------------------------------------------- linen
export function cottonSheet() {
  return once('sheet', () => {
    const S = 512;
    const wr = fractalNoise(S, { octaves: 4, base: 3, seed: 41, persistence: 0.55 });
    const fine = fractalNoise(S, { octaves: 2, base: 64, seed: 43 });
    const h = new Float32Array(S * S);
    for (let i = 0; i < h.length; i++) h[i] = wr[i] * 0.9 + fine[i] * 0.1;
    const c = grayCanvas(h, S, v => 0.90 + (v - 0.5) * 0.08);
    return { map: toTexture(c), normalMap: toTexture(heightToNormalCanvas(h, S, 6), { srgb: false }) };
  });
}

// Cellular (waffle) hospital blanket
export function cellularBlanket() {
  return once('blanket', () => {
    const S = 256;
    const h = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const cx = (x % 16) - 8, cy = (y % 16) - 8;
      h[y * S + x] = Math.min(1, Math.hypot(cx, cy) / 7);
    }
    const c = mkCanvas(S), ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S), d = img.data;
    for (let i = 0; i < S * S; i++) { const v = 0.75 + h[i] * 0.25; d[i * 4] = 236 * v; d[i * 4 + 1] = 228 * v; d[i * 4 + 2] = 205 * v; d[i * 4 + 3] = 255; }
    ctx.putImageData(img, 0, 0);
    return { map: toTexture(c, { repeat: [3, 3] }), normalMap: toTexture(heightToNormalCanvas(h, S, 3), { srgb: false, repeat: [3, 3] }) };
  });
}

// ---------------------------------------------------------------- mattress / vinyl upholstery
export function upholstery(hex = '#24425e') {
  return once('uph' + hex, () => {
    const S = 256;
    const n = fractalNoise(S, { octaves: 3, base: 32, seed: 51 });
    const c = mkCanvas(S), ctx = c.getContext('2d');
    ctx.fillStyle = hex; ctx.fillRect(0, 0, S, S);
    return { map: toTexture(c), normalMap: toTexture(heightToNormalCanvas(n, S, 2), { srgb: false }) };
  });
}

// ---------------------------------------------------------------- brushed stainless steel
export function brushedMetal() {
  return once('brushed', () => {
    const S = 256, r = rng(61);
    const h = new Float32Array(S * S);
    for (let y = 0; y < S; y++) { const row = r(); for (let x = 0; x < S; x++) h[y * S + x] = row * 0.7 + r() * 0.3; }
    return {
      roughnessMap: toTexture(grayCanvas(h, S, v => 0.25 + v * 0.18), { srgb: false }),
      normalMap: toTexture(heightToNormalCanvas(h, S, 0.4), { srgb: false }),
    };
  });
}

// Wood-effect laminate (wall protection rail / cupboard tops)
export function woodLaminate() {
  return once('wood', () => {
    const S = 512, r = rng(71);
    const c = mkCanvas(S), ctx = c.getContext('2d');
    ctx.fillStyle = '#b58a5a'; ctx.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y++) {
      const w = Math.sin(y * 0.09 + Math.sin(y * 0.013) * 4) * 0.5 + 0.5;
      ctx.fillStyle = `rgba(90,55,25,${0.08 + w * 0.12 + r() * 0.04})`; ctx.fillRect(0, y, S, 1);
    }
    return { map: toTexture(c) };
  });
}

// Soft radial gradient used as fake contact-shadow / ambient occlusion decal.
export function contactShadow() {
  return once('contact', () => {
    const S = 128, c = mkCanvas(S), ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(0.6, 'rgba(0,0,0,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    return toTexture(c, { wrap: false });
  });
}

// Linear vertical gradient for corner AO strips (dark at v=0).
export function aoStrip() {
  return once('aoStrip', () => {
    const c = mkCanvas(4, 128), ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 128, 0, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.38)'); g.addColorStop(0.35, 'rgba(0,0,0,0.12)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 4, 128);
    return toTexture(c, { wrap: false });
  });
}

// Generic label / signage texture.
export function labelTexture(lines, { w = 512, h = 128, bg = '#ffffff', fg = '#1b2a3a', font = 'bold 54px Arial', align = 'center', border = null } = {}) {
  const c = mkCanvas(w, h), ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  if (border) { ctx.strokeStyle = border; ctx.lineWidth = 8; ctx.strokeRect(4, 4, w - 8, h - 8); }
  ctx.fillStyle = fg; ctx.textAlign = align; ctx.textBaseline = 'middle';
  const arr = Array.isArray(lines) ? lines : [lines];
  arr.forEach((ln, i) => {
    const f = typeof ln === 'object' ? ln.font : font;
    const t = typeof ln === 'object' ? ln.text : ln;
    if (typeof ln === 'object' && ln.color) ctx.fillStyle = ln.color; else ctx.fillStyle = fg;
    ctx.font = f;
    ctx.fillText(t, align === 'center' ? w / 2 : 24, (h / (arr.length + 1)) * (i + 1));
  });
  return toTexture(c, { wrap: false });
}
