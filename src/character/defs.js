import * as THREE from 'three'

export const BONE_DEFS = [
  ['hips', null, [0, 1.0, 0]],
  ['spine', 'hips', [0, 0.15, 0]],
  ['chest', 'spine', [0, 0.18, 0]],
  ['neck', 'chest', [0, 0.20, 0]],
  ['head', 'neck', [0, 0.085, 0.005]],
  ['shoulderL', 'chest', [0.06, 0.15, 0]],
  ['upperArmL', 'shoulderL', [0.16, 0, 0]],
  ['forearmL', 'upperArmL', [0, -0.29, 0]],
  ['handL', 'forearmL', [0, -0.26, 0]],
  ['shoulderR', 'chest', [-0.06, 0.15, 0]],
  ['upperArmR', 'shoulderR', [-0.16, 0, 0]],
  ['forearmR', 'upperArmR', [0, -0.29, 0]],
  ['handR', 'forearmR', [0, -0.26, 0]],
  ['thighL', 'hips', [0.105, -0.06, 0]],
  ['shinL', 'thighL', [0, -0.45, 0]],
  ['footL', 'shinL', [0, -0.43, 0]],
  ['thighR', 'hips', [-0.105, -0.06, 0]],
  ['shinR', 'thighR', [0, -0.45, 0]],
  ['footR', 'shinR', [0, -0.43, 0]],
]
export const BI = Object.fromEntries(BONE_DEFS.map(([n], i) => [n, i]))
export const HEAD_BONE_WORLD = new THREE.Vector3(0, 1.615, 0.005)
export const EYE_GEO = { sphere: null }

// Palette definitions. `skin` multiplies the neutral skin albedo map.
export const CHARACTER_VARIANTS = {
  hero: {
    id: 'hero', name: 'Kane Mercer', style: 'trench', coat: 0x33465f, coatTrim: 0x486485, pants: 0x1b1e26, boots: 0x0f0e0f,
    shirt: 0xc4beb0, tie: 0x851c30, skin: 0xf0cdb7, hair: 0x21160f, hairStyle: 'swept', gloves: 0x15161b, eye: 0x6ea2ab,
    leather: false, clothRows: 10, clothPanels: 'trench', scarf: null, belt: true, lapels: true, buttons: true, heightScale: 1.0,
  },
  enemy1: {
    id: 'enemy1', name: 'Viper', style: 'bomber', coat: 0x5f1a20, coatTrim: 0x21191b, pants: 0x17181e, boots: 0x0c0b0c,
    shirt: 0x1b1b1f, tie: null, skin: 0xe8bb9f, hair: 0x110d0b, hairStyle: 'short', gloves: 0x15161a, eye: 0x5d442f,
    leather: true, clothRows: 7, clothPanels: 'back', scarf: 0xb32231, belt: false, lapels: false, buttons: false, heightScale: 1.0,
  },
  enemy2: {
    id: 'enemy2', name: 'Viper', style: 'bomber', coat: 0x1b1c22, coatTrim: 0x3a1116, pants: 0x2a2b24, boots: 0x0c0b0c,
    shirt: 0x16171b, tie: null, skin: 0xb98a6c, hair: 0x0e0b0a, hairStyle: 'buzz', gloves: 0x111216, eye: 0x3c2a1f,
    leather: true, clothRows: 7, clothPanels: 'back', scarf: 0x9f1d29, belt: false, lapels: false, buttons: false, heightScale: 1.03,
  },
  enemy3: {
    id: 'enemy3', name: 'Viper', style: 'bomber', coat: 0x3b2a1e, coatTrim: 0x18191d, pants: 0x14151a, boots: 0x0d0c0c,
    shirt: 0x19191d, tie: null, skin: 0xdab096, hair: 0x3a2b1d, hairStyle: 'slick', gloves: 0x121317, eye: 0x6b7d89,
    leather: true, clothRows: 7, clothPanels: 'back', scarf: 0xc22a2f, belt: false, lapels: false, buttons: false, heightScale: 1.01,
  },
  civ1: {
    id: 'civ1', name: 'Civilian', style: 'jacket', coat: 0x31465c, coatTrim: 0x1e2838, pants: 0x262830, boots: 0x2a2420,
    shirt: 0x9c968c, tie: null, skin: 0xe4b99e, hair: 0x2f2018, hairStyle: 'short', gloves: null, eye: 0x5f7f8e,
    leather: false, clothRows: 0, clothPanels: 'none', scarf: null, belt: false, lapels: false, buttons: false, heightScale: 1.0,
  },
  civ2: {
    id: 'civ2', name: 'Civilian', style: 'jacket', coat: 0xb7832c, coatTrim: 0x6e4a18, pants: 0x1d1f27, boots: 0x1c1816,
    shirt: 0xded7c5, tie: null, skin: 0xb68060, hair: 0x0f0c0a, hairStyle: 'buzz', gloves: null, eye: 0x3c2a20,
    leather: false, clothRows: 0, clothPanels: 'none', scarf: 0x4d5d4e, belt: false, lapels: false, buttons: false, heightScale: 0.97,
  },
  civ3: {
    id: 'civ3', name: 'Civilian', style: 'jacket', coat: 0x3f4a3a, coatTrim: 0x252d22, pants: 0x322820, boots: 0x171310,
    shirt: 0x8b8377, tie: null, skin: 0xeccab2, hair: 0x5a3c26, hairStyle: 'bun', gloves: null, eye: 0x6b8b93,
    leather: false, clothRows: 0, clothPanels: 'none', scarf: null, belt: false, lapels: false, buttons: false, heightScale: 0.96,
  },
  civ4: {
    id: 'civ4', name: 'Civilian', style: 'jacket', coat: 0x642a3b, coatTrim: 0x371622, pants: 0x17181e, boots: 0x191413,
    shirt: 0xb9b1a4, tie: null, skin: 0xcf9d80, hair: 0x16100d, hairStyle: 'long', gloves: null, eye: 0x5c4938,
    leather: false, clothRows: 0, clothPanels: 'none', scarf: 0x8f7a5e, belt: false, lapels: false, buttons: false, heightScale: 0.97,
  },
}

// ── Skinned geometry accumulator ─────────────────────────────────────────
export class GeoBuilder {
  constructor() {
    this.position = []; this.normal = []; this.uv = []
    this.skinIndex = []; this.skinWeight = []; this.index = []
  }
  get vertexCount() { return this.position.length / 3 }
  // bone: numeric bone index, or function(x,y,z) -> [[boneIndex, weight], ...]
  add(source, matrix, bone) {
    const g = source.clone()
    if (matrix) g.applyMatrix4(matrix)
    if (!g.attributes.normal) g.computeVertexNormals()
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv
    const base = this.vertexCount
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
      this.position.push(x, y, z)
      this.normal.push(n.getX(i), n.getY(i), n.getZ(i))
      this.uv.push(uv ? uv.getX(i) : 0.5, uv ? uv.getY(i) : 0.5)
      let weights
      if (typeof bone === 'function') weights = bone(x, y, z)
      else weights = [[bone, 1]]
      // normalise up to 4 influences
      weights = weights.filter((w) => w[1] > 0.001).sort((a, b) => b[1] - a[1]).slice(0, 4)
      let sum = 0; for (const w of weights) sum += w[1]
      const si = [0, 0, 0, 0], sw = [0, 0, 0, 0]
      weights.forEach((w, k) => { si[k] = w[0]; sw[k] = w[1] / (sum || 1) })
      this.skinIndex.push(...si); this.skinWeight.push(...sw)
    }
    if (g.index) {
      const ia = g.index.array
      for (let i = 0; i < ia.length; i++) this.index.push(base + ia[i])
    } else {
      for (let i = 0; i < p.count; i++) this.index.push(base + i)
    }
    g.dispose()
    return this
  }
  build() {
    if (!this.position.length) return null
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.skinIndex, 4))
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.skinWeight, 4))
    g.setIndex(this.index)
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}

export function createBoneRig() {
  const bones = []
  const map = {}
  for (const [name, parent, pos] of BONE_DEFS) {
    const bone = new THREE.Bone()
    bone.name = name
    bone.position.set(pos[0], pos[1], pos[2])
    bones.push(bone)
    map[name] = bone
    if (parent) map[parent].add(bone)
    else bone.userData.isRootBone = true
  }
  return { bones, map }
}
