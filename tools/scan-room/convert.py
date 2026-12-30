"""Turn a Polycam Room-mode scan (Apple RoomPlan, exported as GLB) into a room the simulator
can load (assets/rooms/<id>/room.json).

The scan gives the room's real walls (with their door and window openings), floor, ceiling and
the furniture as labelled boxes. This script:
  * turns the room so the chosen wall is the bed-head wall (where the trolley, the wall gases
    and the monitor arm go) and the other chosen wall is the nurse's side wall,
  * keeps the walls, floor, ceiling, door and window exactly as scanned,
  * keeps the storage units and the sink that sit clear of the treatment bay (trimming the ones
    that reach into it) and turns them into clinical cupboards and a hand-wash sink,
  * drops what doesn't belong in a treatment room (appliances, dining furniture),
  * works out where staff come in (through the door) and free spots for the chair and the
    crash trolley.

usage: python3 convert.py scan.glb ROOM_ID --head Wall_3 --side Wall_6
"""
import argparse, json, os, struct
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument('glb'); ap.add_argument('room_id')
ap.add_argument('--head', required=True, help='scanned wall that becomes the bed-head wall')
ap.add_argument('--side', required=True, help="scanned wall that becomes the nurse's side wall (patient's right)")
ap.add_argument('--keep-openings', action='store_true', help='keep doorless openings in the walls (default: close them)')
ap.add_argument('--out', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'rooms'))
a = ap.parse_args()

# ---------------------------------------------------------------- read the GLB
b = open(a.glb, 'rb').read()
clen = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + clen]); BIN = b[20 + clen + 8:]
def acc(i):
    A = J['accessors'][i]; bv = J['bufferViews'][A['bufferView']]
    n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[A['type']]
    dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[A['componentType']]
    st = bv.get('byteOffset', 0) + A.get('byteOffset', 0)
    arr = np.frombuffer(BIN, dt, A['count'] * n, st)
    return arr.reshape(A['count'], n) if n > 1 else arr
nodes = {}
for n in J['nodes']:
    if 'mesh' not in n: continue
    p = J['meshes'][n['mesh']]['primitives'][0]
    nodes[n['name']] = (acc(p['attributes']['POSITION']).astype(float), acc(p['indices']).astype(int))

# ---------------------------------------------------------------- orientation
def wall_line(name):
    P = nodes[name][0]; mn, mx = P.min(0), P.max(0)
    axis = 0 if (mx[0] - mn[0]) > (mx[2] - mn[2]) else 2      # 0: runs along x, 2: runs along z
    return axis, mn, mx
cx, cz = np.mean([v[0][:, 0].mean() for k, v in nodes.items() if k.startswith('Wall')]), np.mean([v[0][:, 2].mean() for k, v in nodes.items() if k.startswith('Wall')])
def inner(name):
    """the wall's inner face: (axis of the wall's normal, coordinate, sign pointing into the room)"""
    axis, mn, mx = wall_line(name)
    nax = 2 if axis == 0 else 0
    c = cz if nax == 2 else cx
    face = mx[nax] if (mn[nax] + mx[nax]) / 2 < c else mn[nax]
    return nax, face, (1 if (mn[nax] + mx[nax]) / 2 < c else -1)
hn, hface, hsign = inner(a.head); sn, sface, ssign = inner(a.side)
assert hn != sn, 'head and side walls must be perpendicular'
HEAD_Z, SIDE_X = -1.60, -1.70        # where the simulator's bay expects those walls
# sim z = HEAD_Z + (distance from the head wall), sim x = SIDE_X + (distance from the side wall)
def to_sim(P):
    P = np.atleast_2d(P)
    dz = (P[:, hn] - hface) * hsign
    dx = (P[:, sn] - sface) * ssign
    out = np.stack([SIDE_X + dx, P[:, 1], HEAD_Z + dz], 1)
    return out
# keep it a rotation (not a mirror image): if the mapping flips, swap the side wall to the other one
probe = to_sim(np.array([[0, 0, 0], [1, 0, 0], [0, 0, 1]], float))
ex, ez = probe[1] - probe[0], probe[2] - probe[0]
det = ex[0] * ez[2] - ex[2] * ez[0]
mirrored = det < 0     # both frames are right-handed with y up: a pure turn keeps the (x, z) determinant positive
if mirrored:
    raise SystemExit(f'With head={a.head} and side={a.side} the room would be mirrored: choose the opposite wall as --side.')

# ---------------------------------------------------------------- shell
def tri_mesh(name, yshift=0.0):
    P, I = nodes[name]; Q = to_sim(P); Q[:, 1] += yshift
    return {'pos': np.round(Q, 4).ravel().tolist(), 'idx': I.ravel().tolist()}
# (walls are built below, once the door and window openings are known)
floor = [tri_mesh(k) for k in nodes if k.startswith('Floor')]
ceilings = [tri_mesh(k) for k in nodes if k.startswith('Ceiling')]
FP = np.concatenate([to_sim(nodes[k][0]) for k in nodes if k.startswith('Floor')])
bounds = {'x0': float(FP[:, 0].min()), 'x1': float(FP[:, 0].max()), 'z0': float(FP[:, 2].min()), 'z1': float(FP[:, 2].max())}
height = float(np.median([to_sim(nodes[k][0])[:, 1].max() for k in nodes if k.startswith('Ceiling')]))

def opening(name):
    Q = to_sim(nodes[name][0]); mn, mx = Q.min(0), Q.max(0)
    along = 0 if mx[0] - mn[0] > mx[2] - mn[2] else 2
    if along == 0: a_, b_ = [mn[0], mn[2]], [mx[0], mn[2]]; nrm = [0, 1 if mn[2] < (bounds['z0'] + bounds['z1']) / 2 else -1]
    else: a_, b_ = [mn[0], mn[2]], [mn[0], mx[2]]; nrm = [1 if mn[0] < (bounds['x0'] + bounds['x1']) / 2 else -1, 0]
    return {'a': [round(float(v), 4) for v in a_], 'b': [round(float(v), 4) for v in b_], 'y0': round(float(mn[1]), 4), 'y1': round(float(mx[1]), 4), 'normal': nrm}
doors = [opening(k) for k in nodes if k.startswith('Door')]
windows = [opening(k) for k in nodes if k.startswith('Window')]

# walls as scanned; a wall with an opening that is neither the door nor the window (a doorless
# passage RoomPlan cuts but does not list) is closed, because the bay's equipment hangs on the walls
walls, filled = [], []
def on_wall(Q, op):
    mn, mx = Q.min(0) - 0.15, Q.max(0) + 0.15
    m = np.array([(op['a'][0] + op['b'][0]) / 2, (op['y0'] + op['y1']) / 2, (op['a'][1] + op['b'][1]) / 2])
    return bool(np.all(m >= mn) and np.all(m <= mx))
for k in sorted(nodes):
    if not (k.startswith('Wall_') or k.startswith('Joint_')): continue
    P, I = nodes[k]; Q = to_sim(P)
    has_hole = len(P) > 40          # a plain wall is a box (up to 32 vertices with seams); openings add more
    if has_hole and not any(on_wall(Q, op) for op in doors + windows) and not a.keep_openings:
        mn, mx = Q.min(0), Q.max(0)
        C = np.array([[mn[0], mn[1], mn[2]], [mx[0], mn[1], mn[2]], [mx[0], mx[1], mn[2]], [mn[0], mx[1], mn[2]],
                      [mn[0], mn[1], mx[2]], [mx[0], mn[1], mx[2]], [mx[0], mx[1], mx[2]], [mn[0], mx[1], mx[2]]])
        F = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5]
        walls.append({'pos': np.round(C, 4).ravel().tolist(), 'idx': F}); filled.append(k); continue
    walls.append({'pos': np.round(Q, 4).ravel().tolist(), 'idx': I.ravel().tolist()})

# ---------------------------------------------------------------- furniture: keep what fits, make it clinical
# RoomPlan objects float about 10 cm above the floor in this export: put them down
objs = []
for k, (P, I) in nodes.items():
    if k.startswith(('Wall', 'Joint', 'Floor', 'Ceiling', 'Door', 'Window')): continue
    Q = to_sim(P); mn, mx = Q.min(0), Q.max(0)
    drop = max(0.0, mn[1]) if mn[1] < 0.2 else 0.098
    mn[1] -= drop; mx[1] -= drop
    objs.append({'name': k, 'min': mn, 'max': mx})
# the treatment bay: trolley, IV stand, monitor, carts, colleague, and the nurse's side wall kit
BAY = {'x0': SIDE_X, 'x1': 1.75, 'z0': HEAD_Z, 'z1': 1.25}
def trim(o):
    mn, mx = o['min'].copy(), o['max'].copy()
    ox = min(mx[0], BAY['x1']) - max(mn[0], BAY['x0']); oz = min(mx[2], BAY['z1']) - max(mn[2], BAY['z0'])
    if ox <= 0 or oz <= 0: return mn, mx
    # keep the larger part outside the bay
    opts = []
    if mx[0] > BAY['x1']: opts.append(('x+', mx[0] - BAY['x1']))
    if mn[0] < BAY['x0']: opts.append(('x-', BAY['x0'] - mn[0]))
    if mx[2] > BAY['z1']: opts.append(('z+', mx[2] - BAY['z1']))
    if mn[2] < BAY['z0']: opts.append(('z-', BAY['z0'] - mn[2]))
    if not opts: return None
    side, size = max(opts, key=lambda s: s[1])
    if size < 0.3: return None
    if side == 'x+': mn[0] = BAY['x1']
    if side == 'x-': mx[0] = BAY['x0']
    if side == 'z+': mn[2] = BAY['z1']
    if side == 'z-': mx[2] = BAY['z0']
    return mn, mx
def facing(mn, mx):
    d = {'x-': mn[0] - bounds['x0'], 'x+': bounds['x1'] - mx[0], 'z-': mn[2] - bounds['z0'], 'z+': bounds['z1'] - mx[2]}
    w = min(d, key=d.get)
    return {'x-': [1, 0], 'x+': [-1, 0], 'z-': [0, 1], 'z+': [0, -1]}[w]
cabinets, sinks, dropped = [], [], []
for o in objs:
    nm = o['name']
    if not (nm.startswith('storage') or nm.startswith('sink')):
        dropped.append(nm); continue
    r = trim(o)
    if r is None: dropped.append(nm + ' (in the bay)'); continue
    mn, mx = r
    item = {'src': nm, 'min': np.round(mn, 3).tolist(), 'max': np.round(mx, 3).tolist(), 'face': facing(mn, mx)}
    if nm.startswith('sink'): sinks.append(item); continue
    item['kind'] = 'wall' if mn[1] > 1.2 else 'base' if mx[1] < 1.3 else 'tall'
    cabinets.append(item)

# ---------------------------------------------------------------- staff route and free spots
D = doors[0] if doors else None
entry = None
if D:
    mid = np.array([(D['a'][0] + D['b'][0]) / 2, (D['a'][1] + D['b'][1]) / 2]); nrm = np.array(D['normal'], float)
    out = mid - nrm * 0.9; inn = mid + nrm * 0.6
    entry = [{'x': round(float(out[0]), 3), 'z': round(float(out[1]), 3)}, {'x': round(float(mid[0]), 3), 'z': round(float(mid[1]), 3)},
             {'x': round(float(inn[0]), 3), 'z': round(float(inn[1]), 3)}, {'x': 1.2, 'z': 0.75}, {'x': 0.74, 'z': 0.22}]
def free(x, z, r=0.35):
    if not (bounds['x0'] + r <= x <= bounds['x1'] - r and bounds['z0'] + r <= z <= bounds['z1'] - r): return False
    if BAY['x0'] - r < x < BAY['x1'] + r and BAY['z0'] - r < z < BAY['z1'] + r: return False
    for c in cabinets + sinks:
        if c['min'][0] - r < x < c['max'][0] + r and c['min'][2] - r < z < c['max'][2] + r: return False
    for d in doors:
        dm = np.array([(d['a'][0] + d['b'][0]) / 2, (d['a'][1] + d['b'][1]) / 2])
        if np.hypot(x - dm[0], z - dm[1]) < 1.0: return False
    return True
cands = [(x, z) for x in np.arange(bounds['x0'], bounds['x1'], 0.05) for z in np.arange(bounds['z0'], bounds['z1'], 0.05)]
def against_wall(r):
    best = None
    for x, z in cands:
        if not free(x, z, r): continue
        dw = min(x - bounds['x0'], bounds['x1'] - x, z - bounds['z0'], bounds['z1'] - z)
        score = dw + 0.15 * np.hypot(x - 0.0, z - (-0.3))       # close to a wall, near the patient
        if best is None or score < best[0]: best = (score, x, z)
    return best
spots = {}
for name, r in (('crash', 0.42), ('chair', 0.3)):
    f = against_wall(r)
    if f:
        _, x, z = f
        d = {'x-': x - bounds['x0'], 'x+': bounds['x1'] - x, 'z-': z - bounds['z0'], 'z+': bounds['z1'] - z}; w = min(d, key=d.get)
        spots[name] = {'x': round(float(x), 3), 'z': round(float(z), 3), 'face': {'x-': [1, 0], 'x+': [-1, 0], 'z-': [0, 1], 'z+': [0, -1]}[w]}
        cabinets.append({'src': '_reserved_' + name, 'min': [x - r, 0, z - r], 'max': [x + r, 1, z + r], 'face': [0, 0], 'kind': 'reserved'})
cabinets = [c for c in cabinets if c['kind'] != 'reserved']

room = {'id': a.room_id, 'source': 'Polycam Room mode (Apple RoomPlan) GLB', 'height': round(height, 3), 'bounds': {k: round(v, 3) for k, v in bounds.items()},
        'walls': walls, 'floor': floor, 'ceilings': ceilings, 'doors': doors, 'windows': windows,
        'cabinets': cabinets, 'sinks': sinks, 'entry': entry, 'spots': spots, 'dropped': dropped, 'closedOpenings': filled}
os.makedirs(os.path.join(a.out, a.room_id), exist_ok=True)
json.dump(room, open(os.path.join(a.out, a.room_id, 'room.json'), 'w'))
print(f"room {a.room_id}: {bounds['x1'] - bounds['x0']:.2f} x {bounds['z1'] - bounds['z0']:.2f} m, ceiling {height:.2f} m")
print(' doors', doors); print(' windows', windows)
print(' cabinets', [(c['src'], c['kind'], c['face']) for c in cabinets]); print(' sinks', [s['src'] for s in sinks])
print(' dropped', dropped); print(' closed openings', filled); print(' spots', spots); print(' entry', entry)
