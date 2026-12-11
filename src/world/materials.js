// Shared PBR material library for the emergency department.
import * as THREE from 'three';
import * as T from '../core/textures.js';

let lib = null;

export function materials() {
  if (lib) return lib;
  const floor = T.vinylFloor();
  const wall = T.wallPaint('#e6e4dc');
  const wallGreen = T.wallPaint('#d9e3dc');
  const ceil = T.ceilingTiles();
  const curtain = T.curtainFabric();
  const sheet = T.cottonSheet();
  const blanket = T.cellularBlanket();
  const brushed = T.brushedMetal();
  const uph = T.upholstery('#26445f');

  floor.map.repeat.set(3, 3); floor.normalMap.repeat.set(3, 3); floor.roughnessMap.repeat.set(5, 5);

  lib = {
    floor: new THREE.MeshStandardMaterial({ name: 'vinyl', map: floor.map, normalMap: floor.normalMap, normalScale: new THREE.Vector2(0.35, 0.35), roughnessMap: floor.roughnessMap, roughness: 1, metalness: 0 }),
    wall: new THREE.MeshStandardMaterial({ name: 'wall', map: wall.map, normalMap: wall.normalMap, normalScale: new THREE.Vector2(0.25, 0.25), roughness: 0.85 }),
    wallGreen: new THREE.MeshStandardMaterial({ name: 'wallGreen', map: wallGreen.map, normalMap: wallGreen.normalMap, normalScale: new THREE.Vector2(0.25, 0.25), roughness: 0.85 }),
    ceiling: new THREE.MeshStandardMaterial({ name: 'ceiling', map: ceil.map, normalMap: ceil.normalMap, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.95 }),
    curtain: new THREE.MeshStandardMaterial({ name: 'curtain', map: curtain.map, normalMap: curtain.normalMap, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.92, side: THREE.DoubleSide }),
    curtainMesh: new THREE.MeshStandardMaterial({ name: 'curtainMesh', color: '#f2f2ee', alphaMap: T.curtainMeshAlpha(), alphaTest: 0.5, roughness: 0.9, side: THREE.DoubleSide }),
    sheet: new THREE.MeshStandardMaterial({ name: 'sheet', map: sheet.map, normalMap: sheet.normalMap, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.88, color: '#ffffff' }),
    blanket: new THREE.MeshStandardMaterial({ name: 'blanket', map: blanket.map, normalMap: blanket.normalMap, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.95 }),
    mattress: new THREE.MeshStandardMaterial({ name: 'mattress', map: uph.map, normalMap: uph.normalMap, normalScale: new THREE.Vector2(0.15, 0.15), roughness: 0.45 }),
    steel: new THREE.MeshStandardMaterial({ name: 'steel', color: '#c9ccd0', metalness: 1, roughness: 0.3, roughnessMap: brushed.roughnessMap, normalMap: brushed.normalMap, normalScale: new THREE.Vector2(0.2, 0.2) }),
    chrome: new THREE.MeshStandardMaterial({ name: 'chrome', color: '#e4e6ea', metalness: 1, roughness: 0.12 }),
    alu: new THREE.MeshStandardMaterial({ name: 'alu', color: '#b9bcc0', metalness: 0.9, roughness: 0.4 }),
    plasticWhite: new THREE.MeshStandardMaterial({ name: 'plasticWhite', color: '#eceae4', roughness: 0.45 }),
    plasticGrey: new THREE.MeshStandardMaterial({ name: 'plasticGrey', color: '#8b9096', roughness: 0.5 }),
    plasticDark: new THREE.MeshStandardMaterial({ name: 'plasticDark', color: '#2b2f35', roughness: 0.42 }),
    plasticBlack: new THREE.MeshStandardMaterial({ name: 'plasticBlack', color: '#121417', roughness: 0.35 }),
    rubber: new THREE.MeshStandardMaterial({ name: 'rubber', color: '#1d1f22', roughness: 0.85 }),
    sharpsYellow: new THREE.MeshStandardMaterial({ name: 'sharpsYellow', color: '#f2c21b', roughness: 0.45 }),
    sharpsLid: new THREE.MeshStandardMaterial({ name: 'sharpsLid', color: '#ef7c14', roughness: 0.45 }),
    red: new THREE.MeshStandardMaterial({ name: 'red', color: '#c4161c', roughness: 0.4 }),
    o2Green: new THREE.MeshStandardMaterial({ name: 'o2Green', color: '#3f9f5a', roughness: 0.4 }),
    tubeClear: new THREE.MeshPhysicalMaterial({ name: 'tubeClear', color: '#e8f4f2', roughness: 0.15, transmission: 0, transparent: true, opacity: 0.55, clearcoat: 1 }),
    tubeGreen: new THREE.MeshPhysicalMaterial({ name: 'tubeGreen', color: '#9fd8a8', roughness: 0.2, transparent: true, opacity: 0.8, clearcoat: 1 }),
    maskClear: new THREE.MeshPhysicalMaterial({ name: 'maskClear', color: '#dff3ea', roughness: 0.08, transparent: true, opacity: 0.35, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide, depthWrite: false }),
    glass: new THREE.MeshPhysicalMaterial({ name: 'glass', color: '#ffffff', roughness: 0.05, transparent: true, opacity: 0.18, clearcoat: 1, depthWrite: false }),
    wood: new THREE.MeshStandardMaterial({ name: 'wood', map: T.woodLaminate().map, roughness: 0.55 }),
    cable: new THREE.MeshStandardMaterial({ name: 'cable', color: '#d8d8d4', roughness: 0.55 }),
    cableGrey: new THREE.MeshStandardMaterial({ name: 'cableGrey', color: '#6a6f75', roughness: 0.5 }),
    ledPanel: new THREE.MeshStandardMaterial({ name: 'ledPanel', color: '#ffffff', emissive: '#fffaf0', emissiveIntensity: 2.2, roughness: 1, userData: { emitter: 'panel' } }),
    downlight: new THREE.MeshStandardMaterial({ name: 'downlight', color: '#ffffff', emissive: '#fff3e4', emissiveIntensity: 3, roughness: 1, userData: { emitter: 'spot' } }),
    screenOff: new THREE.MeshStandardMaterial({ name: 'screenOff', color: '#050607', roughness: 0.12, metalness: 0.2 }),
    vinylSeat: new THREE.MeshStandardMaterial({ name: 'vinylSeat', color: '#2f5f8a', roughness: 0.5 }),
    bagFluid: new THREE.MeshPhysicalMaterial({ name: 'bagFluid', color: '#f4fbff', roughness: 0.2, transparent: true, opacity: 0.55, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }),
  };
  return lib;
}
