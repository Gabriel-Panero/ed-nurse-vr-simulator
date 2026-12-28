"""Step 4: pack the fitted body for the app: bare.bin + bare.json next to the avatar."""
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
WORK = _os.environ.get('BARE_WORK', _os.path.join(HERE, 'work')); _os.makedirs(WORK, exist_ok=True)
ROOT = _os.path.abspath(_os.path.join(HERE, '..', '..'))
MH = _os.environ.get('MH_DATA', _os.path.join(HERE, 'makehuman', 'makehuman', 'data'))
import json, numpy as np, shutil, os
d = np.load(WORK + '/fitted.npz'); r = np.load(WORK + '/regions.npz')
out = ROOT + '/assets/patients/Male_Adult_03/bare'
os.makedirs(out, exist_ok=True)
parts = [('position', d['P'].astype(np.float32)), ('normal', d['N'].astype(np.float32)), ('uv', d['UV'].astype(np.float32)),
         ('skinIndex', d['SI'].astype(np.uint16)), ('skinWeight', d['SW'].astype(np.float32)),
         ('skinRegion', r['skin'].astype(np.float32)), ('sweatRegion', r['sweat'].astype(np.float32)), ('index', d['I'].astype(np.uint16).reshape(-1))]
meta = {'vertices': int(len(d['P'])), 'attributes': {}, 'license': 'Body: MakeHuman base mesh and targets (CC0). Fitted, weighted and textured for this project.'}
blob = b''
for name, arr in parts:
    while len(blob) % 4: blob += b'\0'
    meta['attributes'][name] = {'offset': len(blob), 'count': int(arr.size), 'type': str(arr.dtype), 'itemSize': int(arr.shape[1]) if arr.ndim == 2 else 1}
    blob += arr.tobytes()
open(f'{out}/bare.bin', 'wb').write(blob)
json.dump(meta, open(f'{out}/bare.json', 'w'), indent=1)
for f in ['bare_color.jpg', 'bare_normal.jpg', 'bare_rough.jpg']: shutil.copy(f'{WORK}/{f}', f'{out}/{f}')
print('packed', len(blob) // 1024, 'KB')
