import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { CHARACTER_VARIANTS, BI, createBoneRig, HEAD_BONE_WORLD } from './defs.js'
import { buildBodyGeometries, createPistol } from './bodyGeo.js'
import { ClothCoat } from './cloth.js'

const assetCache = new Map()
let pistolTemplate = null

function lighten(hex, amount) {
  const c = new THREE.Color(hex)
  c.offsetHSL(0, 0, amount)
  return c
}
function darkenHex(hex, mul) {
  return new THREE.Color(hex).multiplyScalar(mul)
}

function buildMaterials(def, tex) {
  const fabricMaps = { map: tex.fabric.map, normalMap: tex.fabric.normalMap, normalScale: new THREE.Vector2(0.5, 0.5) }
  const clothBase = def.leather
    ? { roughness: 0.4, metalness: 0.05, clearcoat: 0.55, clearcoatRoughness: 0.26, sheen: 0.15, sheenRoughness: 0.4, envMapIntensity: 0.95 }
    : { ...fabricMaps, roughness: 0.84, metalness: 0.0, sheen: 0.85, sheenRoughness: 0.55, envMapIntensity: 0.55 }
  const coat = new THREE.MeshPhysicalMaterial({
    ...clothBase, color: def.coat, side: THREE.DoubleSide,
    sheenColor: def.leather ? lighten(def.coat, 0.12) : lighten(def.coat, 0.18),
  })
  const trimBase = def.leather ? clothBase : { map: tex.fabric.map, normalMap: tex.fabric.normalMap, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.78, metalness: 0.0, sheen: 0.7, sheenRoughness: 0.5 }
  const coatTrim = new THREE.MeshPhysicalMaterial({ ...trimBase, color: def.coatTrim, side: THREE.DoubleSide, sheenColor: lighten(def.coatTrim, 0.2) })
  const pants = new THREE.MeshStandardMaterial({ map: tex.fabric.map, normalMap: tex.fabric.normalMap, normalScale: new THREE.Vector2(0.7, 0.7), color: def.pants, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.35 })
  const boots = new THREE.MeshPhysicalMaterial({ color: def.boots, roughness: 0.33, metalness: 0.12, clearcoat: 0.52, clearcoatRoughness: 0.22, envMapIntensity: 1.0 })
  const gloves = new THREE.MeshPhysicalMaterial({ color: def.gloves ?? 0x15161a, roughness: 0.36, metalness: 0.06, clearcoat: 0.35, clearcoatRoughness: 0.3, envMapIntensity: 0.9 })
  const skin = new THREE.MeshPhysicalMaterial({
    map: tex.skin.map, normalMap: tex.skin.normalMap, normalScale: new THREE.Vector2(0.32, 0.32), color: def.skin,
    roughness: 0.56, metalness: 0.0, sheen: 0.3, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffa88f), clearcoat: 0.07, clearcoatRoughness: 0.55, envMapIntensity: 0.55,
  })
  const shirt = new THREE.MeshStandardMaterial({ map: tex.fabric.map, normalMap: tex.fabric.normalMap, color: def.shirt, roughness: 0.78, envMapIntensity: 0.35 })
  const tie = new THREE.MeshPhysicalMaterial({ map: tex.fabric.map, normalMap: tex.fabric.normalMap, color: def.tie ?? 0x7a1b2c, roughness: 0.52, sheen: 0.7, sheenColor: lighten(def.tie ?? 0x7a1b2c, 0.22), envMapIntensity: 0.5, side: THREE.DoubleSide })
  const hairColor = new THREE.Color(def.hair)
  hairColor.offsetHSL(0, 0.02, 0.035)
  const hair = new THREE.MeshPhysicalMaterial({
    color: hairColor, roughness: 0.36, metalness: 0.05, sheen: 0.5, sheenRoughness: 0.32, sheenColor: lighten(def.hair, 0.16), clearcoat: 0.3, clearcoatRoughness: 0.3, envMapIntensity: 1.0,
  })
  const brow = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.62, metalness: 0.0, envMapIntensity: 0.4 })
  const metalGold = new THREE.MeshStandardMaterial({ color: 0xd6a650, roughness: 0.24, metalness: 1.0, envMapIntensity: 1.4 })
  const belt = new THREE.MeshPhysicalMaterial({ color: 0x131316, roughness: 0.38, metalness: 0.1, clearcoat: 0.35, envMapIntensity: 0.9 })
  const scarf = new THREE.MeshPhysicalMaterial({ map: tex.fabric.map, normalMap: tex.fabric.normalMap, color: def.scarf ?? 0x9e1f2b, roughness: 0.86, sheen: 0.8, sheenRoughness: 0.5, sheenColor: lighten(def.scarf ?? 0x9e1f2b, 0.2), envMapIntensity: 0.45, side: THREE.DoubleSide })
  const lipBase = new THREE.Color(def.skin).multiplyScalar(0.64).lerp(new THREE.Color(0x7e2f36), 0.42)
  const lip = new THREE.MeshStandardMaterial({ color: lipBase, roughness: 0.46, metalness: 0.0, envMapIntensity: 0.5 })
  const eyeWhite = new THREE.MeshPhysicalMaterial({ color: 0xdedad2, roughness: 0.14, clearcoat: 0.9, clearcoatRoughness: 0.08, envMapIntensity: 0.9 })
  const iris = new THREE.MeshStandardMaterial({ color: def.eye, roughness: 0.2, metalness: 0.15, emissive: new THREE.Color(def.eye).multiplyScalar(0.1), envMapIntensity: 0.9 })
  const pupil = new THREE.MeshBasicMaterial({ color: 0x030304 })
  const catchlight = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })
  const teeth = new THREE.MeshStandardMaterial({ color: 0xcfc8b8, roughness: 0.3, metalness: 0.0, envMapIntensity: 0.4 })
  const mouthInner = new THREE.MeshBasicMaterial({ color: 0x1b0809 })
  return { coat, coatTrim, pants, boots, gloves, skin, shirt, tie, hair, brow, metalGold, belt, scarf, lip, eyeWhite, iris, pupil, catchlight, teeth, mouthInner }
}

function getAssets(variantId, textures) {
  if (assetCache.has(variantId)) return assetCache.get(variantId)
  const def = CHARACTER_VARIANTS[variantId]
  if (!def) throw new Error('Unknown character variant ' + variantId)
  const mats = buildMaterials(def, textures)
  const built = buildBodyGeometries(def)
  // only keep materials for existing geometry keys
  for (const k of Object.keys(mats)) if (!built.geos[k]) delete mats[k]
  const assets = { def, mats, geos: built.geos, panels: built.panels, heightScale: def.heightScale || 1 }
  assetCache.set(variantId, assets)
  return assets
}

// Shared face part geometries (constructed once).
let faceParts = null
function getFaceParts() {
  if (faceParts) return faceParts
  const scaledSphere = (rx, ry, rz, ws = 18, hs = 12) => new THREE.SphereGeometry(1, ws, hs).scale(rx, ry, rz)
  faceParts = {
    sclera: scaledSphere(0.019, 0.0122, 0.014),
    iris: new THREE.CircleGeometry(0.0086, 20),
    pupil: new THREE.CircleGeometry(0.004, 16),
    catchlight: new THREE.CircleGeometry(0.0019, 10),
    lid: scaledSphere(0.0226, 0.0105, 0.0152),
    lowerLid: scaledSphere(0.0215, 0.0052, 0.0145),
    brow: new RoundedBoxGeometry(0.06, 0.0115, 0.018, 3, 0.005),
    upperLip: scaledSphere(0.026, 0.0048, 0.0105),
    lowerLip: scaledSphere(0.0245, 0.0062, 0.0108),
    interior: scaledSphere(0.0225, 0.003, 0.0046),
    teeth: new RoundedBoxGeometry(0.033, 0.0065, 0.005, 2, 0.002),
  }
  return faceParts
}

function buildFace(char, mats, headBone) {
  const fp = getFaceParts()
  const hx = HEAD_BONE_WORLD.x, hy = HEAD_BONE_WORLD.y, hz = HEAD_BONE_WORLD.z
  const eyes = [], brows = []
  for (const side of [-1, 1]) {
    const eye = new THREE.Group()
    eye.position.set(side * 0.038, 1.745 - hy, 0.0995 - hz)
    const sclera = new THREE.Mesh(fp.sclera, mats.eyeWhite); eye.add(sclera)
    const iris = new THREE.Mesh(fp.iris, mats.iris); iris.position.z = 0.0131; iris.rotation.y = side * -0.06; eye.add(iris)
    const pupil = new THREE.Mesh(fp.pupil, mats.pupil); pupil.position.z = 0.0136; pupil.rotation.y = side * -0.06; eye.add(pupil)
    const catchlight = new THREE.Mesh(fp.catchlight, mats.catchlight); catchlight.position.set(-0.0027, 0.0028, 0.014); eye.add(catchlight)
    const lid = new THREE.Mesh(fp.lid, mats.skin)
    lid.position.set(0, 0.0084, 0.0024)
    eye.add(lid)
    const lowerLid = new THREE.Mesh(fp.lowerLid, mats.skin)
    lowerLid.position.set(0, -0.0094, 0.0028)
    eye.add(lowerLid)
    for (const m of [sclera, iris, pupil, catchlight, lid, lowerLid]) m.castShadow = false
    headBone.add(eye)
    eyes.push({ group: eye, lid, lowerLid, side })

    const brow = new THREE.Mesh(fp.brow, mats.brow)
    brow.position.set(side * 0.041, 1.770 - hy, 0.103 - hz)
    brow.rotation.set(-0.12, side * -0.08, -side * 0.07)
    brow.castShadow = false
    headBone.add(brow)
    brows.push({ mesh: brow, side, baseX: side * 0.041, baseY: 1.770 - hy, baseZ: 0.103 - hz, baseRotZ: -side * 0.07 })
  }
  const mouth = new THREE.Group()
  mouth.position.set(0, 1.668 - hy, 0.099 - hz)
  const upper = new THREE.Mesh(fp.upperLip, mats.lip); upper.position.set(0, 0.0032, 0.0005); mouth.add(upper)
  const lower = new THREE.Mesh(fp.lowerLip, mats.lip); lower.position.set(0, -0.0058, 0.0002); mouth.add(lower)
  const interior = new THREE.Mesh(fp.interior, mats.mouthInner); interior.position.set(0, -0.0015, 0.0018); mouth.add(interior)
  const teeth = new THREE.Mesh(fp.teeth, mats.teeth); teeth.position.set(0, 0.0005, 0.0034); mouth.add(teeth)
  // mouth corners
  const corners = []
  for (const side of [-1, 1]) {
    const corner = new THREE.Mesh(fp.upperLip, mats.lip)
    corner.scale.set(0.36, 0.7, 0.7)
    corner.position.set(side * 0.022, 0.0012, 0.0006)
    corner.rotation.z = side * 0.25
    mouth.add(corner)
    corners.push({ mesh: corner, side, baseY: 0.0012, baseRot: side * 0.25 })
  }
  const chin = new THREE.Group()
  headBone.add(mouth)
  char.face = {
    eyes, brows, mouth: { group: mouth, upper, lower, interior, teeth, corners, upperY: 0.0032, lowerY: -0.0058, interiorY: -0.0015, teethY: 0.0005 },
    headBone,
  }
  char.expression = { blink: 0, angry: 0, raise: 0, open: 0, smile: 0, lookX: 0, lookY: 0, mood: 'neutral', blinkTimer: 0.6 + Math.random() * 2.5, blinkPhase: 0 }
}

function makeGun() {
  if (!pistolTemplate) pistolTemplate = createPistol()
  const g = pistolTemplate.clone(true)
  g.userData.muzzle = g.children.find((c) => c.isObject3D && c.position && c.position.y === -0.28) || g
  return g
}

export function createCharacter(variantId, { scene, textures, castShadow = true } = {}) {
  const assets = getAssets(variantId, textures)
  const def = assets.def
  const group = new THREE.Group()
  group.name = 'Character_' + variantId
  const { bones, map } = createBoneRig()
  for (const [name, bone] of Object.entries(map)) if (!bone.parent) group.add(bone)
  const skeleton = new THREE.Skeleton(bones)
  if (scene) scene.add(group)
  group.updateMatrixWorld(true)
  skeleton.calculateInverses()

  const meshes = []
  for (const [key, geo] of Object.entries(assets.geos)) {
    const mat = assets.mats[key]
    if (!mat) continue
    const mesh = new THREE.SkinnedMesh(geo, mat)
    mesh.name = `skin_${key}`
    mesh.castShadow = castShadow && key !== 'eyeWhite' && key !== 'iris' && key !== 'pupil'
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    group.add(mesh)
    mesh.bind(skeleton, new THREE.Matrix4())
    meshes.push(mesh)
  }

  // Arms the character: pistol parented to the right hand bone (barrel points along -Y at rest).
  const gun = makeGun()
  gun.position.set(0, -0.064, 0.028)
  gun.rotation.set(0.04, 0, 0)
  gun.visible = def.style !== 'jacket'
  map.handR.add(gun)

  group.scale.setScalar(assets.heightScale)
  group.updateMatrixWorld(true)

  const char = {
    variantId, def, group, bones, boneMap: map, skeleton, meshes, gun,
    anim: {
      phase: Math.random() * 6.28, time: Math.random() * 10, speed: 0, moveBlend: 0, aimBlend: 0, sprintBlend: 0,
      punchT: 0, hitT: 0, recoilT: 0, dead: false, deadT: 0, state: 'idle', tased: 0,
    },
    cloth: null,
  }
  buildFace(char, assets.mats, map.head)
  char.cloth = new ClothCoat(char, assets.panels, assets.mats, scene)
  char.setGunVisible = (v) => { gun.visible = v }
  return char
}

export function getCharacterDef(variantId) { return CHARACTER_VARIANTS[variantId] }
