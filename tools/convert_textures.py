"""Convert Rocketbox TGA textures to Quest-friendly JPGs.
color -> sRGB JPG; normal -> JPG (q92); specular -> roughness (grayscale JPG);
opacity RGBA -> color JPG + alpha JPG."""
import glob, os, sys
from PIL import Image
import numpy as np

import argparse
ap = argparse.ArgumentParser(description='Convert Rocketbox TGA textures to JPG for the simulator')
ap.add_argument('src', help='Folder containing the Rocketbox avatar folders (e.g. Microsoft-Rocketbox/Assets/Avatars/Adults)')
ap.add_argument('avatars', nargs='+', help='Avatar folder names, e.g. Male_Adult_05')
ap.add_argument('--out', default='../assets/patients')
args = ap.parse_args()
SRC = args.src
DST = args.out
AVATARS = args.avatars

for av in AVATARS:
    out = os.path.join(DST, av)
    os.makedirs(out, exist_ok=True)
    for f in sorted(glob.glob(os.path.join(SRC, av, 'Textures', '*.tga'))):
        base = os.path.basename(f)[:-4]          # e.g. f002_head_color
        im = Image.open(f)
        part = base.split('_')[1]                # body | head | opacity
        kind = base.split('_')[-1]               # color | normal | specular
        if kind == 'specular':
            s = np.asarray(im.convert('L'), dtype=np.float32) / 255.0
            rough = np.clip(0.88 - s * 3.0, 0.38, 0.92)
            Image.fromarray((rough * 255).astype(np.uint8), 'L').resize((1024, 1024), Image.LANCZOS) \
                .save(os.path.join(out, base.replace('specular', 'rough') + '.jpg'), quality=88)
        elif kind == 'normal':
            im.convert('RGB').resize((1024, 1024), Image.LANCZOS).save(os.path.join(out, base + '.jpg'), quality=92)
        elif part == 'opacity':
            rgba = im.convert('RGBA').resize((1024, 1024), Image.LANCZOS)
            rgba.convert('RGB').save(os.path.join(out, base + '.jpg'), quality=90)
            rgba.split()[3].save(os.path.join(out, base.replace('color', 'alpha') + '.jpg'), quality=92)
        else:
            size = 2048 if part == 'head' else 1024
            im.convert('RGB').resize((size, size), Image.LANCZOS).save(os.path.join(out, base + '.jpg'), quality=88)
    print(av, sorted(os.listdir(out)))
