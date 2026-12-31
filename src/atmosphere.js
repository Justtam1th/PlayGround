import * as THREE from 'three';

/* ================================================================== */
/*  ATMOSPHERE: HEIGHT FOG + VOLUMETRIC LIGHT + GROUND MIST            */
/*                                                                     */
/*  1. Height fog is patched into three's global fog shader chunks so   */
/*     every standard material in the scene receives analytic           */
/*     exponential height fog with sun in-scattering.                   */
/*  2. Volumetric lantern/brazier cones + sun shafts are additive       */
/*     noise-shaded volumes.                                            */
/*  3. Soft noise-driven mist banks drift through the town and court.   */
/* ================================================================== */

export const HEIGHT_FOG = {
  baseY: 0.0,
  falloff: 0.06,       // density falls e-fold every ~17 m of altitude
  density: 0.0048,     // optical density at base level
  sunDir: new THREE.Vector3(-0.52, 0.285, -0.80).normalize(),
  sunColor: [1.0, 0.56, 0.30],
  color: 0xc28c6e,
};

let installed = false;

/** Replace three's built-in fog chunks with analytic exponential height fog. */
export function installHeightFog() {
  if (installed) return;
  installed = true;
  const cfg = HEIGHT_FOG;
  const sd = cfg.sunDir.clone().normalize();
  const sunColor = `vec3(${cfg.sunColor.map((v) => v.toFixed(3)).join(', ')})`;

  THREE.ShaderChunk.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorldPos;
#endif`;

  THREE.ShaderChunk.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vec4 fogWP = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    fogWP = instanceMatrix * fogWP;
  #endif
  fogWP = modelMatrix * fogWP;
  vFogWorldPos = fogWP.xyz;
#endif`;

  THREE.ShaderChunk.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorldPos;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;

  THREE.ShaderChunk.fog_fragment = /* glsl */`
#ifdef USE_FOG
  vec3 kfRay = vFogWorldPos - cameraPosition;
  float kfDist = length(kfRay);
  float kfY0 = max(cameraPosition.y - (${cfg.baseY.toFixed(2)}), -6.0);
  float kfY1 = max(vFogWorldPos.y - (${cfg.baseY.toFixed(2)}), -6.0);
  float kfDy = kfY1 - kfY0;
  float kfK = ${cfg.falloff.toFixed(4)};
  float kfAvg = abs(kfDy) > 0.02 ? (exp(-kfK * kfY0) - exp(-kfK * kfY1)) / (kfK * kfDy) : exp(-kfK * kfY0);
  #ifdef FOG_EXP2
    float kfOptical = fogDensity * kfDist * kfAvg;
  #else
    float kfOptical = smoothstep(fogNear, fogFar, kfDist) * kfDist * 0.02 * kfAvg;
  #endif
  // slow rolling mist banding breaks up the analytic gradient
  float kfBand = 0.86 + 0.14 * sin(vFogWorldPos.x * 0.11 + vFogWorldPos.z * 0.085) * sin(vFogWorldPos.z * 0.07 - vFogWorldPos.x * 0.045 + 1.3);
  float kfFactor = clamp(1.0 - exp(-kfOptical * kfBand), 0.0, 0.94);
  vec3 kfSunDir = normalize(vec3(${sd.x.toFixed(4)}, ${sd.y.toFixed(4)}, ${sd.z.toFixed(4)}));
  vec3 kfView = kfRay / max(kfDist, 0.0001);
  float kfSun = pow(max(dot(kfView, kfSunDir), 0.0), 5.0);
  float kfHeightMix = smoothstep(16.0, 2.0, vFogWorldPos.y);
  vec3 kfTint = mix(fogColor, fogColor * 0.72 + ${sunColor} * 0.34, clamp(kfSun * 0.85 + kfHeightMix * 0.18, 0.0, 1.0));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, kfTint, kfFactor);
#endif`;
}

/* ------------------------------------------------------------------ */
/*  Shared GLSL noise                                                  */
/* ------------------------------------------------------------------ */
const NOISE_GLSL = /* glsl */`
  float ahash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float anoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(ahash(i), ahash(i+vec2(1.0,0.0)), f.x), mix(ahash(i+vec2(0.0,1.0)), ahash(i+vec2(1.0,1.0)), f.x), f.y); }
  float afbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * anoise(p); p = p * 2.03 + 11.7; a *= 0.5; } return v; }
`;

/* ------------------------------------------------------------------ */
/*  Volumetric light cones (lanterns / braziers)                       */
/* ------------------------------------------------------------------ */
const CONE_VERT = /* glsl */`
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const CONE_FRAG = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uSeed;
  ${NOISE_GLSL}
  void main() {
    // vUv.y = 1 at the top (source), 0 at the wide bottom of the cone
    float h = 1.0 - vUv.y;
    float fall = exp(-h * 3.2) * smoothstep(1.0, 0.86, h);
    float facing = pow(abs(dot(normalize(vNormalW), normalize(vViewDir))), 1.35);
    float n = afbm(vec2(vUv.x * 7.0 + uSeed, vUv.y * 2.4 - uTime * 0.22));
    float dust = 0.62 + 0.38 * n;
    float a = fall * (0.3 + 0.7 * facing) * dust * uIntensity;
    gl_FragColor = vec4(uColor * a, a);
  }
`;

export function buildVolumetricShafts(scene, timeUniform, lights = []) {
  const group = new THREE.Group();
  group.name = 'volumetric_light';
  const coneGeo = new THREE.CylinderGeometry(0.16, 1, 1, 18, 6, true);
  coneGeo.translate(0, -0.5, 0); // top at y=0, widens downward

  const addCone = (x, y, z, radius, height, color, intensity, seed = 0) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: CONE_VERT, fragmentShader: CONE_FRAG,
      uniforms: {
        uTime: timeUniform,
        uColor: { value: new THREE.Color(color) },
        uIntensity: { value: intensity },
        uSeed: { value: seed },
      },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide, fog: false,
    });
    const mesh = new THREE.Mesh(coneGeo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(radius, height, radius);
    mesh.renderOrder = 7;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  };

  for (const l of lights) addCone(l.x, l.y, l.z, l.r ?? 2.2, l.h ?? 5.2, l.color ?? 0xff9a4a, l.i ?? 0.5, l.seed ?? 0);

  // ---- sun shafts slanting through the hilltop grove & town ---------
  const sunDir = HEIGHT_FOG.sunDir.clone().normalize();
  const shaftVert = /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `;
  const shaftFrag = /* glsl */`
    precision highp float;
    varying vec2 vUv;
    uniform float uTime;
    uniform float uStrength;
    uniform float uSeed;
    uniform vec3 uColor;
    ${NOISE_GLSL}
    void main() {
      float along = smoothstep(0.0, 0.26, vUv.y) * smoothstep(1.0, 0.62, vUv.y);
      float edge = smoothstep(0.0, 0.34, vUv.x) * smoothstep(1.0, 0.66, vUv.x);
      float streak = afbm(vec2(vUv.x * 5.0 + uSeed, vUv.y * 1.7 - uTime * 0.06));
      float fine = 0.75 + 0.25 * sin(vUv.x * 21.0 + uSeed * 3.1 + uTime * 0.2);
      float a = along * edge * (0.35 + 0.65 * streak) * fine * uStrength;
      gl_FragColor = vec4(uColor * a, a);
    }
  `;
  const shaftGeo = new THREE.PlaneGeometry(1, 1, 1, 4);
  const sunShafts = [];
  const addSunShaft = (x, y, z, w, len, strength, seed) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: shaftVert, fragmentShader: shaftFrag,
      uniforms: {
        uTime: timeUniform,
        uStrength: { value: strength },
        uSeed: { value: seed },
        uColor: { value: new THREE.Color(1.0, 0.62, 0.34) },
      },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide, fog: false,
    });
    // crossed pair gives the shaft volume from any viewing angle
    for (let k = 0; k < 2; k++) {
      const m = new THREE.Mesh(shaftGeo, mat);
      m.position.set(x, y, z).addScaledVector(sunDir, len * 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sunDir);
      m.rotateY(k * Math.PI * 0.5);
      m.scale.set(w, len, 1);
      m.renderOrder = 6;
      m.frustumCulled = false;
      group.add(m);
      sunShafts.push({ mesh: m, base: strength });
    }
  };
  // hilltop grove (around spawn), mid-path torii, and the courtyard
  addSunShaft(-6.5, 17.5, 86, 3.2, 20, 0.42, 1.0);
  addSunShaft(7.8, 16.5, 82, 2.6, 18, 0.36, 2.3);
  addSunShaft(-1.5, 13.0, 72, 3.6, 19, 0.40, 3.1);
  addSunShaft(4.5, 9.5, 58, 2.8, 17, 0.33, 4.7);
  addSunShaft(-3.5, 6.6, 42, 3.0, 16, 0.34, 5.9);
  addSunShaft(6.5, 3.2, 24, 3.2, 15, 0.30, 6.4);
  addSunShaft(-7.5, 5.6, -12, 3.4, 15, 0.28, 7.2);
  addSunShaft(8.0, 5.2, -34, 3.2, 15, 0.28, 8.8);
  addSunShaft(-11.0, 6.0, -62, 3.8, 16, 0.32, 9.5);
  addSunShaft(3.0, 5.6, -76, 3.4, 17, 0.30, 10.6);

  scene.add(group);
  return {
    group, sunShafts,
    update(time) {
      for (const s of sunShafts) {
        s.mesh.material.uniforms.uStrength.value = s.base * (0.82 + 0.18 * Math.sin(time * 0.6 + s.base * 37.0));
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/*  Drifting ground mist banks                                         */
/* ------------------------------------------------------------------ */
const MIST_VERT = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const MIST_FRAG = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform vec2 uSeed;
  uniform vec3 uColor;
  uniform vec3 uSunColor;
  uniform float uOpacity;
  ${NOISE_GLSL}
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float radial = smoothstep(1.0, 0.15, length(p * vec2(0.82, 1.35)));
    vec2 q = vec2(vUv.x * 2.6 + uSeed.x + uTime * 0.024, vUv.y * 1.6 + uSeed.y - uTime * 0.014);
    float n = afbm(q + afbm(q * 1.7 + uTime * 0.02) * 0.8);
    float a = radial * smoothstep(0.34, 0.78, n) * uOpacity;
    vec3 col = mix(uColor, uSunColor, smoothstep(0.3, 0.9, vUv.y) * 0.45);
    gl_FragColor = vec4(col, a);
  }
`;

export function buildMistBanks(scene, timeUniform) {
  const group = new THREE.Group();
  group.name = 'ground_mist';
  const geo = new THREE.PlaneGeometry(1, 1, 1, 1);
  const spots = [
    [-20, 0.4, -62, 20, 4.6, 0.30], [19, 0.5, -70, 22, 5.0, 0.30], [0, 0.6, -60, 24, 4.2, 0.26],
    [-4, 0.5, -30, 18, 3.8, 0.20], [5, 0.6, -8, 16, 3.6, 0.18],
    [0, 1.2, 70, 18, 4.4, 0.20], [-8, 2.4, 52, 16, 4.0, 0.16],
  ];
  spots.forEach(([x, y, z, w, h, op], i) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: MIST_VERT, fragmentShader: MIST_FRAG,
      uniforms: {
        uTime: timeUniform,
        uSeed: { value: new THREE.Vector2(i * 7.13, i * 3.71) },
        uColor: { value: new THREE.Color(0.66, 0.55, 0.50) },
        uSunColor: { value: new THREE.Color(1.10, 0.78, 0.56) },
        uOpacity: { value: op },
      },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    for (let k = 0; k < 2; k++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y + h * 0.5, z);
      m.rotation.y = k * Math.PI * 0.5 + i * 0.7;
      m.scale.set(w, h, 1);
      m.renderOrder = 3;
      m.frustumCulled = false;
      group.add(m);
    }
  });
  scene.add(group);
  return { group };
}
