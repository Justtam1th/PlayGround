import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  mulberry32, facadeBoxGeometry, transformGeometry, tubeBetween, clamp, lerp, smoothstep,
} from '../core/utils.js'
import { buildVegetation, poissonDisk } from './vegetation.js'

export const CITY = {
  roadLines: [-128, -64, 0, 64, 128],
  blockCenters: [-96, -32, 32, 96],
  blockHalf: 22,
  lotOffset: 8.9,
  lotHalf: 7.7,
  roadHalf: 9.6,
  bounds: 152,
  start: { x: 4.6, z: 18.5, heading: Math.PI },
  carStart: { x: 6.8, z: 13.2, heading: Math.PI },
  parkCenter: { x: -32, z: -32 },
  dropOff: { x: 38, z: -128, radius: 5.2 },
}

let heightFogInstalled = false
// Globally upgrade Three's fog chunks with world-height aware atmospheric fog.
// Every built-in PBR material in the scene picks this up, including skinned characters.
export function installHeightFog() {
  if (heightFogInstalled) return
  heightFogInstalled = true
  THREE.ShaderChunk.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorldPosition;
#endif
`
  THREE.ShaderChunk.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vec4 fogWP = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    fogWP = instanceMatrix * fogWP;
  #endif
  fogWP = modelMatrix * fogWP;
  vFogWorldPosition = fogWP.xyz;
  vFogDepth = - mvPosition.z;
#endif
`
  THREE.ShaderChunk.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorldPosition;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif
`
  // Height fog: dense low-lying mist that falls off with altitude, plus warm city glow near ground.
  THREE.ShaderChunk.fog_fragment = /* glsl */`
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogBase = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogBase = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  float fogAlt = max( vFogWorldPosition.y + 1.0, 0.0 );
  float fogGround = exp( - fogAlt * 0.075 );
  float fogHeight = ( 1.0 - exp( - vFogDepth * 0.018 ) ) * fogGround;
  float fogFactor = clamp( fogBase * 0.72 + fogHeight * 0.52 + fogBase * fogHeight * 0.45, 0.0, 0.97 );
  vec3 fogTint = mix( fogColor, vec3( 0.28, 0.155, 0.14 ), fogGround * 0.34 );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogTint, fogFactor );
#endif
`
}

const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize( position );
  vec4 mv = modelViewMatrix * vec4( position, 1.0 );
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w;
}
`
const SKY_FRAG = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform float uTime;
uniform vec3 uMoonDir;
uniform vec3 uGlowDir;
float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(hash21(i), hash21(i+vec2(1.,0.)), f.x), mix(hash21(i+vec2(0.,1.)), hash21(i+vec2(1.,1.)), f.x), f.y);
}
float fbm(vec2 p){
  float a = 0.5, s = 0.0;
  for(int i=0;i<5;i++){ s += a*noise(p); p = p*2.03 + vec2(13.1, 7.7); a *= 0.5; }
  return s;
}
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  // ── Atmospheric scattering approximation (Rayleigh + Mie) ────────────
  vec3 zenith = vec3(0.010, 0.018, 0.062);
  vec3 midSky = vec3(0.055, 0.055, 0.155);
  vec3 horizon = vec3(0.38, 0.155, 0.145);
  float up = clamp(h, 0.0, 1.0);
  vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.22, up));
  col = mix(col, zenith, smoothstep(0.10, 0.85, up));
  // warm sun/moon afterglow hugging the skyline ahead
  float glow = max(dot(d, normalize(uGlowDir)), 0.0);
  vec3 sunset = vec3(1.0, 0.36, 0.13);
  col += sunset * (pow(glow, 6.0) * 0.42 + pow(glow, 22.0) * 0.55) * (1.0 - smoothstep(0.0, 0.5, up) * 0.8);
  // Mie scattering haze near horizon
  col += vec3(0.32, 0.13, 0.18) * exp(-abs(h) * 12.0) * 0.45;
  // ── Clouds ────────────────────────────────────────────────────────────
  vec2 cuv = d.xz / (max(h, 0.0) + 0.16) * 0.72;
  cuv += vec2(uTime * 0.006, uTime * 0.0022);
  float c1 = fbm(cuv * 1.25);
  float c2 = fbm(cuv * 3.1 + 4.2 - uTime * 0.004);
  float cloudMask = smoothstep(0.42, 0.74, c1 * 0.72 + c2 * 0.4);
  cloudMask *= smoothstep(0.015, 0.12, h);
  vec3 cloudDark = vec3(0.035, 0.034, 0.07);
  vec3 cloudLit = vec3(0.34, 0.16, 0.17);
  float lightAmt = pow(glow, 3.0) + 0.2;
  vec3 cloudCol = mix(cloudDark, cloudLit, clamp(lightAmt * (1.0 - c1 * 0.6), 0.0, 1.0));
  col = mix(col, cloudCol, cloudMask * 0.78);
  // ── Stars ─────────────────────────────────────────────────────────────
  vec2 sp = d.xz / (abs(d.y) + 0.35) * 85.0;
  vec2 si = floor(sp);
  float rnd = hash21(si);
  vec2 sf = fract(sp) - 0.5;
  float star = smoothstep(0.095, 0.0, length(sf)) * step(0.965, rnd);
  float twinkle = 0.65 + 0.35 * sin(uTime * (1.5 + rnd * 3.0) + rnd * 40.0);
  col += vec3(0.72, 0.82, 1.0) * star * twinkle * (1.0 - cloudMask) * smoothstep(0.05, 0.35, h) * 1.1;
  // ── Moon ──────────────────────────────────────────────────────────────
  vec3 md = normalize(uMoonDir);
  float mdot = max(dot(d, md), 0.0);
  float disc = smoothstep(0.99955, 0.99975, mdot);
  float halo = pow(mdot, 160.0) * 0.35 + pow(mdot, 24.0) * 0.10;
  vec3 moonCol = vec3(0.86, 0.90, 1.0);
  col += moonCol * halo * (1.0 - cloudMask * 0.5);
  // subtle lunar mare texture
  float mare = fbm(d.xy * 95.0 + d.z * 12.0);
  col = mix(col, moonCol * (0.72 + 0.32 * mare), disc * (1.0 - cloudMask * 0.25));
  // distant glow on horizon under the moon
  col += vec3(0.16, 0.18, 0.30) * pow(max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(md.x, 0.0, md.z))), 0.0), 8.0) * exp(-abs(h) * 7.0);
  // ground below horizon
  col = mix(col, vec3(0.025, 0.03, 0.055), smoothstep(0.0, -0.08, h));
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`

const REFLECTOR_VERT = /* glsl */`
uniform mat4 textureMatrix;
varying vec4 vUvRefl;
varying vec2 vUv;
varying vec3 vWorldPos;
void main() {
  vUv = uv;
  vec4 worldPos = modelMatrix * vec4( position, 1.0 );
  vWorldPos = worldPos.xyz;
  vUvRefl = textureMatrix * vec4( position, 1.0 );
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}
`
const REFLECTOR_FRAG = /* glsl */`
uniform vec3 color;
uniform sampler2D tDiffuse;
uniform sampler2D tAsphalt;
uniform sampler2D tAsphaltNormal;
uniform sampler2D tAsphaltRough;
uniform float uTime;
uniform float uWetness;
uniform vec3 uFogColor;
uniform float uFogDensity;
varying vec4 vUvRefl;
varying vec2 vUv;
varying vec3 vWorldPos;
float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(hash21(i), hash21(i+vec2(1.,0.)), f.x), mix(hash21(i+vec2(0.,1.)), hash21(i+vec2(1.,1.)), f.x), f.y);
}
float fbm(vec2 p){ float a=0.5,s=0.0; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.07+vec2(9.1,3.7); a*=0.5; } return s; }
void main() {
  vec2 wuv = vWorldPos.xz;
  // Asphalt PBR maps tiled in world metres
  vec3 albedo = texture2D(tAsphalt, wuv * 0.135).rgb;
  vec3 nTex = texture2D(tAsphaltNormal, wuv * 0.135).rgb * 2.0 - 1.0;
  float roughTex = texture2D(tAsphaltRough, wuv * 0.135).r;
  // Rain puddles: low-frequency pooled water over a damp asphalt base
  float n1 = fbm(wuv * 0.085 + vec2(4.1, 1.7));
  float n2 = fbm(wuv * 0.21 + vec2(-3.3, 8.2));
  float puddle = smoothstep(0.50, 0.66, n1 * 0.72 + n2 * 0.28);
  puddle = smoothstep(0.25, 0.75, puddle + (0.5 - roughTex) * 0.28);
  // Wet darkening of albedo
  vec3 base = albedo * mix(0.62, 0.36, puddle) * vec3(0.82, 0.87, 1.0);
  // Rain ripples in puddles
  vec2 rip = wuv * 1.7;
  float ripple = sin(length(fract(rip) - 0.5) * 28.0 - uTime * 3.5 + n1 * 20.0) * 0.5 + 0.5;
  float rippleAmt = puddle * 0.035 * smoothstep(0.7, 1.0, ripple);
  // Projective planar reflection with micro distortion
  vec2 ruv = vUvRefl.xy / max(vUvRefl.w, 0.0001);
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  float dist = length(cameraPosition - vWorldPos);
  vec2 distort = nTex.xz * mix(0.02, 0.004, puddle);
  distort += vec2(noise(wuv * 0.9 + uTime * 0.12), noise(wuv * 0.9 - uTime * 0.1 + 7.0)) * 0.006 * mix(1.5, 0.25, puddle);
  distort += vec2(rippleAmt);
  // Slight vertical smear like rough wet asphalt: sample several taps
  vec3 refl = vec3(0.0);
  float spread = mix(0.010, 0.0015, puddle) * (0.5 + 0.5 * nTex.y);
  refl += texture2D(tDiffuse, clamp(ruv + distort + vec2(0.0, spread), 0.001, 0.999)).rgb * 0.34;
  refl += texture2D(tDiffuse, clamp(ruv + distort * 0.8 + vec2(spread, 0.0), 0.001, 0.999)).rgb * 0.22;
  refl += texture2D(tDiffuse, clamp(ruv + distort * 1.2 - vec2(spread, 0.0), 0.001, 0.999)).rgb * 0.22;
  refl += texture2D(tDiffuse, clamp(ruv + distort - vec2(0.0, spread * 0.7), 0.001, 0.999)).rgb * 0.22;
  // Fresnel for water-like grazing reflection
  float ndv = clamp(viewDir.y, 0.0, 1.0);
  float fresnel = 0.035 + 0.965 * pow(1.0 - ndv, 5.0);
  float wet = uWetness * mix(0.55, 1.0, puddle);
  float reflAmt = clamp(wet * (0.20 + fresnel * 0.85 + puddle * 0.22), 0.0, 0.95);
  // fake ambient/street bounce so the asphalt never turns black
  vec3 ambient = base * vec3(0.55, 0.62, 0.85) + vec3(0.014, 0.017, 0.03);
  // faint specular sheen streaks
  ambient += albedo * vec3(0.25, 0.18, 0.14) * puddle * 0.25;
  vec3 col = ambient + refl * reflAmt * color;
  // lane oil tint
  col *= mix(vec3(1.0), vec3(0.90, 0.95, 1.08), 0.4);
  // Height / distance fog consistent with the scene
  float fogBase = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  col = mix(col, uFogColor, clamp(fogBase * 0.72 + (1.0 - exp(-dist * 0.018)) * 0.52 * 0.45, 0.0, 0.95));
  gl_FragColor = vec4(col, 1.0);
}
`

export async function buildWorld(scene, renderer, textures, quality = {}) {
  installHeightFog()
  const q = {
    reflectionSize: quality.reflectionSize ?? 512,
    shadowSize: quality.shadowSize ?? 1024,
    lightCount: quality.lightCount ?? 6,
    envIntensity: quality.envIntensity ?? 0.8,
    ...quality,
  }
  const rng = mulberry32(1977)
  const world = {
    colliders: [], buildings: [], signs: [], lampPositions: [], trees: [], mapBlocks: [], parkBlocks: [], park: {}, q,
  }
  const dummy = new THREE.Object3D()

  // ── Materials ─────────────────────────────────────────────────────────
  const rep = (tex, rx, ry) => {
    if (!tex) return null
    const t = tex.clone()
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(rx, ry)
    t.needsUpdate = true
    return t
  }
  const sidewalkMaps = {
    map: rep(textures.sidewalk.map, 11, 11),
    normalMap: rep(textures.sidewalk.normalMap, 11, 11),
    roughnessMap: rep(textures.sidewalk.roughnessMap, 11, 11),
  }
  const sidewalkMat = new THREE.MeshStandardMaterial({
    ...sidewalkMaps, color: 0xa4a6ad, roughness: 1.0, metalness: 0.06, envMapIntensity: 0.55,
  })
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x8f8d86, roughness: 0.72, metalness: 0.05, envMapIntensity: 0.7 })
  const podiumMat = new THREE.MeshStandardMaterial({
    map: textures.stone.map, normalMap: textures.stone.normalMap, color: 0xb0b2bd, roughness: 0.62, metalness: 0.22, envMapIntensity: 0.9,
  })
  const ledgeMat = new THREE.MeshStandardMaterial({ color: 0x3a3b42, roughness: 0.5, metalness: 0.55, envMapIntensity: 1.1 })
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.roof.map, normalMap: textures.roof.normalMap, color: 0x8d8d95, roughness: 0.9, metalness: 0.08, envMapIntensity: 0.4,
  })
  const metalDark = new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.42, metalness: 0.85, envMapIntensity: 1.0 })
  const awnCols = [0x6a1b24, 0x15444b, 0x3f2f5c, 0x6b4a1c, 0x1d354d]
  const awnMats = awnCols.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0.0, envMapIntensity: 0.35 }))

  const facadeMats = {}
  for (const [name, f] of Object.entries(textures.facades)) {
    const isGlass = f.style === 'glass'
    facadeMats[name] = new THREE.MeshStandardMaterial({
      map: f.map, emissiveMap: f.emissiveMap, normalMap: f.normalMap, roughnessMap: f.roughnessMap,
      emissive: new THREE.Color(0xffffff), emissiveIntensity: isGlass ? 1.75 : 1.55,
      metalness: isGlass ? 0.58 : f.style === 'modern' ? 0.35 : 0.08,
      roughness: 1.0, envMapIntensity: isGlass ? 1.35 : 0.65,
      normalScale: new THREE.Vector2(isGlass ? 0.6 : 1.0, isGlass ? 0.6 : 1.0),
    })
  }

  const storefrontMats = textures.storefronts.map((tex) => new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: 0xdcd6cc }))
  const signMats = {}
  for (const [k, tex] of Object.entries(textures.signs)) {
    signMats[k] = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide, transparent: false, color: 0xffffff })
  }
  const signBackMat = new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.55, metalness: 0.6 })

  // ── Sky dome (atmospheric scattering) ────────────────────────────────
  const skyUniforms = {
    uTime: { value: 0 },
    uMoonDir: { value: new THREE.Vector3(0.42, 0.5, -0.76).normalize() },
    uGlowDir: { value: new THREE.Vector3(-0.35, 0.06, -0.93).normalize() },
  }
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
  })
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 32), skyMat)
  sky.frustumCulled = false
  sky.renderOrder = -10
  scene.add(sky)
  scene.background = new THREE.Color(0x060912)

  // ── Fog + environment lighting ───────────────────────────────────────
  const fogColor = new THREE.Color(0x1a2038)
  scene.fog = new THREE.FogExp2(fogColor, 0.0044)
  scene.environment = textures.envMap || null
  scene.environmentIntensity = q.envIntensity
  if (textures.envMap) scene.backgroundBlurriness = 0.15

  const hemi = new THREE.HemisphereLight(0x6f8cc9, 0x2b1c19, 0.52)
  scene.add(hemi)
  const moon = new THREE.DirectionalLight(0x9fb9ff, 2.15)
  moon.position.set(34, 58, 26)
  moon.castShadow = true
  moon.shadow.mapSize.set(q.shadowSize, q.shadowSize)
  moon.shadow.camera.near = 1
  moon.shadow.camera.far = 180
  moon.shadow.camera.left = -46; moon.shadow.camera.right = 46
  moon.shadow.camera.top = 46; moon.shadow.camera.bottom = -46
  moon.shadow.bias = -0.0006
  moon.shadow.normalBias = 0.035
  scene.add(moon)
  scene.add(moon.target)
  const rim = new THREE.DirectionalLight(0xff8a5e, 0.62)
  rim.position.set(-42, 16, -55)
  scene.add(rim)
  world.moon = moon
  world.hemi = hemi

  // ── Wet street planar reflection (Reflector + PBR asphalt shader) ─────
  const reflShader = {
    name: 'WetStreetReflector',
    uniforms: {
      color: { value: new THREE.Color(0.92, 0.96, 1.0) },
      tDiffuse: { value: null },
      textureMatrix: { value: new THREE.Matrix4() },
      tAsphalt: { value: textures.asphalt.map },
      tAsphaltNormal: { value: textures.asphalt.normalMap },
      tAsphaltRough: { value: textures.asphalt.roughnessMap },
      uTime: { value: 0 },
      uWetness: { value: 0.92 },
      uFogColor: { value: new THREE.Color(0x1a2038) },
      uFogDensity: { value: 0.0044 },
    },
    vertexShader: REFLECTOR_VERT,
    fragmentShader: REFLECTOR_FRAG,
  }
  const reflector = new Reflector(new THREE.PlaneGeometry(620, 620), {
    clipBias: 0.003, textureWidth: q.reflectionSize, textureHeight: q.reflectionSize, shader: reflShader, multisample: 0,
  })
  reflector.rotation.x = -Math.PI / 2
  reflector.position.y = 0.0
  reflector.material.extensions = { derivatives: true }
  scene.add(reflector)
  world.reflector = reflector
  world.groundUniforms = reflector.material.uniforms

  // Deep ground under everything
  const under = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.MeshStandardMaterial({ color: 0x060a12, roughness: 0.86, metalness: 0.05 }))
  under.rotation.x = -Math.PI / 2
  under.position.y = -0.06
  scene.add(under)

  // ── Block bases, curbs, buildings ────────────────────────────────────
  const PARKS = new Set(['-32,-32'])
  const sidewalkGeo = new THREE.BoxGeometry(44.2, 0.14, 44.2)
  const curbGeo = new THREE.BoxGeometry(44.9, 0.19, 0.34)
  const curbs = []
  for (const bx of CITY.blockCenters) for (const bz of CITY.blockCenters) {
    const key = `${bx},${bz}`
    const isPark = PARKS.has(key)
    const block = new THREE.Mesh(sidewalkGeo, sidewalkMat)
    block.position.set(bx, 0.07, bz)
    block.receiveShadow = true
    scene.add(block)
    world.mapBlocks.push({ x: bx, z: bz, half: 22, park: isPark })
    if (isPark) world.parkBlocks.push({ x: bx, z: bz })
    // curbs (two X-aligned, two Z-aligned)
    for (const [ox, oz, rot] of [[0, 22.25, 0], [0, -22.25, 0], [22.25, 0, Math.PI / 2], [-22.25, 0, Math.PI / 2]]) {
      curbs.push({ x: bx + ox, y: 0.085, z: bz + oz, rot })
    }
  }
  const curbInst = new THREE.InstancedMesh(curbGeo, curbMat, curbs.length)
  curbs.forEach((c, i) => {
    dummy.position.set(c.x, c.y, c.z); dummy.rotation.set(0, c.rot, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix()
    curbInst.setMatrixAt(i, dummy.matrix)
  })
  curbInst.receiveShadow = true
  curbInst.frustumCulled = false
  scene.add(curbInst)

  // Arrays filled while generating buildings
  const acList = [], antennaList = [], beaconList = [], planterSpots = []
  for (const bx of CITY.blockCenters) for (const bz of CITY.blockCenters) {
    if (PARKS.has(`${bx},${bz}`)) continue
    for (const lx of [-1, 1]) for (const lz of [-1, 1]) {
      const cx = bx + lx * CITY.lotOffset
      const cz = bz + lz * CITY.lotOffset
      const dist = Math.hypot(cx, cz)
      const isHeroLot = bx === 32 && bz === -32 && lx === -1 && lz === 1
      const isFrontAhead = bx === 32 && bz === -96
      addBuilding({
        cx, cz, lx, lz, bx, bz, dist, isHeroLot, isFrontAhead,
        seed: Math.floor(rng() * 1e9), rng,
      })
    }
  }

  function addBuilding({ cx, cz, lx, lz, bx, bz, dist, isHeroLot, isFrontAhead, seed, rng: r }) {
    const lotRng = mulberry32(seed)
    const w = 15.0 + lotRng() * 1.4
    const d = 15.0 + lotRng() * 1.4
    const podiumH = 4.8
    const baseTop = 0.14 + podiumH
    let h, styleName, isSpecial = false
    if (isHeroLot) {
      h = 21.5; styleName = 'decoSand'; isSpecial = true
    } else if (isFrontAhead) {
      h = 58 + lotRng() * 28
      styleName = ['glassBlue', 'glassTeal', 'glassViolet', 'modernDark'][Math.floor(lotRng() * 4)]
    } else {
      h = lerp(78, 25, clamp((dist - 30) / 140, 0, 1)) + (lotRng() - 0.5) * 22
      if (dist < 60) h = Math.max(h, 44 + lotRng() * 18)
      h = clamp(h, 20, 96)
      if (h > 56) styleName = ['glassBlue', 'glassTeal', 'glassViolet', 'modernDark', 'glassBlue'][Math.floor(lotRng() * 5)]
      else if (h > 36) styleName = ['decoSand', 'decoGrey', 'glassTeal', 'brickRed', 'modernDark'][Math.floor(lotRng() * 5)]
      else styleName = ['brickRed', 'brickBrown', 'decoSand', 'decoGrey'][Math.floor(lotRng() * 4)]
    }

    // Podium (stone base)
    const podW = w + 0.7, podD = d + 0.7
    const podium = new THREE.Mesh(facadeBoxGeometry(podW, podiumH, podD, 4.0, 4.0), podiumMat)
    podium.position.set(cx, 0.14 + podiumH / 2, cz)
    podium.receiveShadow = true
    scene.add(podium)
    const podCap = new THREE.Mesh(new THREE.BoxGeometry(podW + 0.35, 0.18, podD + 0.35), ledgeMat)
    podCap.position.set(cx, baseTop + 0.06, cz)
    scene.add(podCap)

    // Facade tiers
    let tiers
    if (h > 62) tiers = [[1.0, 0.58], [0.79, 0.24], [0.57, 0.18]]
    else if (h > 38) tiers = [[1.0, 0.76], [0.74, 0.24]]
    else tiers = [[1.0, 1.0]]
    let bottom = baseTop + 0.15
    let topY = bottom
    let topW = w, topD = d
    for (const [scale, frac] of tiers) {
      const th = h * frac
      const tw = w * scale, td = d * scale
      const geo = facadeBoxGeometry(tw, th, td, 10.4, 12.8)
      const mesh = new THREE.Mesh(geo, facadeMats[styleName])
      mesh.position.set(cx, bottom + th / 2, cz)
      mesh.receiveShadow = true
      scene.add(mesh)
      topY = bottom + th
      topW = tw; topD = td
      // ledge / cornice
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(tw + 0.3, 0.24, td + 0.3), ledgeMat)
      ledge.position.set(cx, topY + 0.02, cz)
      scene.add(ledge)
      // occasional vertical neon corner strips on glass towers
      if (facadeMats[styleName].metalness > 0.5 && lotRng() < 0.28) {
        const col = [0x3ee6ff, 0xff3d8a, 0xffb347, 0x9b6bff][Math.floor(lotRng() * 4)]
        const stripMat = new THREE.MeshBasicMaterial({ color: col, toneMapped: false })
        for (const sx of [-1, 1]) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(0.16, th - 1.2, 0.16), stripMat)
          strip.position.set(cx + sx * (tw / 2 - 0.05), bottom + th / 2, cz + td / 2 - 0.02 + 0.04)
          scene.add(strip)
        }
      }
      bottom = topY + 0.16
    }
    // Roof
    const roofSlab = new THREE.Mesh(facadeBoxGeometry(topW, 0.38, topD, 10, 10), roofMat)
    roofSlab.position.set(cx, topY + 0.3, cz)
    scene.add(roofSlab)
    const roofY = topY + 0.49

    // Collider for the full ground footprint
    world.colliders.push({ x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, h, kind: 'building' })
    world.buildings.push({ cx, cz, w, d, h, topY: roofY, style: styleName, bx, bz, lx, lz })

    // Storefront planes on the two street-facing outer faces
    const sfMat = storefrontMats[Math.floor(lotRng() * storefrontMats.length)]
    const sfH = 3.95
    const sfY = 0.14 + 2.12
    // +Z / -Z face
    {
      const faceZ = cz + lz * (podD / 2 + 0.02)
      const sf = new THREE.Mesh(new THREE.PlaneGeometry(w - 1.0, sfH), sfMat)
      sf.position.set(cx, sfY, faceZ)
      sf.rotation.y = lz > 0 ? 0 : Math.PI
      scene.add(sf)
      if (lotRng() < 0.66) {
        const awn = new THREE.Mesh(new THREE.BoxGeometry(w - 1.6, 0.14, 0.95), awnMats[Math.floor(lotRng() * awnMats.length)])
        awn.position.set(cx, 4.36, faceZ + lz * 0.5)
        awn.rotation.x = lz * 0.14
        scene.add(awn)
      }
    }
    // +X / -X face
    {
      const faceX = cx + lx * (podW / 2 + 0.02)
      const sf = new THREE.Mesh(new THREE.PlaneGeometry(d - 1.0, sfH), sfMat)
      sf.position.set(cx + lx * 0.02, sfY, cz)
      sf.rotation.y = (lx > 0 ? 1 : -1) * Math.PI / 2
      sf.position.x = faceX
      scene.add(sf)
      if (lotRng() < 0.5) {
        const awn = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, d - 1.6), awnMats[Math.floor(lotRng() * awnMats.length)])
        awn.position.set(faceX + lx * 0.5, 4.36, cz)
        awn.rotation.z = -lx * 0.14
        scene.add(awn)
      }
    }

    // Signs: blade signs on X faces + face-on signs on outer faces
    const wallX = cx + lx * (podW / 2)
    const wallZ = cz + lz * (podD / 2)
    const horizKeys = ['ramen', 'bar', 'pizza', 'arcade', 'noodle', 'pawn', 'liquor', 'tattoo', 'cinema', 'dojo', 'open']
    const vertKeys = ['hotel', 'club', 'motel', 'exchange', 'hotel']
    if (isHeroLot) {
      // Hand-placed signage on the landmark corner for the opening composition
      addSign('hotel', wallX - 0.95, 12.2, cz + 3.6, 0, 1.45, 5.1, true)
      addSign('ramen', cx - 1.2, 8.1, wallZ + 0.06, 0, 6.4, 3.2, false)
      addSign('bar', wallX - 0.06, 8.2, cz + 1.8, -Math.PI / 2, 5.6, 2.8, false)
      addSign('open', cx + 4.2, 7.8, wallZ + 0.07, 0, 2.3, 1.45, false)
    } else {
      const near = Math.abs(bx) <= 96 && Math.abs(bz) <= 96
      if (near && lotRng() < 0.62) {
        const kind = vertKeys[Math.floor(lotRng() * vertKeys.length)]
        const bladeH = 4.2 + lotRng() * 1.4
        addSign(kind, wallX + lx * 0.92, 7.0 + lotRng() * 4.5, cz + lz * (d / 2 - 1.15), 0, 1.3, bladeH, true)
      }
      if (near && lotRng() < 0.62) {
        const kind = horizKeys[Math.floor(lotRng() * horizKeys.length)]
        addSign(kind, cx + (lotRng() - 0.5) * 4.0, 6.3 + lotRng() * 4.2, wallZ + lz * 0.06, lz > 0 ? 0 : Math.PI, 5.4, 2.7, false)
      }
      if (lotRng() < 0.35) {
        const kind = horizKeys[Math.floor(lotRng() * horizKeys.length)]
        addSign(kind, wallX + lx * 0.06, 6.4 + lotRng() * 4.0, cz + (lotRng() - 0.5) * 4.0, lx > 0 ? Math.PI / 2 : -Math.PI / 2, 5.2, 2.6, false)
      }
    }

    // Rooftop AC units / vents
    const acCount = 1 + Math.floor(lotRng() * 3)
    for (let i = 0; i < acCount; i++) {
      if (topW < 5) break
      acList.push({
        x: cx + (lotRng() - 0.5) * (topW - 3.4), y: roofY + 0.6, z: cz + (lotRng() - 0.5) * (topD - 3.4),
        ry: lotRng() * 0.5, s: 0.8 + lotRng() * 0.8,
      })
    }
    // Antenna + red beacons on tall towers
    if (h > 54 || isHeroLot) {
      const ah = 7 + lotRng() * 9
      antennaList.push({ x: cx + (lotRng() - 0.5) * topW * 0.4, y: roofY, z: cz + (lotRng() - 0.5) * topD * 0.4, s: ah })
      beaconList.push({ x: cx, y: roofY + ah, z: cz, phase: lotRng() * 6.28 })
    }

    // Special landmark rooftop billboard (hero composition)
    if (isHeroLot) {
      addBillboard(0, cx - 0.8, roofY + 4.9, cz + 2.2, -0.34, 13.4, 6.7, roofY)
    }
    if (isFrontAhead && lx === -1 && lz === 1) {
      addBillboard(1, cx, roofY + 5.2, cz + 2.0, 0.1, 14.5, 7.2, roofY)
    }
    // Tall beacons & roof clutter for background
  }

  function addSign(kind, x, y, z, rotY, w, h, blade) {
    const g = new THREE.Group()
    g.position.set(x, y, z)
    g.rotation.y = rotY
    const mat = signMats[kind]
    if (mat) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
      g.add(plane)
      if (!blade) {
        const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, h + 0.14, 0.1), signBackMat)
        back.position.z = -0.07
        g.add(back)
      } else {
        // metal bracket arms reaching back to the wall
        for (const sy of [-h * 0.32, h * 0.32]) {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.08), metalDark)
          arm.position.set(0.0, sy, 0)
          g.add(arm)
        }
      }
      scene.add(g)
      world.signs.push({ x, y, z, kind })
    }
  }

  function addBillboard(kind, x, y, z, rotY, w, h, roofY) {
    const g = new THREE.Group()
    g.position.set(x, y, z)
    g.rotation.y = rotY
    const mat = new THREE.MeshBasicMaterial({ map: textures.billboards[kind], toneMapped: false, color: 0xffffff })
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
    g.add(panel)
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, h + 0.5, 0.28), signBackMat)
    frame.position.z = -0.18
    g.add(frame)
    // posts + spot bars
    for (const sx of [-w * 0.32, 0, w * 0.32]) {
      const postH = y - h / 2 - roofY + 0.3
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.42, postH + 0.6, 0.42), metalDark)
      post.position.set(sx, -(h / 2) + postH / 2 - 0.05, -0.35)
      g.add(post)
    }
    // lighting bar
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.12, 0.3), metalDark)
    bar.position.set(0, -h / 2 - 0.4, 0.9)
    g.add(bar)
    for (let i = 0; i < 5; i++) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.3), new THREE.MeshBasicMaterial({ color: 0xfff1c9, toneMapped: false }))
      lamp.position.set(-w * 0.36 + i * (w * 0.18), -h / 2 - 0.52, 0.95)
      g.add(lamp)
    }
    scene.add(g)
  }

  // ── Park ───────────────────────────────────────────────────────────────
  {
    const pc = CITY.parkCenter
    const grassMaps = {
      map: rep(textures.grass.map, 9, 9), normalMap: rep(textures.grass.normalMap, 9, 9),
    }
    const grassMat = new THREE.MeshStandardMaterial({ ...grassMaps, color: 0x9ba58c, roughness: 0.95, metalness: 0.0, envMapIntensity: 0.35 })
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(41.5, 41.5), grassMat)
    grass.rotation.x = -Math.PI / 2
    grass.position.set(pc.x, 0.151, pc.z)
    grass.receiveShadow = true
    scene.add(grass)
    // Paths (stone) forming a cross through the park
    const pathMat = new THREE.MeshStandardMaterial({
      map: rep(textures.stone.map, 1.2, 10), normalMap: rep(textures.stone.normalMap, 1.2, 10),
      color: 0xb9b1a3, roughness: 0.55, metalness: 0.05, envMapIntensity: 0.7,
    })
    const pathZ = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 41.5), pathMat)
    pathZ.rotation.x = -Math.PI / 2; pathZ.position.set(pc.x, 0.158, pc.z); pathZ.receiveShadow = true; scene.add(pathZ)
    const pathX = new THREE.Mesh(new THREE.PlaneGeometry(41.5, 4.2), pathMat)
    pathX.rotation.x = -Math.PI / 2; pathX.position.set(pc.x, 0.16, pc.z); pathX.receiveShadow = true; scene.add(pathX)
    // Central plaza disc
    const plazaMat = new THREE.MeshStandardMaterial({
      map: rep(textures.sidewalk.map, 3.2, 3.2), normalMap: rep(textures.sidewalk.normalMap, 3.2, 3.2), roughnessMap: rep(textures.sidewalk.roughnessMap, 3.2, 3.2),
      color: 0x8e8a84, roughness: 0.9, metalness: 0.1, envMapIntensity: 0.6,
    })
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(9.4, 56), plazaMat)
    plaza.rotation.x = -Math.PI / 2; plaza.position.set(pc.x, 0.168, pc.z); plaza.receiveShadow = true; scene.add(plaza)
    // Paving ring inlay
    const ringMat = new THREE.MeshStandardMaterial({ color: 0xcfc2a6, roughness: 0.45, metalness: 0.35, envMapIntensity: 1.0, emissive: 0x2a1d0d, emissiveIntensity: 0.3 })
    const ring = new THREE.Mesh(new THREE.RingGeometry(8.15, 8.45, 64), ringMat)
    ring.rotation.x = -Math.PI / 2; ring.position.set(pc.x, 0.172, pc.z); scene.add(ring)
    // Fountain basin
    const basinMat = new THREE.MeshStandardMaterial({ color: 0x33363c, roughness: 0.35, metalness: 0.55, envMapIntensity: 1.1 })
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.7, 0.62, 40), basinMat)
    basin.position.set(pc.x, 0.168 + 0.31, pc.z); basin.castShadow = true; basin.receiveShadow = true; scene.add(basin)
    const basinRim = new THREE.Mesh(new THREE.TorusGeometry(4.55, 0.18, 10, 48), ringMat)
    basinRim.rotation.x = Math.PI / 2; basinRim.position.set(pc.x, 0.8, pc.z); scene.add(basinRim)
    const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x0c2e3e, roughness: 0.06, metalness: 0.35, clearcoat: 1.0, envMapIntensity: 1.6, emissive: 0x0a4a60, emissiveIntensity: 0.35 })
    const water = new THREE.Mesh(new THREE.CircleGeometry(4.2, 48), waterMat)
    water.rotation.x = -Math.PI / 2; water.position.set(pc.x, 0.83, pc.z); scene.add(water)
    // Sculpture: polished obsidian knot with a glowing amber halo
    const bronzeMat = new THREE.MeshPhysicalMaterial({ color: 0x5b3a22, metalness: 0.92, roughness: 0.22, clearcoat: 0.4, envMapIntensity: 1.3 })
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.55, 1.35, 24), basinMat)
    pedestal.position.set(pc.x, 0.168 + 0.62 + 0.67, pc.z); pedestal.castShadow = true; scene.add(pedestal)
    const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(1.35, 0.27, 160, 18, 2, 3), bronzeMat)
    knot.position.set(pc.x, 4.45, pc.z); knot.scale.set(1, 1.35, 1); knot.castShadow = true; scene.add(knot)
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xffb347, toneMapped: false })
    const halo = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.045, 8, 80), haloMat)
    halo.rotation.x = Math.PI / 2.35; halo.position.set(pc.x, 4.55, pc.z); scene.add(halo)
    const halo2 = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.03, 8, 80), new THREE.MeshBasicMaterial({ color: 0x4fe8ff, toneMapped: false }))
    halo2.rotation.x = -Math.PI / 2.8; halo2.rotation.z = 0.5; halo2.position.set(pc.x, 4.55, pc.z); scene.add(halo2)
    world.park.knot = knot; world.park.halo = halo; world.park.halo2 = halo2; world.park.water = water
    world.colliders.push({ x0: pc.x - 4.8, x1: pc.x + 4.8, z0: pc.z - 4.8, z1: pc.z + 4.8, kind: 'fountain' })
    // Benches around the plaza
    const benchWood = new THREE.MeshStandardMaterial({ color: 0x4d2f1d, roughness: 0.72, metalness: 0.05, envMapIntensity: 0.5 })
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4
      const bx = pc.x + Math.cos(a) * 7.0, bz = pc.z + Math.sin(a) * 7.0
      const bench = new THREE.Group()
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.12, 0.62), benchWood); seat.position.y = 0.55; bench.add(seat)
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.55, 0.1), benchWood); back.position.set(0, 0.86, -0.28); back.rotation.x = -0.12; bench.add(back)
      for (const sx of [-0.9, 0.9]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.55, 0.55), metalDark); leg.position.set(sx, 0.28, 0); bench.add(leg)
      }
      bench.position.set(bx, 0.17, bz)
      bench.lookAt(pc.x, 0.17, pc.z)
      bench.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
      scene.add(bench)
    }
    // Decorative park path lamps (small warm bollards)
    for (const [ox, oz] of [[-2.9, -8], [2.9, -8], [-2.9, 8], [2.9, 8], [-8, -2.9], [8, -2.9], [-8, 2.9], [8, 2.9]]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.15, 10), metalDark)
      post.position.set(pc.x + ox, 0.17 + 0.575, pc.z + oz); scene.add(post)
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffc77a, toneMapped: false }))
      cap.position.set(pc.x + ox, 1.4, pc.z + oz); scene.add(cap)
      world.lampPositions.push({ x: pc.x + ox, y: 1.35, z: pc.z + oz, intensity: 9, distance: 9, color: 0xffc27a, small: true })
    }
  }

  // ── Street lamps (InstancedMesh) ─────────────────────────────────────
  // Geometry built in local space: post at origin, arm reaches toward +X over the road.
  const lampParts = []
  {
    const post = new THREE.CylinderGeometry(0.07, 0.11, 5.5, 10); transformGeometry(post, { pos: [0, 2.75, 0] }); lampParts.push(post)
    const base = new THREE.CylinderGeometry(0.16, 0.22, 0.65, 10); transformGeometry(base, { pos: [0, 0.325, 0] }); lampParts.push(base)
    const armA = tubeBetween(new THREE.Vector3(0, 5.35, 0), new THREE.Vector3(0.7, 5.75, 0), 0.06, 0.055, 8); lampParts.push(armA)
    const armB = tubeBetween(new THREE.Vector3(0.7, 5.75, 0), new THREE.Vector3(1.65, 5.62, 0), 0.055, 0.05, 8); lampParts.push(armB)
    const head = new THREE.BoxGeometry(0.72, 0.14, 0.34); transformGeometry(head, { pos: [1.62, 5.56, 0] }); lampParts.push(head)
    const lamps = []
    for (const bx of CITY.blockCenters) for (const bz of CITY.blockCenters) {
      lamps.push({ x: bx - 21.1, z: bz, rot: Math.PI, dir: [-1, 0] })
      lamps.push({ x: bx + 21.1, z: bz, rot: 0, dir: [1, 0] })
      lamps.push({ x: bx, z: bz - 21.1, rot: Math.PI / 2, dir: [0, -1] })
      lamps.push({ x: bx, z: bz + 21.1, rot: -Math.PI / 2, dir: [0, 1] })
    }
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x1b2028, roughness: 0.38, metalness: 0.9, envMapIntensity: 0.9 })
    const lampGeo = mergeGeometries(lampParts, false)
    const lampInst = new THREE.InstancedMesh(lampGeo, lampMat, lamps.length)
    const bulbGeo = new THREE.BoxGeometry(0.52, 0.06, 0.24)
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd7a3, toneMapped: false })
    const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, lamps.length)
    lamps.forEach((l, i) => {
      dummy.position.set(l.x, 0.14, l.z); dummy.rotation.set(0, l.rot, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix()
      lampInst.setMatrixAt(i, dummy.matrix)
      dummy.position.set(l.x + l.dir[0] * 1.62, 0.14 + 5.46, l.z + l.dir[1] * 1.62); dummy.rotation.set(0, l.rot, 0); dummy.updateMatrix()
      bulbInst.setMatrixAt(i, dummy.matrix)
      world.lampPositions.push({
        x: l.x + l.dir[0] * 1.62, y: 5.25, z: l.z + l.dir[1] * 1.62, intensity: 105, distance: 25, color: 0xffb56b,
      })
    })
    lampInst.castShadow = true
    lampInst.frustumCulled = false
    bulbInst.frustumCulled = false
    scene.add(lampInst, bulbInst)

    // Light pool decals on wet ground + light shafts (volumetric fog)
    const glowGeo = new THREE.PlaneGeometry(9, 9)
    glowGeo.rotateX(-Math.PI / 2)
    const glowMat = new THREE.MeshBasicMaterial({
      map: textures.glow, color: 0xffa85c, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    })
    const glows = new THREE.InstancedMesh(glowGeo, glowMat, lamps.length)
    lamps.forEach((l, i) => {
      const lx = l.x + l.dir[0] * 1.62, lz = l.z + l.dir[1] * 1.62
      dummy.position.set(lx, 0.032, lz); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix()
      glows.setMatrixAt(i, dummy.matrix)
    })
    glows.frustumCulled = false
    scene.add(glows)
    // Volumetric cones: instanced cone with procedural light falloff & noise
    const coneGeo = new THREE.ConeGeometry(2.9, 5.4, 18, 6, true)
    coneGeo.translate(0, -2.7, 0)
    const coneMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0xffa45a) } },
      vertexShader: /* glsl */`
        varying vec2 vUv; varying vec3 vWorld;
        void main(){ vUv = uv; vec4 w = modelMatrix * instanceMatrix * vec4(position,1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
      `,
      fragmentShader: /* glsl */`
        varying vec2 vUv; varying vec3 vWorld; uniform float uTime; uniform vec3 uColor;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y); }
        void main(){
          float edge = pow(abs(dot(normalize(vUv * 2.0 - 1.0), vec2(1.0,0.0))), 1.5);
          float vertical = smoothstep(0.0, 0.45, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
          float mist = 0.55 + 0.45 * noise(vec2(vWorld.x * 0.5 + uTime * 0.13, vWorld.z * 0.5 + vUv.y * 2.0));
          float a = vertical * (0.35 + 0.65 * (1.0 - edge)) * mist * 0.10;
          gl_FragColor = vec4(uColor * a * 2.0, a);
        }
      `,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
    })
    const cones = new THREE.InstancedMesh(coneGeo, coneMat, lamps.length)
    lamps.forEach((l, i) => {
      const lx = l.x + l.dir[0] * 1.62, lz = l.z + l.dir[1] * 1.62
      dummy.position.set(lx, 5.45, lz); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix()
      cones.setMatrixAt(i, dummy.matrix)
    })
    cones.frustumCulled = false
    cones.renderOrder = 5
    scene.add(cones)
    world.lampConeMat = coneMat
  }

  // ── Street props via GPU instancing ───────────────────────────────────
  // Bollards at every sidewalk corner
  {
    const bollardGeo = new THREE.CylinderGeometry(0.085, 0.11, 0.92, 10)
    bollardGeo.translate(0, 0.46, 0)
    const bollMat = new THREE.MeshStandardMaterial({ color: 0x20242b, roughness: 0.35, metalness: 0.92, envMapIntensity: 1.0 })
    const list = []
    for (const bx of CITY.blockCenters) for (const bz of CITY.blockCenters) {
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        for (let k = 0; k < 3; k++) {
          list.push({ x: bx + sx * (21.2 - k * 1.3), z: bz + sz * 20.2, h: 1 })
          list.push({ x: bx + sx * 20.2, z: bz + sz * (21.2 - k * 1.3), h: 1 })
        }
      }
    }
    const inst = new THREE.InstancedMesh(bollardGeo, bollMat, list.length)
    list.forEach((p, i) => { dummy.position.set(p.x, 0.14, p.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix) })
    inst.castShadow = true; inst.frustumCulled = false
    scene.add(inst)
  }
  // Trash cans / news boxes (instanced)
  {
    const canGeo = new THREE.CylinderGeometry(0.34, 0.3, 0.95, 12)
    canGeo.translate(0, 0.475, 0)
    const canMat = new THREE.MeshStandardMaterial({ color: 0x1c2a26, roughness: 0.55, metalness: 0.6, envMapIntensity: 0.8 })
    const list = []
    for (const bx of CITY.blockCenters) for (const bz of CITY.blockCenters) {
      list.push({ x: bx + 20.0, z: bz + 12.5, r: rng() * 3 })
      list.push({ x: bx - 12.5, z: bz - 20.0, r: rng() * 3 })
    }
    const inst = new THREE.InstancedMesh(canGeo, canMat, list.length)
    list.forEach((p, i) => { dummy.position.set(p.x, 0.14, p.z); dummy.rotation.set(0, p.r, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix) })
    inst.castShadow = true; inst.frustumCulled = false
    scene.add(inst)
  }
  // Rooftop AC units (instanced)
  {
    const acGeo = new THREE.BoxGeometry(1.7, 1.15, 1.25)
    const acMat = new THREE.MeshStandardMaterial({ color: 0x4b4f58, roughness: 0.55, metalness: 0.62, envMapIntensity: 0.8 })
    const inst = new THREE.InstancedMesh(acGeo, acMat, acList.length)
    acList.forEach((a, i) => { dummy.position.set(a.x, a.y, a.z); dummy.rotation.set(0, a.ry, 0); dummy.scale.set(a.s, a.s, a.s); dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix) })
    inst.frustumCulled = false
    scene.add(inst)
  }
  // Rooftop antennas and aircraft-warning beacons
  {
    const antGeo = new THREE.CylinderGeometry(0.06, 0.11, 1, 6)
    antGeo.translate(0, 0.5, 0)
    const antInst = new THREE.InstancedMesh(antGeo, metalDark, antennaList.length)
    antennaList.forEach((a, i) => { dummy.position.set(a.x, a.y, a.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, a.s, 1); dummy.updateMatrix(); antInst.setMatrixAt(i, dummy.matrix) })
    antInst.frustumCulled = false; scene.add(antInst)
    const beaconGeo = new THREE.SphereGeometry(0.24, 8, 6)
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3048, toneMapped: false })
    const beaconInst = new THREE.InstancedMesh(beaconGeo, beaconMat, beaconList.length)
    beaconList.forEach((b, i) => { dummy.position.set(b.x, b.y, b.z); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1); dummy.updateMatrix(); beaconInst.setMatrixAt(i, dummy.matrix) })
    beaconInst.frustumCulled = false; scene.add(beaconInst)
    world.beacons = { mesh: beaconInst, list: beaconList }
  }

  // ── Planter trees along the central avenue and park edge (Poisson-ish jitter) ──
  for (let z = 80; z > -140; z -= 25) {
    planterSpots.push({ x: 12.6, z: z + 2.5 })
    if (z < 55) planterSpots.push({ x: -12.6, z: z - 3.0 })
  }
  for (let x = -12.5; x > -52; x -= 22) planterSpots.push({ x: x, z: 12.4 })
  // A little random jitter so the rhythm feels organic
  planterSpots.forEach((p) => { p.x += (rng() - 0.5) * 0.8; p.z += (rng() - 0.5) * 0.8 })

  // ── Vegetation (L-system trees, instanced leaves, Poisson placement) ──
  const veg = buildVegetation(scene, textures, { parkCenter: CITY.parkCenter, parkHalf: 20.2, planterSpots })
  world.vegetation = veg
  world.trees = veg.trees
  world.leafParticleAnchors = veg.particleAnchors

  // Park trees are non-colliding for smooth traversal; fountain is collider.
  // Planter spots are close to sidewalks; player/car can brush past.

  // ── Distant skyline beyond the playable district ─────────────────────
  {
    const fr = mulberry32(5150)
    const n = 54
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (fr() - 0.5) * 0.08
      const radius = 192 + fr() * 125
      const cx = Math.cos(a) * radius, cz = Math.sin(a) * radius
      // keep the main north corridor visually powerful with a few tall towers
      const w = 22 + fr() * 22, d = 22 + fr() * 22
      let h = 42 + fr() * 70
      if (Math.abs(cx) < 120 && cz < -170) h = 80 + fr() * 80
      const style = ['glassBlue', 'glassTeal', 'glassViolet', 'modernDark', 'glassBlue', 'decoGrey'][Math.floor(fr() * 6)]
      const m = new THREE.Mesh(facadeBoxGeometry(w, h, d, 10.4, 12.8), facadeMats[style])
      m.position.set(cx, h / 2, cz)
      scene.add(m)
      if (h > 65) {
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.32, 18 + fr() * 14, 6), metalDark)
        ant.position.set(cx, h + 10, cz); scene.add(ant)
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a42, toneMapped: false }))
        b.position.set(cx, h + 22 + fr() * 5, cz); scene.add(b)
      }
    }
    // Concrete barricades closing the playable road ends
    const barGeo = new THREE.BoxGeometry(18.6, 0.95, 0.65)
    const barMat = new THREE.MeshStandardMaterial({ color: 0x8e8b83, roughness: 0.82, metalness: 0.05 })
    for (const side of [-1, 1]) {
      for (const c of [-128, -64, 0, 64, 128]) {
        for (let k = 0; k < 2; k++) {
          const b1 = new THREE.Mesh(barGeo, barMat); b1.position.set(side * 158.5 - side * k * 1.0, 0.5, c + (k ? 3 : 0)); b1.rotation.y = Math.PI / 2; scene.add(b1)
          const b2 = new THREE.Mesh(barGeo, barMat); b2.position.set(c + (k ? 3 : 0), 0.5, side * 158.5 - side * k * 1.0); b2.rotation.y = 0; scene.add(b2)
        }
      }
    }
  }

  // ── Pooled dynamic point lights (assigned to nearest lamps) ──────────
  const poolLights = []
  for (let i = 0; i < q.lightCount; i++) {
    const l = new THREE.PointLight(0xffb56b, 0, 26, 2)
    l.castShadow = false
    scene.add(l)
    poolLights.push(l)
  }
  // A couple of fixed colored neon fill lights for the opening composition
  const neonFill = []
  const addNeonFill = (color, x, y, z, intensity, dist) => {
    const l = new THREE.PointLight(color, intensity, dist, 2)
    l.position.set(x, y, z); scene.add(l); neonFill.push(l)
  }
  addNeonFill(0xff3d7a, 12.5, 11, -22, 55, 28)
  addNeonFill(0x33e6ff, 18.5, 7.5, -21, 38, 24)
  addNeonFill(0xffb347, -32, 5.5, -32, 50, 24)

  // ── Dynamic lighting, sky, fog update ────────────────────────────────
  let lampTimer = 0
  const sortedLamps = []
  scene.fog.color.copy(fogColor)

  function update(dt, t, focus) {
    skyUniforms.uTime.value = t
    reflector.material.uniforms.uTime.value = t
    if (world.lampConeMat) world.lampConeMat.uniforms.uTime.value = t
    if (world.beacons) {
      // pulsing red beacons
      const m = 0.55 + 0.45 * Math.sin(t * 2.4)
      world.beacons.mesh.material.color.setRGB(1.0 * m, 0.12 * m, 0.18 * m)
    }
    // keep sky centered on camera & sun shadow around focus
    sky.position.copy(focus.cameraPos)
    moon.position.set(focus.x + 34, 58, focus.z + 26)
    moon.target.position.set(focus.x, 0, focus.z)
    moon.target.updateMatrixWorld()
    // park sculpture animation
    if (world.park.knot) {
      world.park.knot.rotation.y = t * 0.16
      world.park.knot.rotation.z = Math.sin(t * 0.25) * 0.08
      world.park.halo.rotation.z = t * 0.23
      world.park.halo2.rotation.z = -t * 0.3
      world.park.halo.position.y = 4.55 + Math.sin(t * 0.7) * 0.08
    }
    // Assign pooled point lights to the nearest street lamps
    lampTimer -= dt
    if (lampTimer <= 0) {
      lampTimer = 0.35
      sortedLamps.length = 0
      for (const lp of world.lampPositions) {
        if (lp.small) { sortedLamps.push(lp); continue }
        const dx = lp.x - focus.x, dz = lp.z - focus.z
        lp._d = dx * dx + dz * dz
        sortedLamps.push(lp)
      }
      sortedLamps.sort((a, b) => (a._d ?? 0) - (b._d ?? 0))
      poolLights.forEach((l, i) => {
        const target = sortedLamps[i]
        if (!target || (target._d ?? 0) > 60 * 60) { l.intensity = 0; return }
        l.position.set(target.x, target.y, target.z)
        l.color.setHex(target.color)
        l.intensity = target.intensity
        l.distance = target.distance
      })
    }
  }

  return {
    ...world,
    update,
    moon, hemi, sky,
    fogColor,
    setWetness(v) { reflector.material.uniforms.uWetness.value = v },
    setQuality(nq) {
      if (nq.reflectionSize) {
        reflector.getRenderTarget().setSize(nq.reflectionSize, nq.reflectionSize)
      }
      if (nq.shadowSize) {
        moon.shadow.mapSize.set(nq.shadowSize, nq.shadowSize)
        if (moon.shadow.map) { moon.shadow.map.dispose(); moon.shadow.map = null }
      }
      if (nq.envIntensity) scene.environmentIntensity = nq.envIntensity
    },
  }
}
