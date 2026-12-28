// Fixed placements shared by the app and the offline lightmap baker, so the baked
// room matches what the learner sees (anything static must be in place before batching).
import * as THREE from 'three';

export const SPAWN = new THREE.Vector3(-0.95, 0, 0.5);
export const FACE = new THREE.Vector3(0, 1.4, -0.55);
export const spawnYaw = Math.atan2(-(FACE.x - SPAWN.x), -(FACE.z - SPAWN.z));
export const panelYaw = spawnYaw + 0.62;
export const panelPos = SPAWN.clone().add(new THREE.Vector3(-Math.sin(panelYaw), 0, -Math.cos(panelYaw)).multiplyScalar(0.78)).setY(1.32);

// The out-of-case panel (menu, debrief) floats beside the spawn point. There is no computer in the bay.
export function placeWow(env) {
  env.wow.group.rotation.set(0, panelYaw, 0);
  env.wow.group.position.copy(panelPos).sub(new THREE.Vector3(0, 1.36, -0.06).applyAxisAngle(THREE.Object3D.DEFAULT_UP, panelYaw)).setY(0);
  env.wow.group.updateMatrixWorld(true);
}
