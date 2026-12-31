import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { CITY } from '../world/city.js'

export const DROP = { x: CITY.dropOff.x, z: CITY.dropOff.z }
export const CASE_POS = { x: 38, z: -129.2 }
export const SAFE = { x: 4.6, z: 18.5 }
export const RING_HALF = 19.3
export const MAG_SIZE = 12

export const ENEMY_GUARDS = [
  { x: 28.6, z: -124.3, yaw: Math.PI * 0.86, variant: 'enemy1' },
  { x: 36.4, z: -122.2, yaw: Math.PI, variant: 'enemy2' },
  { x: 45.2, z: -124.1, yaw: -Math.PI * 0.86, variant: 'enemy3' },
  { x: 49.0, z: -130.6, yaw: -Math.PI * 0.55, variant: 'enemy1' },
]

export const CIV_SPAWNS = [
  { bx: 32, bz: 32, corner: 2, dir: -1, variant: 'civ1' },
  { bx: 32, bz: -32, corner: 3, dir: 1, variant: 'civ3' },
  { bx: -32, bz: 32, corner: 0, dir: 1, variant: 'civ4' },
  { bx: 32, bz: -96, corner: 1, dir: 1, variant: 'civ2' },
  { bx: -32, bz: -32, corner: 0, dir: -1, variant: 'civ1' },
  { bx: -96, bz: 32, corner: 1, dir: 1, variant: 'civ4' },
]

// sides: NE, SE, SW, NW  (relative to block center)
export const RING_CORNERS = [[RING_HALF, RING_HALF], [RING_HALF, -RING_HALF], [-RING_HALF, -RING_HALF], [-RING_HALF, RING_HALF]]

export const PARKED_CARS = [
  { x: 6.8, z: -44.0, heading: Math.PI, color: 0x1c3a5e, name: 'Falcon GT' },
  { x: -6.9, z: 58.0, heading: 0.0, color: 0xd8dce2, name: 'Falcon GT' },
  { x: 61.0, z: 66.8, heading: Math.PI / 2, color: 0x2a2d31, name: 'Falcon GT' },
  { x: -66.8, z: -64.0, heading: -Math.PI / 2, color: 0x7a3d12, name: 'Falcon GT' },
]

/** Additive holographic objective beacon (beam + rotating rings). */
export function createMarker(scene) {
  const group = new THREE.Group()
  group.position.y = 0.04
  const beamMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xff6a3d) },
      uOpacity: { value: 0.34 },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      uniform float uTime, uOpacity;
      uniform vec3 uColor;
      void main() {
        float fade = pow(max(1.0 - vUv.y, 0.0), 2.4) * smoothstep(0.0, 0.03, vUv.y);
        float streak = 0.62 + 0.38 * sin(vUv.x * 42.0 + sin(vUv.y * 8.0 - uTime * 1.6) * 2.2);
        float pulse = 0.82 + 0.18 * sin(uTime * 3.4 - vUv.y * 10.0);
        float a = fade * streak * pulse * uOpacity;
        gl_FragColor = vec4(uColor * (0.85 + fade * 0.85), a);
      }
    `,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
  })
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 1.25, 26, 28, 1, true), beamMat)
  beam.position.y = 13
  beam.renderOrder = 4
  group.add(beam)

  const ringMat = new THREE.MeshBasicMaterial({ color: 0xff7a4d, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false })
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.92, 2.12, 56), ringMat)
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.07
  group.add(ring)

  const ringMat2 = ringMat.clone(); ringMat2.opacity = 0.35
  const ring2 = new THREE.Mesh(new THREE.RingGeometry(2.9, 3.0, 64), ringMat2)
  ring2.rotation.x = -Math.PI / 2
  ring2.position.y = 0.065
  group.add(ring2)

  const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), new THREE.MeshBasicMaterial({ color: 0xffb08a, toneMapped: false, transparent: true, opacity: 0.95, fog: false }))
  diamond.position.y = 3.1
  diamond.scale.set(0.8, 1.2, 0.8)
  group.add(diamond)

  scene.add(group)
  return {
    group, ring, ring2, beam, diamond, beamMat, ringMat, ringMat2,
    setColor(hex) {
      const c = new THREE.Color(hex)
      beamMat.uniforms.uColor.value.copy(c)
      ringMat.color.copy(c); ringMat2.color.copy(c); diamond.material.color.copy(c).lerp(new THREE.Color(0xffffff), 0.45)
    },
    update(time) {
      beamMat.uniforms.uTime.value = time
      ring.rotation.z = time * 0.6
      const s = 1 + Math.sin(time * 4.2) * 0.07
      ring.scale.setScalar(s)
      ring2.rotation.z = -time * 0.35
      ring2.scale.setScalar(1 + Math.sin(time * 2.6 + 1) * 0.1)
      diamond.rotation.y = time * 1.6
      diamond.position.y = 3.0 + Math.sin(time * 2.2) * 0.18
    },
    /** Fade the tall beam when the camera gets close so it never obscures gameplay. */
    setCameraDistance(dist) {
      const k = Math.max(0, Math.min(1, (dist - 4.5) / 8.5))
      const soft = k * k * (3 - 2 * k)
      beamMat.uniforms.uOpacity.value = 0.34 * soft
      beam.visible = soft > 0.015
      diamond.material.opacity = 0.3 + 0.65 * k
      const ds = 0.45 + 0.55 * k
      diamond.scale.set(0.8 * ds, 1.2 * ds, 0.8 * ds)
    },
  }
}

/** Glowing evidence briefcase prop for the collection beat. */
export function createBriefcase(scene) {
  const g = new THREE.Group()
  const leather = new THREE.MeshPhysicalMaterial({ color: 0x35201a, roughness: 0.52, metalness: 0.12, clearcoat: 0.45, clearcoatRoughness: 0.35, envMapIntensity: 0.9 })
  const gold = new THREE.MeshStandardMaterial({ color: 0xd9a746, roughness: 0.25, metalness: 1.0, envMapIntensity: 1.4, emissive: 0x3a2404, emissiveIntensity: 0.8 })
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.58, 0.4, 0.15, 4, 0.035), leather)
  body.castShadow = true
  g.add(body)
  const band = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.055, 0.165, 3, 0.02), gold)
  band.position.y = 0.02
  g.add(band)
  for (const s of [-1, 1]) {
    const latch = new THREE.Mesh(new RoundedBoxGeometry(0.085, 0.06, 0.03, 2, 0.01), gold)
    latch.position.set(s * 0.17, 0.13, 0.082)
    g.add(latch)
  }
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.02, 8, 20, Math.PI), leather)
  handle.position.y = 0.2
  g.add(handle)
  const glow = new THREE.PointLight(0xffc27a, 9, 6.5, 2)
  glow.position.set(0, 0.55, 0)
  g.add(glow)
  g.position.set(CASE_POS.x, 0.26, CASE_POS.z)
  g.rotation.y = 0.42
  scene.add(g)
  return g
}

/** A few crates at the docks to provide firefight cover. */
export function createCrates(scene, colliders) {
  const wood = new THREE.MeshStandardMaterial({ color: 0x3e362b, roughness: 0.86, metalness: 0.08, envMapIntensity: 0.4 })
  const woodDark = new THREE.MeshStandardMaterial({ color: 0x262019, roughness: 0.9, metalness: 0.05 })
  const hazard = new THREE.MeshStandardMaterial({ color: 0xd9a231, roughness: 0.6, metalness: 0.25, emissive: 0x2a1a02, emissiveIntensity: 0.6 })
  const defs = [
    { x: 32.4, z: -132.2, w: 2.3, h: 1.7, d: 1.7, ry: 0.08 },
    { x: 34.6, z: -132.6, w: 1.5, h: 1.15, d: 1.5, ry: -0.15 },
    { x: 44.2, z: -132.4, w: 2.4, h: 1.8, d: 1.8, ry: -0.1 },
    { x: 46.0, z: -131.7, w: 1.5, h: 1.2, d: 1.5, ry: 0.22 },
    { x: 23.6, z: -133.0, w: 2.0, h: 1.5, d: 1.6, ry: 0.05 },
  ]
  for (const c of defs) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.h, c.d), wood)
    mesh.position.set(c.x, c.h / 2, c.z)
    mesh.rotation.y = c.ry
    mesh.castShadow = true; mesh.receiveShadow = true
    scene.add(mesh)
    // metal strapping + hazard band
    for (const s of [-0.33, 0.33]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.12, c.h + 0.02, c.d + 0.03), woodDark)
      strap.position.set(s * c.w, 0, 0)
      mesh.add(strap)
    }
    const bandMesh = new THREE.Mesh(new THREE.BoxGeometry(c.w + 0.03, 0.12, c.d + 0.03), hazard)
    bandMesh.position.y = c.h * 0.28
    mesh.add(bandMesh)
    const r = Math.max(c.w, c.d) * 0.52
    colliders.push({ x0: c.x - r, x1: c.x + r, z0: c.z - r, z1: c.z + r, h: c.h, kind: 'prop' })
  }
}
