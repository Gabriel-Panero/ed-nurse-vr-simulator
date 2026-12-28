"""Export the patient avatar's skeleton and meshes (bind pose, mesh-local units) to JSON."""
import sys, json, time
from playwright.sync_api import sync_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
    pg = b.new_page(viewport={'width': 900, 'height': 600})
    pg.goto('http://127.0.0.1:8080/index.html?shot=1&lang=it', wait_until='load')
    pg.wait_for_function('window.__ready === true', timeout=180000)
    pg.click('#desktop')
    pg.wait_for_function('window.__app.state === "briefing" && !window.__app.loading', timeout=180000)
    d = pg.evaluate("""() => {
      const P = window.__three.patient, THREE = window.__three.THREE;
      const out = { meshes: {} };
      for (const m of P.meshes) {
        const g = m.geometry, A = g.attributes;
        out.meshes[m.userData.role] = { name: m.name, pos: Array.from(A.position.array), uv: A.uv ? Array.from(A.uv.array) : null,
          idx: g.index ? Array.from(g.index.array) : null, si: A.skinIndex ? Array.from(A.skinIndex.array) : null, sw: A.skinWeight ? Array.from(A.skinWeight.array) : null,
          bindMatrix: m.bindMatrix.toArray(), matrixWorld: m.matrixWorld.toArray(), material: m.material.name || '' };
        if (m.userData.role === 'body') {
          out.bones = m.skeleton.bones.map(b => b.name);
          out.parents = m.skeleton.bones.map(b => m.skeleton.bones.indexOf(b.parent));
          out.boneInverses = m.skeleton.boneInverses.map(x => x.toArray());
        }
      }
      return out;
    }""")
    import os; W = os.environ.get('BARE_WORK', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work')); os.makedirs(W, exist_ok=True); json.dump(d, open(os.path.join(W, 'rb.json'), 'w'))
    print(d['bones'])
    print({k: (v['name'], len(v['pos']) // 3, len(v['idx'] or []) // 3) for k, v in d['meshes'].items()})
    b.close()
