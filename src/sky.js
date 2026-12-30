import * as THREE from 'three';

/* ================================================================== */
/*  ATMOSPHERIC SCATTERING SKY                                         */
/*  Physically-inspired single-scattering look (Rayleigh + Mie phase   */
/*  functions, horizon extinction, sun disc, altitude gradient) with   */
/*  layered fbm cirrus clouds lit by the low sun.                      */
/* ================================================================== */
const SKY_VERT = /* glsl */`
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const SKY_FRAG = /* glsl */`
  precision highp float;
  varying vec3 vDir;
  uniform vec3 uSunDir;
  uniform float uTime;
  uniform float uClouds;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = rot * p * 2.03 + 11.7; a *= 0.5; }
    return v;
  }

  void main() {
    vec3 dir = normalize(vDir);
    vec3 sun = normalize(uSunDir);
    float h = dir.y;
    float mu = max(dot(dir, sun), 0.0);

    // ---- Rayleigh / Mie phase terms --------------------------------
    float rayleighPhase = 0.0596831 * (1.0 + pow(mu, 2.0));
    float g = 0.76;
    float miePhase = (1.0 - g * g) / (12.566 * pow(1.0 + g * g - 2.0 * g * mu, 1.5));

    // optical depth proxies for a grazing sunset ray
    float zenith = smoothstep(-0.04, 0.85, h);
    float sunHeight = clamp(sun.y * 2.6, 0.0, 1.0);
    vec3 betaR = vec3(0.19, 0.46, 1.08);
    vec3 betaM = vec3(0.62, 0.44, 0.28);

    // azimuthal warmth around the sun
    vec2 dh = normalize(dir.xz + vec2(1e-5));
    vec2 sh = normalize(sun.xz + vec2(1e-5));
    float az = 0.5 + 0.5 * dot(dh, sh);
    float sunSide = pow(az, 2.6);

    // zenith to horizon gradient
    vec3 zenithCol = vec3(0.035, 0.10, 0.29);
    vec3 midCol = mix(vec3(0.16, 0.27, 0.52), vec3(0.42, 0.40, 0.56), sunSide);
    vec3 horizonCol = mix(vec3(0.52, 0.33, 0.34), vec3(1.72, 0.64, 0.24), pow(sunSide, 1.3));

    vec3 col = mix(horizonCol, midCol, smoothstep(0.0, 0.20, h));
    col = mix(col, zenithCol, smoothstep(0.10, 0.72, h));

    // single scattering glow -> Mie halo around the sun
    float mieGlow = miePhase * 0.9 + pow(mu, 14.0) * 0.55 + pow(mu, 90.0) * 1.6;
    col += vec3(1.25, 0.55, 0.20) * mieGlow * (0.35 + 0.65 * (1.0 - zenith)) * (0.6 + 0.4 * sunHeight);
    // broad Rayleigh blue scattering high in the sky
    col += vec3(0.07, 0.14, 0.30) * rayleighPhase * zenith * 5.0;

    // hot band on the horizon
    col += vec3(1.5, 0.55, 0.17) * exp(-abs(h) * 22.0) * (0.22 + 1.15 * pow(sunSide, 1.6));

    // ---- sun disc (HDR so bloom catches it) ------------------------
    float disc = smoothstep(0.99962, 0.99986, dot(dir, sun));
    col += vec3(22.0, 11.0, 4.2) * disc;
    col += vec3(3.0, 1.3, 0.45) * smoothstep(0.9992, 0.9997, dot(dir, sun)) * 0.55;

    // ---- cirrus / altocumulus layer --------------------------------
    if (h > -0.02 && uClouds > 0.001) {
      vec2 cuv = dir.xz / (max(h, 0.0) + 0.16);
      cuv = cuv * 0.62 + vec2(uTime * 0.0055, uTime * 0.0012);
      float warp = fbm(cuv * 1.15 + 3.7);
      float cloud = fbm(cuv * 1.55 + warp * 1.3);
      float wisps = fbm(cuv * 4.2 - warp * 0.9 + 8.1);
      float cover = smoothstep(0.50, 0.80, cloud * 0.82 + wisps * 0.28);
      cover *= smoothstep(-0.02, 0.12, h) * (1.0 - smoothstep(0.72, 1.0, h) * 0.45);
      cover *= uClouds;

      // light the cloud from the sun side; warm undersides, cool violet tops
      float lightAmt = pow(max(mu, 0.0), 2.2);
      float thickness = smoothstep(0.46, 0.86, cloud + wisps * 0.32);
      vec3 litCol = mix(vec3(0.56, 0.35, 0.46), vec3(2.2, 0.94, 0.42), lightAmt);
      vec3 darkCol = vec3(0.13, 0.12, 0.24);
      vec3 cloudCol = mix(litCol, darkCol, thickness * 0.72);
      // silver lining near the sun
      cloudCol += vec3(2.4, 1.2, 0.55) * pow(mu, 9.0) * (1.0 - thickness) * 0.9;
      // fade the far horizon
      cloudCol = mix(cloudCol, horizonCol, smoothstep(0.16, 0.0, h) * 0.75);
      col = mix(col, cloudCol, clamp(cover, 0.0, 1.0) * 0.88);
    }

    // haze below horizon so terrain fades into warm dust
    col = mix(col, vec3(0.36, 0.26, 0.23), smoothstep(0.01, -0.22, h));

    // subtle filmic dither to avoid banding
    float dither = (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
    gl_FragColor = vec4(col + dither, 1.0);
  }
`;

export function createSky(scene, renderer, sunDir) {
  const uniforms = {
    uSunDir: { value: sunDir.clone() },
    uTime: { value: 0 },
    uClouds: { value: 1.0 },
  };
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms,
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 32), skyMat);
  sky.name = 'atmosphere';
  sky.renderOrder = -1000;
  sky.frustumCulled = false;
  scene.add(sky);

  // Generate a small HDR environment from the very same sky for PBR reflections.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 20), skyMat);
  envScene.add(envSky);
  const sunMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 6, 2) });
  const sunBall = new THREE.Mesh(new THREE.SphereGeometry(2.0, 16, 10), sunMat);
  sunBall.position.copy(sunDir).multiplyScalar(30);
  envScene.add(sunBall);
  const warmFill = new THREE.Mesh(new THREE.SphereGeometry(25, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.18, 0.11, 0.07), side: THREE.BackSide }));
  warmFill.position.y = -9;
  envScene.add(warmFill);
  const envRT = pmrem.fromScene(envScene, 0.025, 0.1, 100);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.72;
  pmrem.dispose();
  envSky.geometry.dispose();
  return { sky, uniforms, materials: [skyMat] };
}

export function createLighting(scene, sunDir) {
  const hemi = new THREE.HemisphereLight(0x9db7e8, 0x5b3f2c, 0.95);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffc58a, 3.4);
  sun.position.copy(sunDir).multiplyScalar(95);
  sun.target.position.set(0, 0, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 260;
  sun.shadow.camera.left = -62; sun.shadow.camera.right = 62;
  sun.shadow.camera.top = 62; sun.shadow.camera.bottom = -62;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.045;
  scene.add(sun, sun.target);

  // cool sky bounce from the opposite side, no shadows
  const rim = new THREE.DirectionalLight(0x6f8ee0, 0.55);
  rim.position.set(-sunDir.x * 60, 30, -sunDir.z * 60);
  rim.target.position.set(0, 0, 20);
  scene.add(rim, rim.target);

  return { hemi, sun, rim, shadowSize: 62 };
}
