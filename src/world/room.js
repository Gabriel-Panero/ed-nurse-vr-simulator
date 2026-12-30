// A treatment room built on a 3D scan of a real room (tools/scan-room/convert.py).
//
// The scan supplies the true walls (with their door and window openings), floor, ceiling and
// where the storage units and sink stand. Here they are given clinical finishes: wipe-clean
// paint, sheet vinyl with coved skirting, crash rails, ceiling tiles, a hospital door with a
// vision panel and kick plate, a window with daylight and vertical blinds, white clinical
// cupboards with labelled doors and a grey worktop, and a hand-wash sink with elbow taps.
// The bay equipment (trolley, wall gases, monitor, carts) is placed by environment.js against
// the walls the converter chose as the bed-head wall and the nurse's side wall.
import * as THREE from 'three';

const SUPPLIES = [
  ['Garze', 'Gauze'], ['Siringhe', 'Syringes'], ['Cateteri EV', 'IV cannulas'], ['Medicazioni', 'Dressings'],
  ['Guanti', 'Gloves'], ['Elettrodi ECG', 'ECG electrodes'], ['Deflussori', 'Giving sets'], ['Provette', 'Blood tubes'],
  ['Telini sterili', 'Sterile drapes'], ['Aghi', 'Needles'], ['Cerotti', 'Tapes'], ['Ossigenoterapia', 'Oxygen masks'],
];

export function buildRoomShell(root, scene, M, room, H, lang = 'it') {
  const { box, cyl, label, aoFloor } = H;
  const out = { lights: [], bakeLights: [] };
  const geomOf = (part) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(part.pos, 3));
    g.setIndex(part.idx);
    return g.toNonIndexed();
  };
  const tex = (m, keys, rep = 1) => { const c = m.clone(); for (const k of keys) if (m[k]) { c[k] = m[k].clone(); c[k].repeat.set(rep, rep); c[k].wrapS = c[k].wrapT = THREE.RepeatWrapping; c[k].needsUpdate = true; } return c; };

  // ------------------------------------------------------------------ walls (as scanned, openings included)
  const wallMat = tex(M.wall, ['map', 'normalMap']);
  for (const part of room.walls) {
    const g = geomOf(part), p = g.attributes.position;
    g.computeBoundingBox(); const bb = g.boundingBox; const alongX = bb.max.x - bb.min.x >= bb.max.z - bb.min.z;
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { uv[i * 2] = (alongX ? p.getX(i) : p.getZ(i)) / 3.0; uv[i * 2 + 1] = p.getY(i) / 1.5; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, wallMat); m.castShadow = m.receiveShadow = true; root.add(m);
  }
  // floor: sheet vinyl (top face only, from the scanned slab)
  const floorMat = tex(M.floor, ['map', 'normalMap', 'roughnessMap']);
  const floorTop = [];
  for (const part of room.floor) {
    const g = geomOf(part), p = g.attributes.position, keep = [];
    for (let i = 0; i < p.count; i += 3) if (p.getY(i) > -0.02 && p.getY(i + 1) > -0.02 && p.getY(i + 2) > -0.02) for (let k = 0; k < 3; k++) keep.push(p.getX(i + k), 0, p.getZ(i + k));
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
    const uv = []; for (let i = 0; i < keep.length; i += 3) uv.push(keep[i] / 2, keep[i + 2] / 2);
    fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); fg.computeVertexNormals();
    // make sure it faces up
    const n = fg.attributes.normal; if (n.count && n.getY(0) < 0) { fg.index = null; const P = fg.attributes.position.array; for (let i = 0; i < P.length; i += 9) for (let k = 0; k < 3; k++) { const t = P[i + 3 + k]; P[i + 3 + k] = P[i + 6 + k]; P[i + 6 + k] = t; } fg.computeVertexNormals(); }
    const m = new THREE.Mesh(fg, floorMat); m.receiveShadow = true; root.add(m); floorTop.push(keep);
  }
  // ceiling tiles
  const ceilMat = tex(M.ceiling, ['map', 'normalMap']); ceilMat.side = THREE.DoubleSide;
  for (const part of room.ceilings) {
    const g = geomOf(part), p = g.attributes.position, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / 0.6; uv[i * 2 + 1] = p.getZ(i) / 0.6; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, ceilMat); m.receiveShadow = true; root.add(m);
  }

  // ------------------------------------------------------------------ skirting, crash rails, corner shading along the walls
  // the floor outline (boundary edges of its top face), minus the door openings
  const edges = new Map(); const key = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  const vk = (x, z) => `${x.toFixed(3)},${z.toFixed(3)}`;
  for (const keep of floorTop) for (let i = 0; i < keep.length; i += 9) {
    const v = [0, 3, 6].map((o) => vk(keep[i + o], keep[i + o + 2]));
    for (const [a, b] of [[v[0], v[1]], [v[1], v[2]], [v[2], v[0]]]) { const k = key(a, b); edges.set(k, (edges.get(k) || 0) + 1); }
  }
  const B = room.bounds, cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2;
  const skirtMat = tex(M.floor, ['map']); skirtMat.map.repeat.set(1, 1);
  const aoMat = H.aoMat;
  const strip = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0); if (len < 0.05) return;
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    let nx = -(z1 - z0) / len, nz = (x1 - x0) / len;
    if ((cx - mx) * nx + (cz - mz) * nz < 0) { nx = -nx; nz = -nz; }
    const ry = Math.atan2(nx, nz);
    const sk = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.1), skirtMat); sk.position.set(mx + nx * 0.003, 0.05, mz + nz * 0.003); sk.rotation.y = ry; root.add(sk);
    const rail = box(len, 0.14, 0.025, M.wood, mx + nx * 0.013, 0.92, mz + nz * 0.013, { r: 0.01 }); rail.rotation.y = ry; root.add(rail);
    const a = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.35), aoMat); a.position.set(mx + nx * 0.005, 0.276, mz + nz * 0.005); a.rotation.y = ry; root.add(a);
  };
  for (const [k, n] of edges) {
    if (n !== 1) continue;
    const [p, q] = k.split('|').map((s) => s.split(',').map(Number));
    // cut out door openings
    let segs = [[0, 1]];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (const d of room.doors) {
      const t = (pt) => ((pt[0] - p[0]) * (q[0] - p[0]) + (pt[1] - p[1]) * (q[1] - p[1])) / (len * len);
      const off = Math.abs((d.a[0] - p[0]) * (q[1] - p[1]) - (d.a[1] - p[1]) * (q[0] - p[0])) / len;
      if (off > 0.15) continue;
      const ta = Math.min(t(d.a), t(d.b)) - 0.06 / len, tb = Math.max(t(d.a), t(d.b)) + 0.06 / len;
      segs = segs.flatMap(([s0, s1]) => (tb <= s0 || ta >= s1 ? [[s0, s1]] : [[s0, Math.max(s0, ta)], [Math.min(s1, tb), s1]].filter(([u, v]) => v - u > 0.01)));
    }
    for (const [s0, s1] of segs) strip(p[0] + (q[0] - p[0]) * s0, p[1] + (q[1] - p[1]) * s0, p[0] + (q[0] - p[0]) * s1, p[1] + (q[1] - p[1]) * s1);
  }

  // ------------------------------------------------------------------ doors: hospital door with vision panel and kick plate
  const leafMat = new THREE.MeshStandardMaterial({ color: '#d9d4c7', roughness: 0.55 });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#b8bec6', roughness: 0.4, metalness: 0.3 });
  for (const d of room.doors) {
    const w = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]), h = d.y1 - d.y0;
    const g = new THREE.Group();
    const mx = (d.a[0] + d.b[0]) / 2, mz = (d.a[1] + d.b[1]) / 2;
    g.position.set(mx - d.normal[0] * 0.05, d.y0, mz - d.normal[1] * 0.05);
    g.rotation.y = Math.atan2(d.normal[0], d.normal[1]);
    const leafH = Math.min(2.1, h - 0.05);
    g.add(box(w + 0.1, 0.06, 0.12, frameMat, 0, leafH + 0.03, 0));                                // head
    for (const s of [-1, 1]) g.add(box(0.05, h, 0.12, frameMat, s * (w / 2 + 0.025), h / 2, 0));  // jambs
    g.add(box(w - 0.01, leafH - 0.01, 0.045, leafMat, 0, leafH / 2, 0, { r: 0.006 }));
    const vis = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.7), M.glass); vis.position.set(w * 0.22, 1.35, 0.024); g.add(vis);
    g.add(box(0.2, 0.76, 0.006, frameMat, w * 0.22, 1.35, 0.022, { cast: false }).translateZ(-0.002));
    g.add(box(w - 0.06, 0.28, 0.004, M.steel, 0, 0.16, 0.025, { cast: false }));                 // kick plate
    g.add(box(0.1, 0.3, 0.006, M.steel, -w * 0.36, 1.1, 0.026, { cast: false }));                 // push plate
    const lever = box(0.14, 0.022, 0.022, M.chrome, -w * 0.33, 1.02, 0.06, { r: 0.008 }); g.add(lever);
    g.add(cyl(0.022, 0.022, 0.04, M.chrome, -w * 0.4, 1.02, 0.04).rotateX(Math.PI / 2));
    if (h - leafH > 0.25) {                                                                          // glazed transom over a tall opening
      const tr = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.02, h - leafH - 0.08), M.glass); tr.position.set(0, leafH + 0.06 + (h - leafH - 0.08) / 2, 0); g.add(tr);
    }
    // the corridor outside, seen through the vision panel and the transom
    const corr = (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d');
      const gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#e9ebe8'); gr.addColorStop(0.7, '#dfe1dc'); gr.addColorStop(0.71, '#b9c4c9'); gr.addColorStop(1, '#a9b4b9');
      x.fillStyle = gr; x.fillRect(0, 0, 128, 256); x.fillStyle = '#c6a77a'; x.fillRect(0, 150, 128, 6);
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx; })();
    const back = new THREE.Mesh(new THREE.PlaneGeometry(w + 1.2, h + 0.4), new THREE.MeshBasicMaterial({ map: corr, toneMapped: false, color: '#d8d8d8' }));
    back.position.set(0, (h + 0.4) / 2 - 0.2, -1.2); g.add(back);
    const sign = label(() => [{ text: lang === 'it' ? 'Box 1' : 'Bay 1', font: 'bold 60px Arial', color: '#ffffff' }], 0.2, 0.08, { bg: '#005eb8' }, 256);
    sign.position.set(w * 0.22, 1.85, 0.026); g.add(sign);
    root.add(g);
  }

  // ------------------------------------------------------------------ windows: frame, daylight outside, vertical blinds
  const pvc = new THREE.MeshStandardMaterial({ color: '#f2f2ef', roughness: 0.35 });
  const sky = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#cfe1f2'); g.addColorStop(0.62, '#eef3f6'); g.addColorStop(0.63, '#b7bcb4'); g.addColorStop(1, '#8e958c');
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    x.fillStyle = 'rgba(160,166,170,0.9)'; for (let i = 0; i < 6; i++) x.fillRect(i * 44 + 6, 118 - (i % 3) * 18, 36, 60 + (i % 3) * 18);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  for (const wdw of room.windows) {
    const w = Math.hypot(wdw.b[0] - wdw.a[0], wdw.b[1] - wdw.a[1]), h = wdw.y1 - wdw.y0;
    const g = new THREE.Group();
    const mx = (wdw.a[0] + wdw.b[0]) / 2, mz = (wdw.a[1] + wdw.b[1]) / 2;
    g.position.set(mx - wdw.normal[0] * 0.05, wdw.y0, mz - wdw.normal[1] * 0.05); g.rotation.y = Math.atan2(wdw.normal[0], wdw.normal[1]);
    const view = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: sky, toneMapped: false })); view.position.set(0, h / 2, -0.12); g.add(view);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(w, h), M.glass); gl.position.set(0, h / 2, 0); g.add(gl);
    for (const s of [-1, 1]) g.add(box(0.06, h, 0.1, pvc, s * (w / 2 - 0.03), h / 2, 0));
    g.add(box(w, 0.06, 0.1, pvc, 0, 0.03, 0)); g.add(box(w, 0.06, 0.1, pvc, 0, h - 0.03, 0)); g.add(box(0.05, h, 0.08, pvc, 0, h / 2, 0));
    g.add(box(w + 0.08, 0.025, 0.2, pvc, 0, -0.012, 0.08));                                        // sill
    // vertical blinds, half drawn
    const slat = new THREE.MeshStandardMaterial({ color: '#e9e6dc', roughness: 0.8, side: THREE.DoubleSide });
    g.add(box(w + 0.1, 0.03, 0.05, pvc, 0, h + 0.06, 0.12));
    const n = Math.round(w / 0.09);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (i + 0.5) * (w / n); if (x > w * 0.1) continue;
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.085, h + 0.04), slat); s.position.set(x, h / 2 + 0.02, 0.12); s.rotation.y = 0.9; g.add(s);
    }
    root.add(g);
    // daylight through the window (soft, cool)
    const ra = new THREE.RectAreaLight(0xe8f0ff, 2.2, w * 0.9, h * 0.9);
    ra.position.set(mx + wdw.normal[0] * 0.05, wdw.y0 + h / 2, mz + wdw.normal[1] * 0.05);
    ra.lookAt(mx + wdw.normal[0] * 2, wdw.y0 + h / 2 - 0.6, mz + wdw.normal[1] * 2); scene.add(ra); out.lights.push(ra);
  }

  // ------------------------------------------------------------------ clinical cupboards (where the scan found storage)
  const carcass = new THREE.MeshStandardMaterial({ color: '#f1f1ee', roughness: 0.5 });
  const doorMat = new THREE.MeshStandardMaterial({ color: '#f6f6f3', roughness: 0.42 });
  const top = new THREE.MeshStandardMaterial({ color: '#8f9499', roughness: 0.6 });
  const plinth = new THREE.MeshStandardMaterial({ color: '#3a3f45', roughness: 0.7 });
  let lab = 0;
  for (const c of room.cabinets) {
    const [x0, y0, z0] = c.min, [x1, y1, z1] = c.max, f = c.face;
    const along = f[0] !== 0 ? 'z' : 'x';                       // doors run along the wall
    const W = along === 'x' ? x1 - x0 : z1 - z0, D = along === 'x' ? z1 - z0 : x1 - x0;
    const g = new THREE.Group(); g.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); g.rotation.y = Math.atan2(f[0], f[1]);
    // local frame: x along the wall, +z towards the room
    const base = c.kind === 'base', yb = base ? 0.1 : y0, yt = base ? y1 - 0.03 : y1;
    if (base) { g.add(box(W, 0.1, D - 0.06, plinth, 0, 0.05, -0.03, { cast: false })); g.add(box(W + 0.02, 0.03, D + 0.03, top, 0, y1 - 0.015, 0.012)); }
    g.add(box(W, yt - yb, D - 0.02, carcass, 0, (yb + yt) / 2, -0.01));
    const nd = Math.max(1, Math.round(W / 0.5)), dw = W / nd;
    for (let i = 0; i < nd; i++) {
      const x = -W / 2 + (i + 0.5) * dw;
      const hgt = yt - yb - 0.008;
      g.add(box(dw - 0.006, hgt, 0.018, doorMat, x, (yb + yt) / 2, D / 2 - 0.009 + 0.001, { r: 0.003 }));
      const hy = base ? yt - 0.08 : yb + 0.08;
      const hd = box(0.12, 0.012, 0.022, M.steel, x + (i % 2 ? -1 : 1) * (dw / 2 - 0.08), hy, D / 2 + 0.012, { r: 0.005 }); hd.rotation.z = Math.PI / 2; g.add(hd);
      const [it, en] = SUPPLIES[lab++ % SUPPLIES.length];
      const l = label(() => [{ text: lang === 'it' ? it : en, font: 'bold 44px Arial', color: '#1d2b3a' }], Math.min(0.2, dw - 0.08), 0.05, { bg: '#ffffff' }, 256);
      l.position.set(x, base ? yt - 0.17 : yb + 0.18, D / 2 + 0.0015); g.add(l);
    }
    root.add(g);
    if (base) aoFloor(W + 0.1, D + 0.15, g.position.x + f[0] * 0.05, g.position.z + f[1] * 0.05);
  }

  // ------------------------------------------------------------------ hand-wash sink (where the scan found the sink)
  for (const s of room.sinks) {
    const [x0, , z0] = s.min, [x1, y1, z1] = s.max, f = s.face;
    const g = new THREE.Group(); g.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); g.rotation.y = Math.atan2(f[0], f[1]);
    const topY = Math.max(0.86, Math.min(0.98, y1 - 0.08));
    const ceramic = new THREE.MeshPhysicalMaterial({ color: '#fbfbf9', roughness: 0.12, clearcoat: 1 });
    g.add(box(0.5, 0.03, 0.4, ceramic, 0, topY + 0.016, 0, { r: 0.02 }));
    g.add(box(0.4, 0.012, 0.3, new THREE.MeshStandardMaterial({ color: '#d9dcde', roughness: 0.3 }), 0, topY + 0.022, 0.01, { cast: false }));
    g.add(cyl(0.018, 0.018, 0.012, M.chrome, 0, topY + 0.03, 0.03));
    // elbow-lever mixer on the wall-side deck
    const tap = new THREE.Group(); tap.position.set(0, topY + 0.03, -0.16);
    tap.add(cyl(0.022, 0.025, 0.07, M.chrome, 0, 0.035, 0));
    const spout = box(0.024, 0.024, 0.2, M.chrome, 0, 0.16, 0.08, { r: 0.01 }); spout.rotation.x = 0.35; tap.add(spout);
    tap.add(cyl(0.014, 0.014, 0.16, M.chrome, 0, 0.09, 0).rotateX(Math.PI / 2).rotateZ(0.5).translateX(0.05));
    const lever = box(0.22, 0.016, 0.016, M.chrome, 0.1, 0.08, 0, { r: 0.006 }); tap.add(lever);
    g.add(tap);
    // soap and paper towel dispensers on the wall above, hand hygiene sign
    const wallZ = -(f[0] !== 0 ? (x1 - x0) : (z1 - z0)) / 2 - 0.01;
    g.add(box(0.11, 0.2, 0.1, M.plasticWhite, -0.3, topY + 0.42, wallZ + 0.05, { r: 0.015 }));
    g.add(box(0.3, 0.36, 0.11, M.plasticWhite, 0.18, topY + 0.6, wallZ + 0.055, { r: 0.02 }));
    g.add(box(0.2, 0.012, 0.03, M.plasticGrey, 0.18, topY + 0.43, wallZ + 0.1));
    const hy = label(() => [{ text: lang === 'it' ? 'Igiene delle mani' : 'Hand hygiene', font: 'bold 46px Arial', color: '#005eb8' }, { text: lang === 'it' ? '40-60 secondi' : '40-60 seconds', font: '36px Arial', color: '#333' }], 0.3, 0.16, { bg: '#ffffff' }, 512);
    hy.position.set(-0.22, topY + 0.74, wallZ + 0.003); g.add(hy);
    root.add(g);
  }

  // ceiling lights for the whole room (the bay's own panels are added by environment.js)
  out.panels = [];
  const isBay = (x, z) => x > -1.7 && x < 1.75 && z > -1.6 && z < 1.25;
  for (let x = B.x0 + 0.9; x < B.x1 - 0.4; x += 1.5) for (let z = B.z0 + 0.9; z < B.z1 - 0.4; z += 1.5) if (!isBay(x, z)) out.panels.push([x, z]);
  return out;
}
