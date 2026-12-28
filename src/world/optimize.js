// Static-geometry batching for standalone headsets (Quest 2): every static mesh that
// shares a material (and shadow flags) is merged into a single draw call.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function optimizeStatic(root, dynamic = []) {
  root.updateMatrixWorld(true);
  const skip = new Set();
  for (const o of dynamic) o && o.traverse((c) => skip.add(c));
  const groups = new Map();
  let before = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    before++;
    if (skip.has(o) || o.isSkinnedMesh || Array.isArray(o.material) || !o.visible) return;
    const key = `${o.material.uuid}|${o.castShadow}|${o.receiveShadow}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  });
  let merged = 0;
  for (const meshes of groups.values()) {
    if (meshes.length < 2) continue;
    const allIndexed = meshes.every((m) => m.geometry.index);
    const geos = meshes.map((m) => {
      let g = m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      if (!allIndexed && g.index) g = g.toNonIndexed();
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.morphAttributes = {}; g.clearGroups();
      return g;
    });
    const parts = geos.map((g) => (g.index ? g.index.count : g.attributes.position.count) / 3);
    const geo = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, meshes[0].material);
    mesh.castShadow = meshes[0].castShadow; mesh.receiveShadow = meshes[0].receiveShadow;
    mesh.name = `static:${meshes[0].material.name || 'mat'}`;
    mesh.userData.parts = parts;   // triangles per source object (used by the lightmap baker)
    mesh.userData.partTags = meshes.map((m) => m.userData.tag || null);   // e.g. 'backrest', hidden at runtime
    root.add(mesh);
    for (const m of meshes) m.parent.remove(m);
    merged += meshes.length - 1;
  }
  let after = 0; root.traverse((o) => { if (o.isMesh) after++; });
  return { meshesBefore: before, meshesAfter: after, merged };
}

// Hide the source objects carrying a tag after batching and baking (both must see the
// original geometry): unmerged meshes are hidden, merged triangles are collapsed. Used to
// swap the baked backrest for a movable one. Triangle order survives the lightmap remap.
export function hideTaggedParts(root, tag) {
  let n = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.userData.tag === tag) { o.visible = false; n++; return; }
    const tags = o.userData.partTags, parts = o.userData.parts;
    if (!tags || !parts || !tags.includes(tag)) return;
    const g = o.geometry;
    if (!g.index) { g.setIndex([...Array(g.attributes.position.count).keys()]); }
    const idx = g.index.array; let tri = 0;
    parts.forEach((count, k) => {
      if (tags[k] === tag) { for (let j = tri * 3; j < (tri + count) * 3; j++) idx[j] = idx[tri * 3]; n++; }
      tri += count;
    });
    g.index.needsUpdate = true;
  });
  return n;
}
