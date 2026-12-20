import * as THREE from 'three'
import { skins } from './skins.js'
import { makeAliceSlime } from './aliceSlime.js'

// Match the original slime's footprint and ground pivot. Bake the two-tone
// jelly shading into the vertices so the colors stay readable at night.
function jelly(id) {
  const { color, shade } = skins[id]
  const geometry = new THREE.SphereGeometry(1, 48, 36)
  const { position } = geometry.attributes
  const colors = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3)
  const top = new THREE.Color(color)
  const base = new THREE.Color(shade)
  const tint = new THREE.Color()
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
    const radius = 0.88 * (1 - 0.22 * y)
    position.setXYZ(i, x * radius, Math.max(0, 0.54 + 0.78 * y), z * radius)
    tint.copy(base).lerp(top, THREE.MathUtils.smoothstep(y - 0.22 * x, -0.65, 0.85))
    if (id === 'honey' && (Math.abs(y + 0.31) < 0.11 || Math.abs(y - 0.44) < 0.11)) {
      tint.set('#593349')
    }
    if (id === 'prism') {
      tint.setHSL((0.57 + x * 0.31 - y * 0.12 + z * 0.09 + 1) % 1, 0.93, 0.57 + y * 0.24)
    }
    if (id === 'orbit' && Math.sin(i * 177.4) > 0.995) tint.set(0xffec96)
    colors.setXYZ(i, tint.r, tint.g, tint.b)
  }
  geometry.setAttribute('color', colors)
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }))
}

function makeSkin(id) {
  if (id === 'exclusive') return makeAliceSlime()
  const model = new THREE.Group()
  model.add(jelly(id))
  const ball = new THREE.SphereGeometry(1, 16, 12)
  const materials = new Map()
  function part(color, x, y, z, w, h, d, shape = ball) {
    if (!materials.has(color)) {
      materials.set(color, new THREE.MeshStandardMaterial({
        color, emissive: color, emissiveIntensity: 0.32, roughness: 0.5,
      }))
    }
    const mesh = new THREE.Mesh(shape, materials.get(color))
    mesh.position.set(x, y, z)
    mesh.scale.set(w, h, d)
    model.add(mesh)
    return mesh
  }
  const ink = 0x201637
  const white = 0xffffff
  const gold = 0xffb415
  const ear = new THREE.ConeGeometry(1, 1, 4)
  const gem = new THREE.OctahedronGeometry()
  for (const s of [-1, 1]) {
    if (id === 'panda') {
      part(ink, s * 0.52, 1.23, 0, 0.235, 0.235, 0.155)
      part(ink, s * 0.28, 0.66, 0.788, 0.132, 0.176, 0.047).rotation.set(-0.2, s * 0.34, s * 0.5)
    } else if (id === 'bunny') {
      part(0xffc685, s * 0.28, 1.52, 0, 0.157, 0.47, 0.128).rotation.z = -s * 0.24
      part(0xff8896, s * 0.29, 1.56, 0.083, 0.084, 0.34, 0.065).rotation.z = -s * 0.24
    } else if (id === 'blossom') {
      part(0x23bc6d, s * 0.47, 1.28, 0, 0.31, 0.115, 0.22).rotation.z = s * 0.31
    } else if (id === 'ember') {
      part(0x53203a, s * 0.53, 1.32, 0, 0.205, 0.55, 0.22, ear).rotation.z = -s * 0.42
      part(0xffcb16, s * 0.2, 1.39, 0, 0.17, 0.34, 0.19, gem).rotation.z = -s * 0.35
    } else if (id === 'prism') {
      part(0xfff9ff, s * 0.43, 1.29, -0.01, 0.215, 0.51, 0.23, ear).rotation.z = -s * 0.36
      part(0xff8ec8, s * 0.46, 1.3, 0.084, 0.12, 0.32, 0.14, ear).rotation.z = -s * 0.36
    }
    part(ink, s * 0.275, 0.65, 0.804, 0.057, 0.104, 0.046)
    part(white, s * 0.275 - 0.012, 0.693, 0.844, 0.017, 0.021, 0.013)
    part(0xff718a, s * 0.45, 0.51, 0.768, 0.094, 0.041, 0.035).rotation.y = s * 0.55
    if (id === 'sprout') {
      const leaf = part(s < 0 ? 0x30cd51 : 0x99eb29, s * 0.21, 1.61, 0, 0.34, 0.11, 0.18)
      leaf.rotation.z = s * 0.55
      leaf.rotation.x = 0.35
    } else if (id === 'peach') {
      part(0xff799d, s * 0.49, 1.25, 0, 0.33, 0.66, 0.34, ear).rotation.z = -s * 0.3
      part(0xffebbd, s * 0.52, 1.26, 0.135, 0.175, 0.38, 0.2, ear).rotation.z = -s * 0.3
    } else if (id === 'honey') {
      part(0xc2f5ff, s * 0.82, 0.98, -0.32, 0.22, 0.48, 0.13).rotation.z = -s * 0.78
      part(ink, s * 0.25, 1.38, 0, 0.032, 0.28, 0.032).rotation.z = -s * 0.48
      part(ink, s * 0.37, 1.6, 0, 0.098, 0.098, 0.098)
    } else if (id === 'frost') {
      part(0x7cdcff, s * 0.37, 1.34, 0, 0.195, 0.42, 0.18, gem).rotation.z = -s * 0.46
      part(0xdefcff, s * 0.65, 1.07, -0.1, 0.125, 0.28, 0.15, gem).rotation.z = -s * 0.88
    }
  }
  part(ink, 0, 0.57, 0.879, 1, 1, 1, new THREE.TorusGeometry(0.067, 0.017, 6, 12, Math.PI)).rotation.z = Math.PI
  part(white, -0.32, 1.056, 0.491, 0.14, 0.066, 0.056).rotation.z = 0.5
  if (id === 'sprout') part(0x138946, 0, 1.4, 0, 0.045, 0.2, 0.045)
  if (id === 'bunny') part(white, 0, 0.52, -0.87, 0.21, 0.21, 0.21)
  if (id === 'blossom') {
    for (let i = 0; i < 5; i++) {
      const angle = i * Math.PI * 2 / 5
      part(0xff539e, 0.25 * Math.sin(angle), 1.45 + 0.22 * Math.cos(angle),
        -0.115 * Math.cos(angle), 0.174, 0.235, 0.12).rotation.set(-0.42, 0, -angle)
    }
    part(gold, 0, 1.49, 0.1, 0.155, 0.145, 0.107)
  }
  if (id === 'ember') {
    part(0xff5910, 0, 1.5, -0.04, 0.28, 0.49, 0.29, gem).rotation.z = -0.16
    part(0xffed70, 0, 1.44, 0.172, 0.17, 0.3, 0.14, gem)
  }
  if (id === 'orbit') {
    const ring = new THREE.TorusGeometry(1.08, 0.046, 8, 48)
    part(gold, 0, 0.67, 0, 1, 1, 1, ring).rotation.set(Math.PI / 2 - 0.36, 0, 0.38, 'ZXY')
    part(0x8affff, 0.96, 1.14, -0.15, 0.155, 0.155, 0.155)
  }
  if (id === 'prism') {
    part(gold, 0, 1.58, 0.06, 0.167, 0.74, 0.167, new THREE.ConeGeometry(1, 1, 8))
    for (let i = 0; i < 3; i++) {
      part(0xffec85, 0, 1.34 + i * 0.16, 0.06, 0.17 - i * 0.035, 0.05, 0.17 - i * 0.035)
    }
  }
  if (id === 'frost') part(0xb4ffff, 0, 1.51, 0, 0.22, 0.49, 0.22, gem)
  if (id === 'royal') {
    part(gold, 0, 1.29, 0, 0.42, 0.2, 0.42, new THREE.CylinderGeometry(1, 0.9, 1, 12))
    for (let i = 0; i < 6; i++) {
      const angle = i * Math.PI / 3
      const x = 0.338 * Math.sin(angle), z = 0.338 * Math.cos(angle)
      part(gold, x, 1.50, z, 0.205, 0.36, 0.145, ear).rotation.y = angle
      part(0xffea56, x, 1.69, z, 0.064, 0.064, 0.064)
    }
    part(0xff2c67, 0, 1.36, 0.425, 0.093, 0.13, 0.066, gem)
  }
  return model
}

export function createWardrobe(player, classic, renderer) {
  const models = new Map([['classic', classic]])
  let active = classic
  function modelFor(id) {
    if (!models.has(id)) {
      const model = makeSkin(id)
      model.visible = false
      player.add(model)
      models.set(id, model)
    }
    return models.get(id)
  }
  function setSkin(id) {
    active.visible = false
    active = modelFor(id)
    active.visible = true
  }
  function animate(time, camera, game, speech) {
    active.animate?.(time, camera, game, speech)
  }

  // Render a thumbnail once per skin using the game's WebGL context. Cloning
  // shares the geometry and materials without moving the player in the lobby.
  const thumbnails = new Map()
  function previewSkin(id, canvas) {
    if (!thumbnails.has(id)) {
      const stage = new THREE.Scene()
      const model = modelFor(id).clone()
      const mouth = model.getObjectByName('alice-mouth')
      if (mouth) mouth.morphTargetInfluences[0] = 0
      model.visible = true
      const light = new THREE.DirectionalLight(0xfff2df, 2)
      light.position.set(-4, 7, 4)
      stage.add(model, light, new THREE.HemisphereLight(0xffffff, 0xb2c5ff, 1.8))
      const camera = new THREE.OrthographicCamera(-1.52, 1.52, 1.14, -1.14, 0.1, 12)
      if (id === 'exclusive') camera.zoom = 0.91
      camera.updateProjectionMatrix()
      camera.position.set(id === 'exclusive' ? 0.45 : 1.4, 2.7, 6)
      camera.lookAt(0, 0.91, 0)
      const { width, height } = canvas
      const target = new THREE.WebGLRenderTarget(width, height, { colorSpace: THREE.SRGBColorSpace })
      const pixels = new Uint8Array(width * height * 4)
      const previous = renderer.getRenderTarget()
      const alpha = renderer.getClearAlpha()
      try {
        renderer.setClearAlpha(0)
        renderer.setRenderTarget(target)
        renderer.render(stage, camera)
        renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels)
        thumbnails.set(id, new ImageData(new Uint8ClampedArray(pixels.buffer), width, height))
      } finally {
        renderer.setRenderTarget(previous)
        renderer.setClearAlpha(alpha)
        target.dispose()
      }
    }
    canvas.getContext('2d').putImageData(thumbnails.get(id), 0, 0)
  }
  return { setSkin, previewSkin, animate }
}
