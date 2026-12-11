// A drooping cable/tube between a moving anchor (Object3D on the patient) and a
// fixed point in the room (monitor, wall oxygen outlet, drip chamber).
import * as THREE from 'three';

export class Cable {
  constructor(scene, from, to, { radius = 0.003, mat, sag = 0.25, via = [] } = {}) {
    this.scene = scene; this.from = from; this.to = to; this.radius = radius; this.sag = sag;
    this.via = via.map((p) => new THREE.Vector3(...p));
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.mesh.castShadow = true; this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.update();
  }
  _pos(p) { return p.isObject3D ? p.getWorldPosition(new THREE.Vector3()) : p.clone(); }
  update() {
    const a = this._pos(this.from), b = this._pos(this.to);
    const pts = [a, a.clone().add(new THREE.Vector3(0, -0.06, 0.01))];
    for (const v of this.via) pts.push(v.clone());
    if (!this.via.length) { const m = a.clone().lerp(b, 0.5); m.y = Math.min(a.y, b.y) - this.sag; pts.push(m); }
    pts.push(b.clone().add(new THREE.Vector3(0, -0.08, 0.02)), b);
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const old = this.mesh.geometry;
    this.mesh.geometry = new THREE.TubeGeometry(curve, 64, this.radius, 6, false);
    old.dispose();
  }
  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); }
}
