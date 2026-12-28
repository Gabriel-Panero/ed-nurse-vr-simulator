// Body volumes for keeping the arms out of the body.
//
// At load (bind pose) the skinned body mesh is measured: every vertex is given to the torso
// or thigh segment whose bone moves it most, and each segment records, along its bone, how
// far the body (clothes included) reaches to each side, to the front and to the back. At run
// time a point can then be tested against these elliptical slices in the bone's own space,
// so the volumes bend with the spine and follow the legs.
import * as THREE from 'three';

const SEGMENTS = [
  { id: 'pelvis', bone: 'Pelvis', child: 'Spine', own: ['Pelvis'] },
  { id: 'abdomen', bone: 'Spine', child: 'Spine1', own: ['Spine', 'Spine1'] },
  { id: 'chest', bone: 'Spine2', child: 'Neck', own: ['Spine1', 'Spine2'] },
  { id: 'thighL', bone: 'L_Thigh', child: 'L_Calf', own: ['L_Thigh'] },
  { id: 'thighR', bone: 'R_Thigh', child: 'R_Calf', own: ['R_Thigh'] },
];
const BINS = 7;
const _v = new THREE.Vector3(), _l = new THREE.Vector3();

export function buildVolumes(patient, mesh = null) {
  const b = patient.b;
  const body = mesh || patient.meshes.find((m) => m.userData.role === 'body');
  if (!body || !body.skeleton) return null;
  const names = body.skeleton.bones.map((bn) => bn.name.replace(/^Bip01_?/, ''));
  const segs = SEGMENTS.filter((s) => b[s.bone] && b[s.child]).map((s) => {
    const bone = b[s.bone];
    const scale = bone.getWorldScale(new THREE.Vector3()).x;   // bone space is in avatar units (cm): work in metres
    const u = bone.worldToLocal(b[s.child].getWorldPosition(new THREE.Vector3())).normalize();
    const f0 = patient.fwdLocal[s.bone].clone();
    const f = f0.addScaledVector(u, -f0.dot(u)).normalize();
    const r = new THREE.Vector3().crossVectors(u, f).normalize();
    return { ...s, boneObj: bone, u, f, r, scale, pts: [] };
  });
  const byBone = {};
  for (const s of segs) for (const n of s.own) (byBone[n] || (byBone[n] = [])).push(s);
  const si = body.geometry.attributes.skinIndex, sw = body.geometry.attributes.skinWeight;
  const n = body.geometry.attributes.position.count;
  body.updateMatrixWorld(true);
  // the body mesh is low-poly (a few thousand vertices), so triangle centres and edge midpoints
  // are added to the vertices to fill each segment's slices
  const segOf = new Array(n), wpos = new Array(n);
  for (let i = 0; i < n; i++) {
    let best = -1, bw = 0;
    for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } }
    const segL = byBone[names[best]];
    if (!segL || bw < 0.45) continue;
    body.getVertexPosition(i, _v); body.localToWorld(_v);
    segOf[i] = segL; wpos[i] = _v.clone();
  }
  const add = (segL, w) => { for (const seg of segL) { const l = seg.boneObj.worldToLocal(_l.copy(w)).multiplyScalar(seg.scale); seg.pts.push([l.dot(seg.u), l.dot(seg.f), l.dot(seg.r)]); } };
  for (let i = 0; i < n; i++) if (segOf[i]) add(segOf[i], wpos[i]);
  const idx = body.geometry.index;
  if (idx) for (let t = 0; t < idx.count; t += 3) {
    const a = idx.getX(t), c = idx.getX(t + 1), d = idx.getX(t + 2), seg = segOf[a];
    if (!seg || segOf[c] !== seg || segOf[d] !== seg) continue;
    add(seg, _v.copy(wpos[a]).add(wpos[c]).add(wpos[d]).multiplyScalar(1 / 3));
    add(seg, _v.copy(wpos[a]).add(wpos[c]).multiplyScalar(0.5));
    add(seg, _v.copy(wpos[c]).add(wpos[d]).multiplyScalar(0.5));
  }
  const out = [];
  for (const s of segs) {
    if (s.pts.length < 30) continue;
    const us = s.pts.map((p) => p[0]).sort((a, c) => a - c);
    const u0 = us[Math.floor(us.length * 0.01)], u1 = us[Math.floor(us.length * 0.99)];
    const bins = Array.from({ length: BINS }, () => ({ f: [], r: [] }));
    for (const [pu, pf, pr] of s.pts) {
      const x = ((pu - u0) / (u1 - u0)) * BINS;
      // each vertex also counts for the neighbouring slice it is close to, which smooths thin slices
      const k = Math.min(BINS - 1, Math.max(0, Math.floor(x)));
      bins[k].f.push(pf); bins[k].r.push(pr);
      const k2 = x - k < 0.3 ? k - 1 : x - k > 0.7 ? k + 1 : -1;
      if (k2 >= 0 && k2 < BINS) { bins[k2].f.push(pf); bins[k2].r.push(pr); }
    }
    // robust extents (97th percentile) so stray vertices do not inflate a slice
    const pct = (arr, q) => { if (!arr.length) return null; const a = arr.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * q))]; };
    const slices = bins.map((B) => (B.f.length < 12 ? { fMax: null } : { fMax: pct(B.f, 0.97), fMin: pct(B.f, 0.03), rPos: pct(B.r, 0.97), rNeg: pct(B.r, 0.03) }));
    // fill empty slices from neighbours
    for (let pass = 0; pass < BINS; pass++) for (let k = 0; k < BINS; k++) if (slices[k].fMax == null) { const nb = slices[k - 1] && slices[k - 1].fMax != null ? slices[k - 1] : slices[k + 1] && slices[k + 1].fMax != null ? slices[k + 1] : null; if (nb) Object.assign(slices[k], nb); }
    if (slices.some((q) => q.fMax == null)) continue;
    out.push({ id: s.id, bone: s.boneObj, u: s.u, f: s.f, r: s.r, scale: s.scale, u0, u1, slices });
  }
  return out;
}

// Cache each segment's inverse bone matrix once per frame (after the spine and legs are posed).
export function prepareVolumes(vols) {
  if (!vols) return;
  for (const V of vols) (V.inv || (V.inv = new THREE.Matrix4())).copy(V.bone.matrixWorld).invert();
}

// Test a world point against the body. Returns null when clear, otherwise
// { depth (m), seg, out (the point pushed just outside the surface) }.
// `radius` inflates the body (thickness of the limb or hand being tested).
export function bodyHit(vols, p, radius = 0.04, only = null) {
  if (!vols) return null;
  let worst = null;
  for (const V of vols) {
    if (only && !only.includes(V.id)) continue;
    const l = (V.inv ? _l.copy(p).applyMatrix4(V.inv) : V.bone.worldToLocal(_l.copy(p))).multiplyScalar(V.scale);
    const u = l.dot(V.u);
    if (u < V.u0 - radius * 0.5 || u > V.u1 + radius * 0.5) continue;
    const x = THREE.MathUtils.clamp(((u - V.u0) / (V.u1 - V.u0)) * BINS - 0.5, 0, BINS - 1);
    const k0 = Math.floor(x), k1 = Math.min(BINS - 1, k0 + 1), a = x - k0;
    const S0 = V.slices[k0], S1 = V.slices[k1], mix = (key) => S0[key] * (1 - a) + S1[key] * a;
    const fMax = mix('fMax'), fMin = mix('fMin'), rPos = mix('rPos'), rNeg = mix('rNeg');
    const f = l.dot(V.f), r = l.dot(V.r);
    const fc = (fMax + fMin) / 2, D = (fMax - fMin) / 2 + radius;
    const rc = (rPos + rNeg) / 2, W = (rPos - rNeg) / 2 + radius;
    const e = ((r - rc) / W) ** 2 + ((f - fc) / D) ** 2;
    if (e >= 1) continue;
    const se = Math.sqrt(Math.max(e, 1e-6));
    const depth = (1 - se) * Math.min(W, D);
    if (worst && worst.depth >= depth) continue;
    const k = e < 1e-4 ? 0 : 1 / se;
    const nr = e < 1e-4 ? rc : rc + (r - rc) * k, nf = e < 1e-4 ? fc + D : fc + (f - fc) * k;
    const local = new THREE.Vector3().addScaledVector(V.u, u).addScaledVector(V.f, nf).addScaledVector(V.r, nr);
    worst = { depth, seg: V.id, out: local.multiplyScalar(1 / V.scale).applyMatrix4(V.bone.matrixWorld) };
  }
  return worst;
}

// Push a point out of the body (a few passes, because slices overlap at the joints).
export function pushOut(vols, p, radius = 0.04, only = null) {
  for (let i = 0; i < 3; i++) {
    const h = bodyHit(vols, p, radius, only); if (!h) break;
    const dir = h.out.clone().sub(p); const len = dir.length();
    p.copy(h.out); if (len > 1e-6) p.addScaledVector(dir, 0.002 / len);
  }
  return p;
}
