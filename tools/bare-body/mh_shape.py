"""Step 1: shape the MakeHuman base body (CC0) into a 58-year-old, slightly heavy man and
compute its skeleton joints. Writes mh_shaped.npz."""
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
WORK = _os.environ.get('BARE_WORK', _os.path.join(HERE, 'work')); _os.makedirs(WORK, exist_ok=True)
ROOT = _os.path.abspath(_os.path.join(HERE, '..', '..'))
MH = _os.environ.get('MH_DATA', _os.path.join(HERE, 'makehuman', 'makehuman', 'data'))
import numpy as np, json, os



def load_obj(path):
    V, VT, faces, group = [], [], [], None
    for line in open(path):
        if line.startswith('v '):
            V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('vt '):
            VT.append([float(x) for x in line.split()[1:3]])
        elif line.startswith('g '):
            group = line.split()[1].strip()
        elif line.startswith('f '):
            items = [p.split('/') for p in line.split()[1:]]
            faces.append((group, [int(i[0]) - 1 for i in items], [int(i[1]) - 1 for i in items]))
    return np.array(V, np.float64), np.array(VT, np.float64), faces


def load_target(name):
    idx, d = [], []
    for line in open(os.path.join(MH, 'targets', name)):
        if line.startswith('#') or not line.strip():
            continue
        p = line.split()
        idx.append(int(p[0])); d.append([float(p[1]), float(p[2]), float(p[3])])
    return np.array(idx, dtype=int), np.array(d, dtype=float).reshape(-1, 3)


V, VT, faces = load_obj(os.path.join(MH, '3dobjs/base.obj'))
print('verts', len(V), 'uvs', len(VT), 'faces', len(faces))

# --- macro shape: male, 58 years, average muscle, a little overweight
age_y = 58
age_v = 0.5 + 0.5 * (age_y - 25) / (90 - 25)            # MakeHuman age scale: 0.5 = 25 y, 1.0 = 90 y
w_age = {'young': (1 - age_v) / 0.5, 'old': (age_v - 0.5) / 0.5}
w_muscle = {'averagemuscle': 0.85, 'minmuscle': 0.15}
w_weight = {'averageweight': 0.55, 'maxweight': 0.45}
shaped = V.copy()
for a, wa in w_age.items():
    for m, wm in w_muscle.items():
        for wt, ww in w_weight.items():
            w = wa * wm * ww
            if w <= 1e-4:
                continue
            i, d = load_target(f'macrodetails/universal-male-{a}-{m}-{wt}.target')
            shaped[i] += w * d
    i, d = load_target(f'macrodetails/caucasian-male-{a}.target')
    shaped[i] += wa * d

# --- skeleton joints (each joint = mean of a few helper vertices)
sk = json.load(open(os.path.join(MH, 'rigs/default.mhskel')))
joints = {k: shaped[v].mean(axis=0) for k, v in sk['joints'].items()}
bones = {}
for name, b in sk['bones'].items():
    bones[name] = {'head': joints[b['head']].tolist(), 'tail': joints[b['tail']].tolist(), 'parent': b['parent']}
W = json.load(open(os.path.join(MH, 'rigs/default_weights.mhw')))['weights']

body = [f for f in faces if f[0] == 'body']
print('body faces', len(body), 'height', shaped[:, 1].max() - shaped[:, 1].min())
np.savez(WORK + '/mh_shaped.npz', V=shaped, VT=VT,
         F=np.array([f[1] for f in body]), FT=np.array([f[2] for f in body]))
json.dump({'bones': bones, 'weights': W}, open(WORK + '/mh_rig.json', 'w'))
used = np.unique(np.array([f[1] for f in body]))
print('body verts used', len(used), 'y range', shaped[used, 1].min(), shaped[used, 1].max())
for k in ['root', 'spine05', 'spine01', 'neck01', 'head', 'clavicle.L', 'upperarm01.L', 'lowerarm01.L', 'wrist.L', 'upperleg01.L', 'lowerleg01.L', 'foot.L']:
    print(k, np.round(bones[k]['head'], 3), '->', np.round(bones[k]['tail'], 3), bones[k]['parent'])
