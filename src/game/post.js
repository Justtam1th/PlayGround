import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js'

// Final cinematic pass: radial speed/motion blur, chromatic aberration, film grain, vignette and damage tint.
const CinematicShader = {
  name: 'CinematicGrade',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uBlur: { value: 0.0 },
    uChroma: { value: 0.0009 },
    uDamage: { value: 0.0 },
    uVignette: { value: 0.85 },
    uGrain: { value: 0.045 },
    uSaturation: { value: 1.08 },
    uFlash: { value: 0.0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime, uBlur, uChroma, uDamage, uVignette, uGrain, uSaturation, uFlash;
    varying vec2 vUv;

    float hash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    void main() {
      vec2 dir = vUv - vec2(0.5);
      float r2 = dot(dir, dir);
      float r = sqrt(r2);

      // Radial motion blur (accelerating forward / camera whip)
      vec3 col = vec3(0.0);
      float total = 0.0;
      const int TAPS = 5;
      for (int i = 0; i < TAPS; i++) {
        float t = float(i) / float(TAPS - 1) - 0.5;
        float w = 1.0 - abs(t) * 0.65;
        vec2 uv = vUv - dir * t * uBlur * (0.35 + r);
        col += texture2D(tDiffuse, uv).rgb * w;
        total += w;
      }
      col /= total;

      // Chromatic aberration toward frame edges
      vec2 ca = dir * r2 * uChroma * 3.2;
      float cr = texture2D(tDiffuse, vUv + ca).r;
      float cb = texture2D(tDiffuse, vUv - ca).b;
      col.r = mix(col.r, cr, 0.55);
      col.b = mix(col.b, cb, 0.55);

      // Saturation + gentle teal/amber split tone (before tone mapping)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      col *= mix(vec3(0.95, 1.0, 1.06), vec3(1.04, 1.0, 0.95), smoothstep(0.0, 0.7, luma));

      // Damage / hit flash bleeding in from the edges
      col += vec3(0.85, 0.035, 0.07) * uDamage * smoothstep(0.12, 0.62, r) * 0.9;
      col += vec3(1.0, 0.95, 0.85) * uFlash;

      // Vignette
      float vig = smoothstep(0.92, 0.28, r);
      col *= mix(1.0, vig, uVignette);

      // Cinematic film grain
      float g = hash(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 133.7) - 0.5;
      col += g * uGrain * (0.35 + 0.65 * (1.0 - luma));

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
}

export function createPost(renderer, scene, camera, { bloom = true, fxaa = true } = {}) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2())
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, {
    type: THREE.HalfFloatType,
    depthBuffer: true,
    stencilBuffer: false,
    samples: 0,
  })
  rt.texture.name = 'CinematicHDR'
  const composer = new EffectComposer(renderer, rt)
  composer.setPixelRatio(renderer.getPixelRatio())

  const renderPass = new RenderPass(scene, camera)
  composer.addPass(renderPass)

  const bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.58, 0.62, 0.8)
  bloomPass.enabled = bloom
  composer.addPass(bloomPass)

  const gradePass = new ShaderPass(CinematicShader)
  composer.addPass(gradePass)

  const outputPass = new OutputPass()
  composer.addPass(outputPass)

  const fxaaPass = new ShaderPass(FXAAShader)
  fxaaPass.enabled = fxaa
  composer.addPass(fxaaPass)
  const setFxaaRes = (w, h) => {
    const pr = renderer.getPixelRatio()
    fxaaPass.material.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr))
  }
  setFxaaRes(size.x / renderer.getPixelRatio(), size.y / renderer.getPixelRatio())

  let blurTarget = 0, damageTarget = 0

  return {
    composer, bloomPass, gradePass, fxaaPass, outputPass,
    setSize(w, h) {
      composer.setSize(w, h)
      bloomPass.setSize(w, h)
      setFxaaRes(w, h)
    },
    setQuality(q) {
      if (q.bloom !== undefined) bloomPass.enabled = q.bloom
      if (q.fxaa !== undefined) fxaaPass.enabled = q.fxaa
    },
    update(dt, { speedBlur = 0, damage = 0, flash = 0, time = 0 } = {}) {
      blurTarget = speedBlur
      damageTarget = damage
      const u = gradePass.uniforms
      u.uTime.value = time
      u.uBlur.value += (blurTarget - u.uBlur.value) * Math.min(1, dt * 6)
      u.uDamage.value += (damageTarget - u.uDamage.value) * Math.min(1, dt * 7)
      u.uFlash.value += (flash - u.uFlash.value) * Math.min(1, dt * 12)
    },
    render() { composer.render() },
  }
}
