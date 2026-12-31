import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { pathX, terrainHeight, groundHeight } from './terrain.js';

/* ================================================================== */
/*  SHOWCASE MODELS (local CC-BY GLB props from Sketchfab)             */
/*  - torii_gate.glb       : vermilion hill-path gate                  */
/*  - stone_lantern.glb    : hand-sculpted Hakone garden lantern       */
/*  - samurai_armor.glb    : display armour outside the gatehouse      */
/*  Every model is normalised to a target height, grounded at its      */
/*  pivot and re-lit with PBR defaults. Failures never block boot.     */
/* ================================================================== */

const loader = new GLTFLoader();

function loadGLB(url) {
  return new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
}

function tuneMaterials(root, { envIntensity = 0.75, roughness = null, metalness = null } = {}) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) {
      if (!m) continue;
      if (m.map) m.map.anisotropy = 8;
      if ('envMapIntensity' in m) m.envMapIntensity = envIntensity;
      if (roughness !== null && m.isMeshStandardMaterial) m.roughness = Math.max(m.roughness, roughness);
      if (metalness !== null && m.isMeshStandardMaterial) m.metalness = Math.min(m.metalness, metalness);
      if (m.isMeshStandardMaterial) m.needsUpdate = true;
    }
  });
}

/** Wrap a loaded GLB so its bounding box is centred in XZ and rests at y=0. */
function normalizeGLB(gltf, targetHeight) {
  const holder = new THREE.Group();
  const pivot = new THREE.Group();
  holder.add(pivot);
  pivot.add(gltf.scene);
  gltf.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gltf.scene);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const s = targetHeight / Math.max(size.y, 1e-5);
  pivot.scale.setScalar(s);
  pivot.position.set(-center.x * s, -box.min.y * s, -center.z * s);
  return { holder, scale: s, size: size.clone().multiplyScalar(s) };
}

export async function loadShowcaseModels(scene, world, onProgress) {
  const base = new URL('../assets/models/', import.meta.url).href;
  const files = {
    torii: 'torii_gate.glb',
    lantern: 'stone_lantern.glb',
    armor: 'samurai_armor.glb',
  };
  let done = 0;
  const total = Object.keys(files).length;
  const loadOne = async (key) => {
    try {
      const gltf = await loadGLB(base + files[key]);
      done++;
      if (onProgress) onProgress(done / total, key);
      return gltf;
    } catch (err) {
      console.warn(`[models] ${key} failed to load:`, err?.message || err);
      done++;
      if (onProgress) onProgress(done / total, key);
      return null;
    }
  };
  const [toriiGltf, lanternGltf, armorGltf] = await Promise.all([
    loadOne('torii'), loadOne('lantern'), loadOne('armor'),
  ]);
  const loaded = { torii: false, lantern: false, armor: false };
  const root = new THREE.Group();
  root.name = 'showcase_models';
  scene.add(root);

  /* ---- hill-path torii at z = 64 -------------------------------- */
  if (toriiGltf) {
    try {
      const { holder } = normalizeGLB(toriiGltf, 5.6);
      tuneMaterials(holder, { envIntensity: 0.65 });
      const z = 64.0, x = pathX(z);
      const yawDx = pathX(z - 0.8) - pathX(z + 0.8);
      const pathYaw = Math.atan2(yawDx, 1.6);
      holder.position.set(x, terrainHeight(x, z) - 0.06, z);
      // model width spans local Z → spin 90° so it spans the path
      holder.rotation.y = Math.PI / 2 + pathYaw;
      root.add(holder);
      const span = 2.55;
      for (const s of [-1, 1]) {
        world.colliders.push({
          type: 'circle',
          x: x + Math.cos(pathYaw) * span * s,
          z: z - Math.sin(pathYaw) * span * s,
          r: 0.34,
        });
      }
      loaded.torii = true;
    } catch (err) { console.warn('[models] torii placement failed', err); }
  }

  /* ---- stone lanterns on the main street ------------------------- */
  if (lanternGltf) {
    try {
      const spots = [[-6.15, -21.8, 0.4], [6.15, -24.4, -0.5]];
      for (const [x, z, ry] of spots) {
        const copy = spots[0][0] === x ? lanternGltf : cloneGLTF(lanternGltf);
        const { holder } = normalizeGLB(copy, 2.75);
        tuneMaterials(holder, { envIntensity: 0.6 });
        holder.position.set(x, groundHeight(x, z), z);
        holder.rotation.y = ry;
        root.add(holder);
        world.colliders.push({ type: 'circle', x, z, r: 0.42 });
      }
      loaded.lantern = true;
    } catch (err) { console.warn('[models] lantern placement failed', err); }
  }

  /* ---- samurai armour display just inside the Black Gate --------- */
  if (armorGltf) {
    try {
      const { holder } = normalizeGLB(armorGltf, 2.05);
      tuneMaterials(holder, { envIntensity: 1.0 });
      const x = -8.55, z = 11.4;
      const plinthMat = new THREE.MeshStandardMaterial({ color: 0x2f231b, roughness: 0.82, metalness: 0.05 });
      plinthMat.name = 'armor_plinth';
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.34, 1.35), plinthMat);
      plinth.position.set(x, 0.17, z);
      plinth.castShadow = true; plinth.receiveShadow = true;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.06, 1.47), new THREE.MeshStandardMaterial({ color: 0xa37b36, roughness: 0.4, metalness: 0.85 }));
      trim.position.set(x, 0.33, z);
      trim.castShadow = true;
      root.add(plinth, trim);
      holder.position.set(x, 0.36, z);
      holder.rotation.y = 0.55;
      root.add(holder);
      // a warm display lamp + its tiny glow pool
      const lamp = new THREE.PointLight(0xffb066, 12, 5.5, 2);
      lamp.position.set(x + 0.8, 2.6, z + 0.8);
      root.add(lamp);
      world.colliders.push({ type: 'circle', x, z, r: 0.95 });
      loaded.armor = true;
    } catch (err) { console.warn('[models] armor placement failed', err); }
  }

  world.models = { root, loaded };
  return loaded;
}

/** Minimal deep-ish clone for a second instance (geometries shared). */
function cloneGLTF(gltf) {
  const cloned = { scene: gltf.scene.clone(true) };
  return cloned;
}
