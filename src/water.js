import * as THREE from 'three';

/* ================================================================== */
/*  PLANAR REFLECTION POND                                             */
/*  A mirrored virtual camera renders the scene into a render target   */
/*  clipped to the water plane; the pond shader samples that image     */
/*  projectively through animated ripple normals with Fresnel, sun     */
/*  glitter and wet-edge blending.                                     */
/* ================================================================== */

const _camPos = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _size = new THREE.Vector2();
const _frustum = new THREE.Frustum();
const _projScreen = new THREE.Matrix4();
const _sphere = new THREE.Sphere();

export class PlanarReflection {
  constructor(planeY, resolutionScale = 0.55) {
    this.planeY = planeY;
    this.scale = resolutionScale;
    this.rt = new THREE.WebGLRenderTarget(512, 512, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.rt.texture.name = 'planar_reflection';
    this.textureMatrix = new THREE.Matrix4();
    this.virtualCamera = new THREE.PerspectiveCamera();
    this.clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY + 0.02);
    this._w = 0; this._h = 0;
  }

  resize(drawW, drawH) {
    const w = Math.max(192, Math.floor(drawW * this.scale));
    const h = Math.max(128, Math.floor(drawH * this.scale));
    if (w === this._w && h === this._h) return;
    this._w = w; this._h = h;
    this.rt.setSize(w, h);
  }

  /** Renders the mirrored scene. Returns true when the pass actually ran. */
  render(renderer, scene, camera, hidden = []) {
    camera.updateMatrixWorld();
    const py = this.planeY;
    _camPos.setFromMatrixPosition(camera.matrixWorld);
    _fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    _up.set(0, 1, 0).applyQuaternion(camera.quaternion);

    const vc = this.virtualCamera;
    vc.position.set(_camPos.x, 2 * py - _camPos.y, _camPos.z);
    vc.up.set(_up.x, -_up.y, _up.z);
    vc.lookAt(_camPos.x + _fwd.x, 2 * py - (_camPos.y + _fwd.y), _camPos.z + _fwd.z);
    vc.near = camera.near; vc.far = camera.far;
    vc.fov = camera.fov; vc.aspect = camera.aspect;
    vc.updateProjectionMatrix();
    vc.updateMatrixWorld(true);
    vc.matrixWorldInverse.copy(vc.matrixWorld).invert();

    // world position → projective texture coordinates
    this.textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    this.textureMatrix.multiply(vc.projectionMatrix);
    this.textureMatrix.multiply(vc.matrixWorldInverse);

    renderer.getDrawingBufferSize(_size);
    this.resize(_size.x, _size.y);

    const prevRT = renderer.getRenderTarget();
    const prevClip = renderer.clippingPlanes;
    const prevXr = renderer.xr.enabled;
    const prevVis = hidden.map((o) => o.visible);
    for (const o of hidden) o.visible = false;

    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false; // reuse this frame's main-pass shadow map
    renderer.clippingPlanes = [this.clipPlane];
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, vc);
    renderer.setRenderTarget(prevRT);
    renderer.clippingPlanes = prevClip;
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    renderer.xr.enabled = prevXr;
    hidden.forEach((o, i) => { o.visible = prevVis[i]; });
    return true;
  }
}

const POND_VERT = /* glsl */`
  uniform mat4 uTextureMatrix;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec4 vReflectCoord;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vReflectCoord = uTextureMatrix * wp;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const POND_FRAG = /* glsl */`
  precision highp float;
  uniform sampler2D tReflection;
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uFogColor;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec4 vReflectCoord;

  float hash21(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float waveH(vec2 p, float t) {
    float h = sin(p.x * 1.9 + t * 0.85 + sin(p.y * 0.9 - t * 0.3) * 1.4) * 0.5;
    h += sin(p.y * 2.6 - t * 1.15 + sin(p.x * 1.2 + t * 0.35) * 1.2) * 0.32;
    h += (vnoise(p * 2.1 + vec2(t * 0.20, -t * 0.16)) - 0.5) * 1.7;
    h += (vnoise(p * 5.2 - vec2(t * 0.29, t * 0.18)) - 0.5) * 0.55;
    return h;
  }
  void main() {
    vec2 p = vWorldPos.xz;
    float e = 0.07;
    float h0 = waveH(p, uTime);
    float hx = waveH(p + vec2(e, 0.0), uTime);
    float hz = waveH(p + vec2(0.0, e), uTime);
    vec3 N = normalize(vec3(-(hx - h0) / e * 0.055, 1.0, -(hz - h0) / e * 0.055));
    vec3 V = normalize(cameraPosition - vWorldPos);
    float facing = max(dot(N, V), 0.0);
    float fres = 0.035 + 0.965 * pow(1.0 - facing, 4.2);

    vec2 ruv = vReflectCoord.xy / max(vReflectCoord.w, 0.0001);
    ruv += N.xz * 0.055;
    ruv = clamp(ruv, vec2(0.003), vec2(0.997));
    vec3 refl = texture2D(tReflection, ruv).rgb;
    // tiny secondary sample softens ripple aliasing
    vec3 refl2 = texture2D(tReflection, clamp(ruv + N.xz * 0.012, vec2(0.003), vec2(0.997))).rgb;
    refl = mix(refl, refl2, 0.35);

    vec3 col = mix(uDeepColor, refl * 0.94, clamp(fres * 1.4, 0.0, 0.96));
    // internal scattering glow near the rim so the water reads as depth
    col += uShallowColor * (0.12 + 0.12 * h0) * (1.0 - fres);

    // sun glitter
    vec3 sunD = normalize(uSunDir);
    vec3 H = normalize(V + sunD);
    float nh = max(dot(N, H), 0.0);
    float spec = pow(nh, 480.0) * 2.4 + pow(nh, 64.0) * 0.10;
    col += uSunColor * spec;

    // radial wet rim + faint scum line
    float r = length(vUv - 0.5) * 2.0;
    float edge = smoothstep(0.80, 0.985, r);
    col = mix(col, uShallowColor * (0.5 + 0.2 * h0), edge * 0.42);
    col = mix(col, uFogColor * 0.9, smoothstep(0.55, 1.0, r) * 0.10);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createPond(scene, { x, z, radius, y = 0.16, sunDir, sunColor = 0xffb066, deepColor = 0x08161a, shallowColor = 0x1d3a3a, fogColor = 0xc28c6e, reflectionScale = 0.55, throttle = 1 }) {
  const reflection = new PlanarReflection(y, reflectionScale);
  const mat = new THREE.ShaderMaterial({
    vertexShader: POND_VERT,
    fragmentShader: POND_FRAG,
    uniforms: {
      tReflection: { value: reflection.rt.texture },
      uTextureMatrix: { value: reflection.textureMatrix },
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone().normalize() },
      uSunColor: { value: new THREE.Color(sunColor) },
      uDeepColor: { value: new THREE.Color(deepColor) },
      uShallowColor: { value: new THREE.Color(shallowColor) },
      uFogColor: { value: new THREE.Color(fogColor) },
    },
    fog: false,
  });
  const geo = new THREE.CircleGeometry(radius, 72);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.name = 'planar_reflection_pond';
  mesh.receiveShadow = false;
  mesh.castShadow = false;
  scene.add(mesh);

  _sphere.center.set(x, y, z);
  _sphere.radius = radius + 0.4;
  let frame = 0, rendered = 0;

  return {
    mesh, mat, reflection, x, z, radius, y,
    get renders() { return rendered; },
    update(dt, time, camera, renderer, scene) {
      mat.uniforms.uTime.value = time;
      if (!camera || !renderer || !scene) return;
      frame++;
      if (throttle > 1 && frame % throttle !== 0) return;
      // only pay for the reflection pass when the pond can be on screen
      camera.updateMatrixWorld();
      _projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      _frustum.setFromProjectionMatrix(_projScreen);
      if (!_frustum.intersectsSphere(_sphere)) return;
      reflection.render(renderer, scene, camera, [mesh]);
      rendered++;
    },
  };
}
