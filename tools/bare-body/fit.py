"""Step 2: fit the shaped MakeHuman body to Roberto's (Rocketbox) skeleton, give it Rocketbox
bone weights, cut the head off at the neck so his own head (with its expressions) sits on top,
and blend the neck into the head mesh. Writes fitted.npz (in the avatar's mesh space, cm)."""
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
WORK = _os.environ.get('BARE_WORK', _os.path.join(HERE, 'work')); _os.makedirs(WORK, exist_ok=True)
ROOT = _os.path.abspath(_os.path.join(HERE, '..', '..'))
MH = _os.environ.get('MH_DATA', _os.path.join(HERE, 'makehuman', 'makehuman', 'data'))
import json, numpy as np

mh = np.load(WORK + '/mh_shaped.npz')
V0, VT, F, FT = mh['V'], mh['VT'], mh['F'], mh['FT']
rig = json.load(open(WORK + '/mh_rig.json'))
B, Wmh = rig['bones'], rig['weights']
rb = json.load(open(WORK + '/rb.json'))
M4 = lambda a: np.array(a).reshape(4, 4, order='F')
BM = M4(rb['meshes']['body']['bindMatrix'])
RB = {}
for n, bi in zip(rb['bones'], rb['boneInverses']):
    RB[n.replace('Bip01_', '')] = (np.linalg.inv(BM) @ np.linalg.inv(M4(bi)))[:3, 3]
RB_INDEX = {n.replace('Bip01_', ''): i for i, n in enumerate(rb['bones'])}

OFF = np.array([0.0, 0.8, 77.6])
def conv(p):
    p = np.asarray(p, float) * 10.0
    return np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1) + OFF

V = conv(V0)
H = {n: conv(b['head']) for n, b in B.items()}
T = {n: conv(b['tail']) for n, b in B.items()}

# ---------------------------------------------------------------- joint targets
target = {}          # 'bone.h' / 'bone.t' -> position in Rocketbox space
def chain(points, anchors, rbpoly):
    """points: list of MH joint keys; anchors: {index_in_points: index_in_rbpoly};
    joints between two anchors are placed at the same arc-length fraction on the RB polyline."""
    P = [H[k[:-2]] if k.endswith('.h') else T[k[:-2]] for k in points]
    idx = sorted(anchors)
    for a, b in zip(idx[:-1], idx[1:]):
        ra, rbi = anchors[a], anchors[b]
        poly = np.array(rbpoly[ra:rbi + 1])
        seg = np.linalg.norm(np.diff(poly, axis=0), axis=1); cum = np.concatenate([[0], np.cumsum(seg)]); L = cum[-1]
        mseg = [np.linalg.norm(P[i + 1] - P[i]) for i in range(a, b)]; mcum = np.concatenate([[0], np.cumsum(mseg)]); ML = mcum[-1]
        for j in range(a, b + 1):
            f = mcum[j - a] / ML if ML > 0 else 0
            d = f * L; k = min(len(seg) - 1, np.searchsorted(cum, d, side='right') - 1)
            k = max(0, k); t = (d - cum[k]) / seg[k] if seg[k] > 0 else 0
            target[points[j]] = poly[k] + (poly[k + 1] - poly[k]) * t

headTop = RB['Head'] + np.array([0, 0.0, 21.0])
chain(['spine05.h', 'spine04.h', 'spine03.h', 'spine02.h', 'spine01.h', 'neck01.h', 'neck02.h', 'neck03.h', 'head.h', 'head.t'],
      {0: 0, 5: 4, 8: 5, 9: 6}, [RB['Pelvis'], RB['Spine'], RB['Spine1'], RB['Spine2'], RB['Neck'], RB['Head'], headTop])
for s in 'LR':
    S = s
    chain([f'clavicle.{s}.h', f'shoulder01.{s}.h', f'upperarm01.{s}.h', f'upperarm02.{s}.h', f'lowerarm01.{s}.h', f'lowerarm02.{s}.h', f'wrist.{s}.h'],
          {0: 0, 2: 1, 4: 2, 6: 3}, [RB[f'{S}_Clavicle'], RB[f'{S}_UpperArm'], RB[f'{S}_Forearm'], RB[f'{S}_Hand']])
    chain([f'upperleg01.{s}.h', f'upperleg02.{s}.h', f'lowerleg01.{s}.h', f'lowerleg02.{s}.h', f'foot.{s}.h', f'foot.{s}.t'],
          {0: 0, 2: 1, 4: 2, 5: 3}, [RB[f'{S}_Thigh'], RB[f'{S}_Calf'], RB[f'{S}_Foot'], RB[f'{S}_Toe0']])
    target[f'pelvis.{s}.t'] = RB[f'{S}_Thigh']
    # the MakeHuman foot bone is short (ankle to mid-foot): aim it at Roberto's toes but keep its length
    fh = target[f'foot.{s}.h']; d = RB[f'{S}_Toe0'] - RB[f'{S}_Foot']
    target[f'foot.{s}.t'] = fh + d / np.linalg.norm(d) * np.linalg.norm(T[f'foot.{s}'] - H[f'foot.{s}']) * 1.04
    for k, rbf in zip(range(1, 6), ['0', '1', '2', '3', '4']):
        j0, j1, j2 = RB[f'{S}_Finger{rbf}'], RB[f'{S}_Finger{rbf}1'], RB[f'{S}_Finger{rbf}2']
        tip = j2 + (j2 - j1) * 0.85
        chain([f'finger{k}-1.{s}.h', f'finger{k}-2.{s}.h', f'finger{k}-3.{s}.h', f'finger{k}-3.{s}.t'], {0: 0, 1: 1, 2: 2, 3: 3}, [j0, j1, j2, tip])
        if k >= 2: target[f'metacarpal{k - 1}.{s}.t'] = j0
    target[f'wrist.{s}.t'] = RB[f'{S}_Hand'] + 0.3 * (RB[f'{S}_Finger2'] - RB[f'{S}_Hand'])   # base of the palm
target['root.t'] = target['spine05.h']
target['pelvis.L.h'] = target['pelvis.R.h'] = target['spine05.h']

# a bone's tail is its child's head: share the target
for n, b in B.items():
    if n + '.t' in target: continue
    for c, cb in B.items():
        if cb['parent'] == n and np.linalg.norm(H[c] - T[n]) < 1e-4 and c + '.h' in target:
            target[n + '.t'] = target[c + '.h']; break
for n, b in B.items():
    p = b['parent']
    if p and n + '.h' not in target and np.linalg.norm(H[n] - T[p]) < 1e-4 and p + '.t' in target:
        target[n + '.h'] = target[p + '.t']

# ---------------------------------------------------------------- per-bone affine transforms
def rot(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b)
    v = np.cross(a, b); c = np.dot(a, b)
    if c < -0.9999:
        ax = np.cross(a, [1, 0, 0]); ax /= np.linalg.norm(ax); return 2 * np.outer(ax, ax) - np.eye(3)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K * (1 / (1 + c))

order, seen = [], set()
def visit(n):
    if n in seen: return
    p = B[n]['parent']
    if p: visit(p)
    seen.add(n); order.append(n)
for n in B: visit(n)

A = {}
for n in order:
    h, t = H[n], T[n]
    p = B[n]['parent']
    th, tt = target.get(n + '.h'), target.get(n + '.t')
    par = A.get(p) if p else None
    apply = (lambda M, x: M[0] @ x + M[1])
    if th is None: th = apply(par, h) if par is not None else h + (target['spine05.h'] - H['spine05'])
    if tt is None: tt = apply(par, t) if par is not None else t + (target['spine05.h'] - H['spine05'])
    u = t - h; L0 = np.linalg.norm(u)
    if L0 < 1e-6:
        A[n] = par if par is not None else (np.eye(3), th - h); continue
    if np.linalg.norm(tt - th) < 1e-6:
        print('degenerate target for', n); A[n] = par if par is not None else (np.eye(3), th - h); continue
    R = rot(u, tt - th); s = np.linalg.norm(tt - th) / L0
    uh = u / L0
    # a little more girth than the base body, so the torso and arms suit Roberto's head and frame
    base = n.split('.')[0]
    gp = 1.07 if base.startswith(('spine', 'clavicle', 'shoulder', 'breast', 'neck', 'upperarm', 'root', 'pelvis')) else 1.04 if base.startswith(('lowerarm', 'upperleg')) else 1.0
    S = gp * (np.eye(3) - np.outer(uh, uh)) + s * np.outer(uh, uh)
    Mlin = R @ S
    A[n] = (Mlin, th - Mlin @ h)

# per-vertex MakeHuman weights
nV = len(V)
vw = [[] for _ in range(nV)]
for bn, lst in Wmh.items():
    for vi, w in lst:
        vw[vi].append((bn, w))
Vfit = np.zeros_like(V)
for i in range(nV):
    if not vw[i]:
        M = A['spine05']; Vfit[i] = M[0] @ V[i] + M[1]; continue
    acc = np.zeros(3); tw = 0
    for bn, w in vw[i]:
        M = A[bn]; acc += w * (M[0] @ V[i] + M[1]); tw += w
    Vfit[i] = acc / tw

# ---------------------------------------------------------------- Rocketbox weights
def rbname(n):
    base, side = n.split('.')[0], (n.split('.')[1] if '.' in n else None)
    S = side
    if base in ('root', 'spine05', 'pelvis'): return [('Pelvis', 1)]
    if base in ('spine04', 'spine03'): return [('Spine', 1)]
    if base == 'spine02': return [('Spine1', 1)]
    if base in ('spine01', 'breast'): return [('Spine2', 1)]
    if base.startswith('neck'): return [('Neck', 1)]
    if base == 'clavicle': return [(f'{S}_Clavicle', 1)]
    if base == 'shoulder01': return [(f'{S}_Clavicle', 0.4), (f'{S}_UpperArm', 0.6)]
    if base.startswith('upperarm'): return [(f'{S}_UpperArm', 1)]
    if base.startswith('lowerarm'): return [(f'{S}_Forearm', 1)]
    if base == 'wrist' or base.startswith('metacarpal'): return [(f'{S}_Hand', 1)]
    if base.startswith('finger'):
        k, j = base[6:].split('-'); k, j = int(k), int(j)
        return [(f'{S}_Finger{k - 1}' + ['', '1', '2'][j - 1], 1)]
    if base.startswith('upperleg'): return [(f'{S}_Thigh', 1)]
    if base.startswith('lowerleg'): return [(f'{S}_Calf', 1)]
    if base == 'foot': return [(f'{S}_Foot', 1)]
    if base.startswith('toe'): return [(f'{S}_Toe0', 1)]
    return [('Head', 1)]

SI = np.zeros((nV, 4), int); SW = np.zeros((nV, 4))
for i in range(nV):
    acc = {}
    for bn, w in (vw[i] or [('spine05', 1)]):
        for rbn, k in rbname(bn):
            acc[rbn] = acc.get(rbn, 0) + w * k
    top = sorted(acc.items(), key=lambda x: -x[1])[:4]
    tot = sum(w for _, w in top)
    for j, (rbn, w) in enumerate(top):
        SI[i, j] = RB_INDEX[rbn]; SW[i, j] = w / tot

# ---------------------------------------------------------------- neck: blend into the head mesh, cut above
# Roberto's head mesh ends in a neck tube that goes down into the collar (lower at the throat
# than at the nape). The new body's neck is narrowed to sit just inside that tube and is cut
# a few centimetres inside it, so the head (with its expressions and skin) covers the join.
head = rb['meshes']['head']; HP = np.array(head['pos']).reshape(-1, 3); HI = np.array(head['idx']).reshape(-1, 3)
from collections import Counter, defaultdict
ec = Counter()
for a_, b_, c_ in HI:
    for e in ((a_, b_), (b_, c_), (c_, a_)): ec[tuple(sorted(e))] += 1
adj = defaultdict(list)
for (a_, b_), k in ec.items():
    if k == 1: adj[a_].append(b_); adj[b_].append(a_)
low = min(adj, key=lambda v: HP[v, 2]); seen, st = set(), [low]
while st:
    x_ = st.pop()
    if x_ in seen: continue
    seen.add(x_); st += adj[x_]
ringp = HP[sorted(seen)]
ctr = np.array([0.0, 0.0])
NB = 24
ra = np.arctan2(ringp[:, 1] - ctr[1], ringp[:, 0] - ctr[0]); rr = np.linalg.norm(ringp[:, :2] - ctr, axis=1)
rbin = ((ra + np.pi) / (2 * np.pi) * NB).astype(int) % NB
zb = np.full(NB, np.nan); rbv = np.full(NB, np.nan)
for k in range(NB):
    m = rbin == k
    if m.any(): j = np.argmin(np.where(m, ringp[:, 2], 1e9)); zb[k] = ringp[j, 2]; rbv[k] = rr[j]
ok = ~np.isnan(zb); idxs = np.arange(NB)
zb = np.interp(idxs, idxs[ok], zb[ok], period=NB); rbv = np.interp(idxs, idxs[ok], rbv[ok], period=NB)
def at(arr, a):
    x_ = (a + np.pi) / (2 * np.pi) * NB - 0.5
    return np.interp(x_, np.arange(-1, NB + 1), np.concatenate([[arr[-1]], arr, [arr[0]]]))
print('neck ring: bottom z', zb.min().round(1), '-', zb.max().round(1), 'radius', rbv.min().round(1), '-', rbv.max().round(1))
cutV = np.zeros(len(Vfit), bool); blendW = []
headness = np.zeros(len(Vfit))
for i in range(len(Vfit)):
    for bn, w in vw[i]:
        if rbname(bn)[0][0] == 'Head': headness[i] += w

for i in range(len(Vfit)):
    d = Vfit[i, :2] - ctr; r = np.linalg.norm(d); z = Vfit[i, 2]
    if z > zb.max() + 3: cutV[i] = True; continue
    if r > 13: continue
    a = np.arctan2(d[1], d[0]); zr = at(zb, a); rr_ = at(rbv, a)
    if z < zr - 6: continue
    if headness[i] > 0.3 and z > zr - 1.5: cutV[i] = True; continue     # chin and jaw belong to his own head
    # below the join: narrow smoothly to just inside the head's neck; above it: fold the body's neck
    # into a narrow collar hidden inside the head mesh (no cut edge that could show when he turns)
    k = np.clip((z - (zr - 6)) / 5.5, 0, 1); k = k * k * (3 - 2 * k)
    inside = np.clip((z - (zr - 1.0)) / 3.0, 0, 1)
    want = rr_ * (0.97 - 0.1 * inside)
    if z > zr + 3.0: Vfit[i, 2] = zr + 3.0
    if r > 1e-3: Vfit[i, :2] = ctr + d / r * (r + (want - r) * k)
    blendW.append((i, k))
# near the join, the neck takes the head mesh's own bone weights so both move together when he turns
HSI = np.array(head['si']).reshape(-1, 4); HSW = np.array(head['sw']).reshape(-1, 4)
for i, k in blendW:
    j = np.argmin(np.linalg.norm(HP - Vfit[i], axis=1))
    acc = {}
    for q in range(4):
        acc[SI[i, q]] = acc.get(SI[i, q], 0) + (1 - k) * SW[i, q]
        acc[HSI[j, q]] = acc.get(HSI[j, q], 0) + k * HSW[j, q]
    top = sorted(acc.items(), key=lambda x: -x[1])[:4]; tot = sum(w for _, w in top)
    SI[i] = 0; SW[i] = 0
    for q, (bi, w) in enumerate(top): SI[i, q] = bi; SW[i, q] = w / tot
print('neck verts blended to head weights', len(blendW))
keepV = ~cutV
keepF = keepV[F].all(axis=1)
F2, FT2 = F[keepF], FT[keepF]
print('faces kept', keepF.sum(), 'of', len(F))

# ---------------------------------------------------------------- unique (vertex, uv) pairs, triangles
pairs = {}
outV, outUV, outSI, outSW, outSrc, tris = [], [], [], [], [], []
for f, ft in zip(F2, FT2):
    ids = []
    for v, t in zip(f, ft):
        key = (v, t)
        if key not in pairs:
            pairs[key] = len(outV); outV.append(Vfit[v]); outUV.append(VT[t]); outSI.append(SI[v]); outSW.append(SW[v]); outSrc.append(v)
        ids.append(pairs[key])
    tris.append([ids[0], ids[1], ids[2]])
    if len(ids) == 4: tris.append([ids[0], ids[2], ids[3]])
outV = np.array(outV); tris = np.array(tris)
# normals (smooth across uv seams: accumulate per source vertex)
src = np.array(outSrc)
fn = np.cross(outV[tris[:, 1]] - outV[tris[:, 0]], outV[tris[:, 2]] - outV[tris[:, 0]])
acc = np.zeros((nV, 3))
for k in range(3): np.add.at(acc, src[tris[:, k]], fn)
N = acc[src]; N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
np.savez(WORK + '/fitted.npz', P=outV, N=N, UV=np.array(outUV), SI=np.array(outSI), SW=np.array(outSW), I=tris, SRC=src, Vfit=Vfit)
print('out verts', len(outV), 'tris', len(tris), 'z range', outV[:, 2].min().round(1), outV[:, 2].max().round(1))
for k in ['L_UpperArm', 'L_Forearm', 'L_Hand', 'L_Thigh', 'L_Calf']:
    print(k, RB[k].round(1))
if __name__ == '__main__' and 'DEBUG' in __import__('os').environ:
    for n in ['foot.L', 'toe1-1.L', 'toe1-2.L', 'lowerleg02.L']:
        print(n, 'H', H[n].round(1), 'T', T[n].round(1), 'th', np.round(target.get(n + '.h', [np.nan]*3), 1), 'tt', np.round(target.get(n + '.t', [np.nan]*3), 1), 'parent', B[n]['parent'])
        M = A[n]; print('   lin', np.round(M[0], 2).tolist(), 'off', M[1].round(1))
