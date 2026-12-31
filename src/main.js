import * as THREE from 'three'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import '@fontsource/bebas-neue/latin-400.css'
import '@fontsource/rajdhani/latin-500.css'
import '@fontsource/rajdhani/latin-600.css'
import '@fontsource/rajdhani/latin-700.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import './styles.css'
import { createTextureLibrary } from './world/textures.js'
import { buildWorld } from './world/city.js'
import { createPost } from './game/post.js'
import { UI } from './game/ui.js'
import { Game } from './game.js'

const canvas = document.getElementById('scene')
const ui = new UI()

const isCoarse = window.matchMedia?.('(pointer: coarse)').matches || (navigator.maxTouchPoints || 0) > 0
const smallScreen = Math.min(window.innerWidth, window.innerHeight) < 700
const LOW_POWER = isCoarse || smallScreen
const BASE = import.meta.env.BASE_URL || '/'

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()))
const progress = async (value, text) => {
  ui.setLoading(value, text)
  await nextFrame()
}

async function boot() {
  ui.showLoading()
  ui.setLoading(0.04, 'Booting Ashfall engine…')
  await progress(0.1, 'Compiling shaders…')

  let renderer
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    })
  } catch (err) {
    ui.setLoading(1, 'WebGL2 is required to play Ashfall. Please enable hardware acceleration or try another browser.')
    throw err
  }

  const maxDpr = LOW_POWER ? 1.25 : 1.75
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr))
  renderer.setSize(window.innerWidth, window.innerHeight, false)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.02
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = LOW_POWER ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap
  // Reflector is rendered with the main renderer; make sure any inherited state is sane.
  renderer.autoClear = true

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.08, 1400)
  camera.position.set(11, 2.6, 24)
  camera.lookAt(5.4, 1.5, 14)

  // ── Procedural PBR texture library ──────────────────────────────────
  await progress(0.2, 'Painting procedural PBR materials…')
  const textures = await createTextureLibrary()

  // ── HDRI environment (PMREM filtered for PBR reflections) ──────────
  await progress(0.46, 'Filtering night-sky HDRI…')
  try {
    const hdr = await new HDRLoader().loadAsync(`${BASE}assets/rooftop_night_2k.hdr`)
    hdr.mapping = THREE.EquirectangularReflectionMapping
    const pmrem = new THREE.PMREMGenerator(renderer)
    pmrem.compileEquirectangularShader()
    const envRT = pmrem.fromEquirectangular(hdr)
    textures.envMap = envRT.texture
    hdr.dispose()
    pmrem.dispose()
  } catch (err) {
    console.warn('HDRI environment failed to load; using procedural fallback lighting', err)
    const pmrem = new THREE.PMREMGenerator(renderer)
    const fallback = new THREE.Scene()
    fallback.background = new THREE.Color(0x0a1020)
    const rt = pmrem.fromScene(fallback, 0.04)
    textures.envMap = rt.texture
    pmrem.dispose()
  }

  // ── City, vehicles-ready world ─────────────────────────────────────
  await progress(0.58, 'Raising towers and laying wet asphalt…')
  const quality = {
    reflectionSize: LOW_POWER ? 256 : 768,
    shadowSize: LOW_POWER ? 1024 : 2048,
    lightCount: LOW_POWER ? 4 : 8,
    envIntensity: LOW_POWER ? 0.62 : 0.82,
  }
  const world = await buildWorld(scene, renderer, textures, quality)

  await progress(0.8, 'Installing cinematic post-processing…')
  const post = createPost(renderer, scene, camera, {
    bloom: true,
    fxaa: true,
  })

  await progress(0.92, 'Warming up the rain…')
  const game = new Game({ canvas, renderer, scene, camera, textures, world, post, quality })

  // Expose for debugging / automated smoke tests.
  window.__ashfall = { game, renderer, scene, camera, world, post, textures, THREE }

  // ── Resize handling ─────────────────────────────────────────────────
  const onResize = () => {
    const w = window.innerWidth, h = window.innerHeight
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr))
    renderer.setSize(w, h, false)
    post.setSize(w, h)
  }
  window.addEventListener('resize', onResize)
  window.addEventListener('orientationchange', () => setTimeout(onResize, 120))

  // ── UI wiring ───────────────────────────────────────────────────────
  const startBtn = document.getElementById('start-btn')
  startBtn?.addEventListener('click', () => {
    game.start()
    // If pointer lock didn't engage from this gesture, allow click-to-lock.
    if (!game.input.locked && !game.input.isTouch) game.input.requestLock()
  })
  document.getElementById('resume-btn')?.addEventListener('click', () => game.resume())
  document.getElementById('restart-btn')?.addEventListener('click', () => game.restartMission())

  // ── Finish loading, show title ─────────────────────────────────────
  await progress(1, 'Ready')
  // Let the first frame compile shaders behind the loading screen.
  game.update(1 / 60)
  game.render(1 / 60, 0)
  renderer.compile(scene, camera)

  await nextFrame()
  ui.hideLoading()
  ui.showStart()

  // ── Main loop ───────────────────────────────────────────────────────
  let last = performance.now()
  let elapsed = 0
  let frames = 0
  const frame = (now) => {
    requestAnimationFrame(frame)
    const rawDt = (now - last) / 1000
    last = now
    const dt = Math.min(Math.max(rawDt, 0), 0.1)
    if (document.hidden) return
    elapsed += dt
    frames++
    try {
      game.update(dt)
      game.render(dt, elapsed)
    } catch (err) {
      if (!frame._errored) {
        frame._errored = true
        console.error('Ashfall runtime error:', err)
      }
    }
    if (frames === 2) document.body.classList.add('ready')
  }
  last = performance.now()
  requestAnimationFrame(frame)
}

boot().catch((err) => {
  console.error('Ashfall failed to boot:', err)
  const status = document.getElementById('load-status')
  if (status) status.textContent = `Failed to start: ${err?.message || err}`
})
