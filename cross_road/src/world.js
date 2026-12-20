import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { buildLandscape, tile } from './environments'
import { createAtmosphere, createHeadlights } from './atmosphere'
import { carPresent, roads } from './game'
import { defaultGraphics, pixelRatio, presets } from './preferences'
import { createPowerBubbles } from './powerBubbles'
import { createWardrobe } from './slimeSkins'
import { createSkinEffects } from './skinEffects'
import { deathProgress, drawDeathFrame } from './deathEffects'
import { startupFiles, trackAssets } from './gameAssets'

// Each GLB has a different origin. Keep the pivot on the ground, centered
// between the wheels (or under the slime) so turns and landings stay planted.
function grounded(model, length) {
  const bounds = new THREE.Box3().setFromObject(model, true)
  const center = bounds.getCenter(new THREE.Vector3())
  const scale = length ? length / (bounds.max.z - bounds.min.z) : 1
  model.position.set(-center.x, -bounds.min.y, -center.z)
  const root = new THREE.Group()
  root.add(model)
  root.scale.setScalar(scale)
  return root
}

// The building exports each wall separately. Batch the static parts by their
// shared texture before placing copies of the city along the route.
function batchBuilding(model) {
  const batches = new Map()
  model.updateMatrixWorld(true)
  model.traverse((node) => {
    if (!node.isMesh) return
    const key = node.material.map
    if (!batches.has(key)) batches.set(key, { parts: [], material: node.material })
    batches.get(key).parts.push(node.geometry.clone().applyMatrix4(node.matrixWorld))
  })
  const merged = new THREE.Group()
  for (const { parts, material } of batches.values()) {
    merged.add(new THREE.Mesh(mergeGeometries(parts), material))
  }
  return merged
}

function dispose(root) {
  const resources = new Set()
  root.traverse((node) => {
    if (!node.geometry) return
    resources.add(node.geometry)
    if (node.isInstancedMesh) resources.add(node)
    for (const mat of [node.material].flat()) {
      resources.add(mat)
      for (const value of Object.values(mat)) if (value?.isTexture) resources.add(value)
    }
  })
  for (const item of resources) item.dispose()
}

function shadowMap() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')
  const gradient = ctx.createRadialGradient(32, 32, 1, 32, 32, 32)
  gradient.addColorStop(0, 'rgba(12,19,53,.88)')
  gradient.addColorStop(0.68, 'rgba(12,19,53,.54)')
  gradient.addColorStop(1, 'rgba(12,19,53,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 64, 64)
  const texture = new THREE.CanvasTexture(c)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

// The vehicle GLBs reference an 8x8 LOWPOLY-COLORS atlas but don't embed it.
// Assign paint, glass, lights, tyres and trim using the models' original UVs.
function paint(model) {
  const palette = {
    16: 0x202739,
    19: 0x9aa6ae,
    21: 0x53617a,
    22: 0xfff9e7,
    23: 0xffffff,
    25: 0xd92739,
    29: 0xffb415,
    34: 0xff7026,
    41: 0x3188da,
    42: 0x397deb,
    56: 0xabb6c4,
    57: 0xfafafa,
    58: 0xfff59c,
    59: 0xff3541,
    60: 0x2e98ba,
    63: 0x285071,
  }
  const color = new THREE.Color()
  model.traverse((node) => {
    if (!node.isMesh || node.material.name !== 'LOWPOLY-COLORS') return
    const uv = node.geometry.getAttribute('uv')
    const rgb = new THREE.BufferAttribute(new Float32Array(uv.count * 3), 3)
    for (let i = 0; i < uv.count; i++) {
      const cell = Math.floor(uv.getX(i) * 8) + 8 * Math.floor(uv.getY(i) * 8)
      color.set(palette[cell] ?? 0xe5ecf2)
      rgb.setXYZ(i, color.r, color.g, color.b)
    }
    node.geometry.setAttribute('color', rgb)
    node.material.color.set(0xffffff)
    node.material.vertexColors = true
    node.material.metalness = 0.06
  })
}

function createShield() {
  // Fresnel rim keeps the slime visible through the middle of the bubble.
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { glow: { value: 1 }, tint: { value: new THREE.Color() } },
    vertexShader: `
      varying float rim;
      void main() {
        vec4 pos = modelViewMatrix * vec4(position, 1.);
        rim = 1. - max(0., dot(normalize(normalMatrix * normal), normalize(-pos.xyz)));
        gl_Position = projectionMatrix * pos;
      }
    `,
    fragmentShader: `
      uniform float glow;
      uniform vec3 tint;
      varying float rim;
      void main() {
        gl_FragColor=vec4(mix(tint,vec3(1.),rim*.62),(.09 + pow(rim,1.6))*glow);
        #include <colorspace_fragment>
      }
    `,
  })
  return new THREE.Mesh(new THREE.SphereGeometry(1.42, 32, 20), material)
}

function createDeathSprite(scene) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 384
  const ctx = canvas.getContext('2d')
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.generateMipmaps = false
  map.minFilter = THREE.LinearFilter
  // Keep the effect visible even when a truck covers the impact point.
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, depthWrite: false, fog: false }))
  sprite.renderOrder = 10
  sprite.scale.setScalar(5.6)
  scene.add(sprite)
  return (id, progress, position) => {
    sprite.visible = progress !== null && progress < 1
    if (!sprite.visible) return
    sprite.position.copy(position)
    sprite.position.y += 0.6
    drawDeathFrame(ctx, id, progress)
    map.needsUpdate = true
  }
}

// TextureLoader alone doesn't expose transfer progress. Decode the downloaded
// blob without making a second network request.
async function loadSky(path, onProgress) {
  const blob = await new THREE.FileLoader().setResponseType('blob').loadAsync(path, onProgress)
  const url = URL.createObjectURL(blob)
  try {
    return await new THREE.TextureLoader().loadAsync(url)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function createWorld(canvas, signal, onProgress) {
  const loader = new GLTFLoader()
  const track = trackAssets(import.meta.env.STARTUP_ASSET_SIZES, (progress) => {
    if (!signal.aborted) onProgress(progress)
  })
  const assets = startupFiles.map((path, index) =>
    track(index, async (progress) => {
      if (path.endsWith('.png')) return loadSky(path, progress)
      return (await loader.loadAsync(path, progress)).scene
    }),
  )
  const loaded = await Promise.allSettled(assets)
  const failure = loaded.find((result) => result.status === 'rejected')
  // Let the loading screen paint the preparation stage before building the scene.
  if (!failure && !signal.aborted && !document.hidden) await new Promise(requestAnimationFrame)
  if (signal.aborted || failure) {
    for (const { value } of loaded) if (value) value.isTexture ? value.dispose() : dispose(value)
    if (signal.aborted) return
    throw failure.reason
  }
  const [slime, road, tunnel, building, ...traffic] = loaded.map((item) => item.value)
  const background = traffic.pop()
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 185)
  const scene = new THREE.Scene()
  background.colorSpace = THREE.SRGBColorSpace
  scene.background = background
  scene.fog = new THREE.Fog(0xc9edff, 18, 91)
  const sun = new THREE.DirectionalLight(0xffefcc, 2.05)
  sun.position.set(-7, 12, 5)
  const ambient = new THREE.HemisphereLight(0xfffdff, 0xc3dbff, 1.85)
  scene.add(sun, ambient)
  const course = new THREE.Group()
  const lobby = new THREE.Group()
  scene.add(course, lobby)
  const town = grounded(batchBuilding(building), 26)
  const arch = grounded(tunnel, 17)
  const player = new THREE.Group()
  const body = grounded(slime)
  body.rotation.y = Math.PI / 2 + 0.16
  player.add(body)
  const wardrobe = createWardrobe(player, body, renderer)
  const skinEffects = createSkinEffects(scene)
  const drawDeath = createDeathSprite(scene)
  let equippedSkin = 'classic'
  scene.add(player)
  const shadowTexture = shadowMap()
  const plane = new THREE.PlaneGeometry(1, 1)
  const shadowMaterial = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    depthWrite: false,
  })
  const atmosphere = createAtmosphere(scene, background, sun, ambient, shadowMaterial, road)
  const headlights = createHeadlights(scene, roads * 3 * 5)
  function shadow(w, d) {
    const mesh = new THREE.Mesh(plane, shadowMaterial)
    mesh.rotation.x = -Math.PI / 2
    mesh.scale.set(w, d, 1)
    return mesh
  }
  const contact = shadow(2.8, 2.4)
  contact.material = shadowMaterial.clone()
  scene.add(contact)
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(1.06, 1.14, 48),
    new THREE.MeshBasicMaterial({ color: 0xffe350 }),
  )
  halo.rotation.x = -Math.PI / 2
  const shield = createShield()
  const bubbles = createPowerBubbles(scene)
  scene.add(halo, shield)

  const fleet = traffic.map((model, i) => {
    paint(model)
    return grounded(model, (i === 5 ? 2.2 : 1.62) * tile)
  })
  const street = road.clone()
  street.scale.set(0.65, 0.025, 0.128)
  street.position.set(0, -0.118, -37)
  street.rotation.y = Math.PI / 2
  lobby.add(street)
  const park = new THREE.Mesh(
    new THREE.BoxGeometry(120, 0.3, 180),
    new THREE.MeshLambertMaterial({ color: 0x75c74d }),
  )
  park.position.set(0, -0.28, -40)
  lobby.add(park)
  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(2.6, 2.7, 0.18, 64),
    new THREE.MeshStandardMaterial({ color: 0x8bdb53 }),
  )
  plinth.position.y = -0.09
  lobby.add(plinth)
  const displayCars = []
  const curb = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.22, 110),
    new THREE.MeshLambertMaterial({ color: 0xffe9cf }),
  )
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.34, 3.2, 8),
    new THREE.MeshLambertMaterial({ color: 0x865d42 }),
  )
  const crown = new THREE.Mesh(
    new THREE.DodecahedronGeometry(2.45),
    new THREE.MeshLambertMaterial({ color: 0x56be58 }),
  )
  for (const sign of [-1, 1]) {
    const kerb = curb.clone()
    kerb.position.set(sign * 8.64, -0.1, -40)
    lobby.add(kerb)
    for (let i = 0; i < 7; i++) {
      const x = sign * 10.6,
        z = -6 - i * 7
      const stem = trunk.clone(),
        leaves = crown.clone(),
        shade = shadow(6, 4)
      leaves.scale.set(1, 1.16 + (i % 3) * 0.2, 1)
      leaves.rotation.y = i
      leaves.position.set(x, 4.2, z)
      stem.position.set(x, 1.4, z)
      shade.position.set(x, -0.1, z)
      lobby.add(stem, leaves, shade)
    }
    const vehicle = fleet[sign < 0 ? 0 : 1].clone()
    vehicle.position.set(sign * 4.5, -0.06, -5)
    vehicle.rotation.y = -sign * 0.46
    const shade = shadow(5.4, 8.8)
    shade.position.copy(vehicle.position)
    shade.rotation.z = vehicle.rotation.y
    shade.position.y = -0.025
    displayCars.push({ vehicle, shade, sign })
    lobby.add(vehicle, shade)
    for (let j = 0; j < 3; j++) {
      const block = town.clone()
      block.position.set(sign * 24, -0.12, -26 - j * 27)
      block.rotation.y = (j * Math.PI) / 2
      block.scale.multiplyScalar(0.76)
      lobby.add(block)
    }
  }
  const preview = { x: 0, y: 0, height: 0, landing: 0, motion: 0, stride: 0 }
  const sections = new Map()
  function buildSection(game, section) {
    const root = new THREE.Group()
    root.position.z = -section.origin * tile
    course.add(root)
    const landscape = buildLandscape(root, game, section, road, arch, town)
    const lanes = section.lanes.map((lane) => {
      const group = new THREE.Group()
      root.add(group)
      group.position.z = -(lane.row - section.origin) * tile
      const cars = []
      // Pool the vehicles spanning both tunnel entrances. Geometry and materials
      // are shared. Wrapping a lane never loads or disposes a model.
      for (let n = -2; n <= 2; n++) {
        const car = new THREE.Group()
        car.add(fleet[lane.model].clone(), shadow(5.2, lane.model === 5 ? 11.6 : 9))
        car.rotation.y = (Math.sign(lane.speed) * Math.PI) / 2
        car.position.y = 0.035
        const wheels = []
        car.traverse((child) => {
          if (child.isMesh && !child.name.includes('base') && child.geometry !== plane) wheels.push(child)
        })
        cars.push({ car, wheels, n })
        group.add(car)
      }
      return { lane, group, cars }
    })
    return { root, landscape, lanes }
  }

  let activeSections, lanes
  function syncCourse(game) {
    for (const [section, { root, landscape }] of sections) {
      if (game.sections.includes(section)) continue
      // Retire only generated geometry. The GLB clones share their GPU resources.
      dispose(landscape)
      course.remove(root)
      sections.delete(section)
    }
    for (const section of game.sections) {
      if (!sections.has(section)) sections.set(section, buildSection(game, section))
    }
    lanes = game.sections.flatMap(section => sections.get(section).lanes)
    activeSections = game.sections
  }

  let preset
  function resize() {
    if (!preset) return
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    renderer.setDrawingBufferSize(w, h, pixelRatio(preset, w, h, window.devicePixelRatio))
    camera.far = preset.far
    camera.aspect = w / h
    background.repeat.set(Math.min(1, camera.aspect * 0.65), 0.68)
    background.offset.set((1 - background.repeat.x) / 2, 0.1)
    for (const { vehicle, shade, sign } of displayCars) {
      const narrow = Math.max(0, 1 - camera.aspect)
      vehicle.position.x = sign * (4.5 - narrow * 2.1)
      vehicle.position.z = -5 - narrow * 7
      shade.position.x = vehicle.position.x
      shade.position.z = vehicle.position.z
    }
  }
  window.addEventListener('resize', resize)
  function draw(game, now = 0, options = defaultGraphics, speech = 0) {
    if (preset !== presets[options.quality]) {
      preset = presets[options.quality]
      resize()
    }
    shadowMaterial.visible = options.shadows
    contact.visible = options.shadows
    const menu = !game
    const g = game || preview
    const t = menu ? now / 1000 : g.time
    const x = g.x * tile,
      z = -g.y * tile
    course.visible = !menu
    lobby.visible = menu
    if (!menu && activeSections !== g.sections) syncCourse(g)
    const portrait = Math.max(0, 1 - camera.aspect)
    if (menu) {
      camera.fov = 46 + portrait * 18
      camera.position.set(0, 2.45, 9.5)
      camera.lookAt(0, 1.14, 0)
    } else {
      camera.fov = 60 + portrait * 19
      const distance = 9.1 + portrait * 4
      const forward = Math.cos(g.orbit),
        side = Math.sin(g.orbit)
      const focusX = g.viewX * tile * (0.85 + portrait * 0.25)
      camera.position.set(focusX + side * distance, 7.25 + portrait * 9, forward * distance - g.view * tile)
      camera.lookAt(focusX - side * 4.7, 0.95, -g.view * tile - forward * 4.7)
    }
    camera.updateProjectionMatrix()
    bubbles(game, camera)
    const brightness = atmosphere(game, camera, preset, options.weather)
    headlights.begin(brightness)
    if (!menu) {
      for (const { landscape } of sections.values()) landscape.userData.lamps.emissiveIntensity = brightness
    }
    for (let i = 0; !menu && i < lanes.length; i++) {
      const { lane, group, cars } = lanes[i]
      group.visible = lane.row - g.y < preset.lanes && lane.row - g.y > -3
      if (!group.visible) continue
      const offset = lane.offset
      for (const { car, wheels, n } of cars) {
        const carX = offset + n * lane.spacing
        car.position.x = carX * tile
        car.visible = carPresent(g, lane, carX) && Math.abs(car.position.x - x) < 32
        if (car.visible) {
          headlights.add(car.position.x, -lane.row * tile, lane)
          for (const wheel of wheels) wheel.rotation.x = (g.trafficTime * Math.abs(lane.speed) * tile) / 0.4
        }
      }
    }
    const jump = g.height * tile
    const moving = g.move
    const dash = moving?.action === 'dash'
    const phase = moving ? moving.elapsed / moving.duration : 0
    const landing = Math.sin((Math.PI * g.landing) / 0.13)
    const flex = moving
      ? 0.13 * Math.sin(phase * 2 * Math.PI)
      : g.motion * (0.072 * Math.sin(g.stride) - 0.055)
    const death = deathProgress(game, equippedSkin)
    const stretch = g.hit || g.state === 'over' ? 0.23 : 1 + 0.035 * Math.sin(t * 4) + flex - 0.2 * landing
    // Leave room below the title for ears, crowns and other tall accessories.
    const baseScale = equippedSkin === 'exclusive' ? 0.82 : 0.91
    const lobbyScale = body.visible ? 1.17 : baseScale + 0.32 * portrait
    const scale = menu ? lobbyScale : 1 - THREE.MathUtils.smoothstep(death ?? 0, 0, 0.23)
    const spread = scale / Math.sqrt(stretch)
    player.visible = contact.visible = scale > 0
    player.position.set(x, 0.04 + jump, z)
    player.rotation.y = menu ? 0.35 * Math.sin(t * 1.3) : g.facing
    player.rotation.x = menu ? 0 : g.leanZ
    player.rotation.z = menu ? 0 : g.leanX
    player.scale.set(spread, scale * stretch, spread * (dash ? 1.7 : 1))
    if (dash && equippedSkin === 'exclusive') player.rotation.set(0, Math.PI, 0)
    wardrobe.animate(t, menu ? null : camera, game, speech)
    skinEffects(game, equippedSkin, camera)
    drawDeath(equippedSkin, death, player.position)
    contact.position.set(x, 0.08, z)
    contact.material.opacity = 1 / (1 + jump * 0.6)
    halo.visible = !menu && death === null
    halo.position.set(x, 0.09, z)
    shield.visible = (g.immunity > 0 || g.armor > 0) && g.state !== 'clear'
    halo.material.color.set(g.immunity > 0 ? 0x60ffff : g.armor > 0 ? 0xff9926 : 0xffe350)
    if (shield.visible) {
      shield.position.set(x, 0.79 + jump, z)
      shield.material.uniforms.tint.value.set(g.immunity > 0 ? 0x18ceff : 0xff8c14)
      shield.material.uniforms.glow.value = 0.9 + 0.18 * Math.sin(t * ((g.immunity || g.armor) < 1 ? 15 : 6))
    }
    renderer.render(scene, camera)
  }
  return {
    canvas,
    draw,
    previewSkin: wardrobe.previewSkin,
    setSkin(id) {
      wardrobe.setSkin(id)
      equippedSkin = id
    },
    dispose() {
      window.removeEventListener('resize', resize)
      dispose(scene)
      background.dispose()
      renderer.dispose()
    },
  }
}
