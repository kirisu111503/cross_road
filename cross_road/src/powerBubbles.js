import * as THREE from 'three'
import { fullNotice, powerIcons, powers } from './powers'
import { roads, tile } from './game'

// Project the same pixel glyphs as the HUD onto the front of the glass.
function bubbleTexture({ color, icon }) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')
  const glass = ctx.createRadialGradient(64, 64, 1, 64, 64, 64)
  glass.addColorStop(0, '#182545ed')
  glass.addColorStop(0.5, '#263662e6')
  glass.addColorStop(0.78, color + 'd0')
  glass.addColorStop(0.93, color)
  glass.addColorStop(1, '#ffffff')
  ctx.fillStyle = glass
  ctx.fillRect(0, 0, 128, 128)
  ctx.save()
  ctx.translate(30, 30)
  ctx.scale(4.25, 4.25)
  const symbol = new Path2D(powerIcons[icon])
  ctx.strokeStyle = '#101d3c'
  ctx.lineWidth = 1.25
  ctx.stroke(symbol)
  ctx.fillStyle = color
  ctx.fill(symbol, 'evenodd')
  if (icon === 'stopSign') {
    ctx.strokeStyle = ctx.fillStyle = 'white'
    ctx.lineWidth = 0.5
    ctx.stroke(symbol)
    ctx.font = '900 5px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('STOP', 8, 10, 14)
  }
  ctx.restore()
  ctx.strokeStyle = 'white'
  ctx.lineCap = 'round'
  ctx.lineWidth = 6
  ctx.beginPath()
  ctx.arc(64, 64, 49, 3.75, 4.21)
  ctx.stroke()
  ctx.fillStyle = 'white'
  ctx.beginPath()
  ctx.arc(106, 85, 4, 0, Math.PI * 2)
  ctx.fill()
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

// A brief expanding rim followed by a spray of pixel fragments. Reuse the
// instance buffer so a pickup costs two extra draws only while it bursts.
function createBurst(color, ring, pixel) {
  const group = new THREE.Group()
  const rim = new THREE.Mesh(
    ring,
    new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }),
  )
  const pieces = new THREE.InstancedMesh(pixel, new THREE.MeshBasicMaterial(), 12)
  pieces.frustumCulled = false
  const piece = new THREE.Object3D()
  for (let i = 0; i < pieces.count; i++) {
    pieces.setColorAt(i, new THREE.Color(i % 3 ? color : 0xffffff))
  }
  group.add(rim, pieces)
  function animate(t) {
    const spread = 1 - (1 - t) ** 3
    rim.scale.setScalar(1.25 + 1.7 * spread)
    rim.material.opacity = Math.max(0, 1 - t * 1.8)
    for (let i = 0; i < pieces.count; i++) {
      const angle = (i * 2 * Math.PI) / pieces.count + 0.16
      const radius = 0.85 + spread * (i % 2 ? 1.5 : 0.95)
      piece.position.set(
        radius * Math.cos(angle),
        radius * Math.sin(angle) + t * (2.8 - 3.6 * t),
        Math.sin(i * 4) * spread,
      )
      piece.rotation.set(t * 5, angle, angle + t * 4)
      piece.scale.setScalar((1 - t * t) * (i % 2 ? 0.18 : 0.26))
      piece.updateMatrix()
      pieces.setMatrixAt(i, piece.matrix)
    }
    pieces.instanceMatrix.needsUpdate = true
  }
  return { group, animate }
}

function createCoins(group, ring) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')
  ctx.scale(4, 4)
  const shine = ctx.createLinearGradient(0, 0, 8, 16)
  shine.addColorStop(0, '#fffbd1')
  shine.addColorStop(0.5, '#ffe448')
  shine.addColorStop(1, '#ffac13')
  ctx.fillStyle = shine
  ctx.fillRect(0, 0, 16, 16)
  ctx.fillStyle = '#af5307'
  ctx.fillRect(2, 5, 12, 6)
  ctx.fillRect(3, 3, 10, 10)
  ctx.fillRect(5, 2, 6, 12)
  ctx.fillStyle = '#ef9313'
  ctx.fillRect(3, 5, 10, 6)
  ctx.fillRect(5, 3, 6, 10)
  ctx.fillStyle = shine
  ctx.fill(new Path2D(powerIcons.coin), 'evenodd')
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.magFilter = THREE.NearestFilter
  const face = new THREE.MeshBasicMaterial({ map })
  const gold = new THREE.MeshBasicMaterial({ color: 0xffca29 })
  const disc = new THREE.CylinderGeometry(0.65, 0.65, 0.2, 16).rotateX(Math.PI / 2).rotateZ(Math.PI / 2)
  const models = Array.from({ length: roads }, () => {
    const coin = new THREE.Mesh(disc, [gold, face, face])
    const marker = new THREE.Mesh(ring, gold)
    marker.rotation.x = -Math.PI / 2
    marker.scale.setScalar(0.7)
    group.add(coin, marker)
    return { coin, marker }
  })
  return (game, camera) => {
    let visible = 0
    for (const item of game.coins) {
      const distance = item.y - game.view
      const pop = item.collectedAt === null ? 0 : (game.time - item.collectedAt) / 0.36
      if (distance <= -2 || distance >= 11 || pop >= 1) continue
      // At least one safe row separates coins, even across two sections.
      const { coin, marker } = models[visible++]
      const phase = game.time * 3 + item.y
      marker.visible = item.collectedAt === null
      marker.position.set(item.x * tile, 0.09, -item.y * tile)
      coin.visible = true
      coin.position.copy(marker.position)
      coin.position.y = 1.25 + 0.13 * Math.sin(phase) + 2.4 * pop
      coin.quaternion.copy(camera.quaternion)
      coin.rotateY(phase * 0.65 + pop * Math.PI)
      coin.scale.setScalar((1 - pop * pop) * Math.min(1, (11 - distance) / 3))
    }
  }
}

// Reuse the bubbles across all levels. Each pickup has its own ground marker
// so the player can judge where to steer as the bubble floats.
export function createPowerBubbles(scene) {
  const group = new THREE.Group()
  scene.add(group)
  const sphere = new THREE.SphereGeometry(0.94, 24, 16)
  const ring = new THREE.RingGeometry(0.68, 0.78, 32)
  const pixel = new THREE.BoxGeometry()
  const drawCoins = createCoins(group, ring)
  const { normal, uv } = sphere.attributes
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + normal.getX(i) * 0.5, 0.5 + normal.getY(i) * 0.5)
  const models = {}
  function createModel(power, map) {
    const orb = new THREE.Mesh(
      sphere,
      new THREE.MeshBasicMaterial({
        map,
        transparent: true,
        depthWrite: false,
      }),
    )
    const marker = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: power.color }))
    marker.rotation.x = -Math.PI / 2
    const burst = createBurst(power.color, ring, pixel)
    group.add(orb, marker, burst.group)
    return { orb, marker, burst }
  }
  for (const [type, power] of Object.entries(powers)) {
    models[type] = [createModel(power, bubbleTexture(power))]
  }
  return (game, camera) => {
    group.visible = !!game
    if (!game) return
    // A level can omit any of the reusable orbs, markers and bursts.
    for (const child of group.children) child.visible = false
    drawCoins(game, camera)
    for (const bubble of game.bubbles) {
      const collected = bubble.collectedAt !== null
      const pop = collected ? (game.time - bubble.collectedAt) / 0.42 : 0
      const distance = bubble.y - game.view
      if (distance <= -2 || distance >= 11 || pop >= 1) continue
      // Adjacent sections can put the same power on both sides of a median.
      const pool = models[bubble.type]
      let model = pool.find(({ orb, burst }) => !orb.visible && !burst.group.visible)
      if (!model) {
        model = createModel(powers[bubble.type], pool[0].orb.material.map)
        pool.push(model)
      }
      const { orb, marker, burst } = model
      orb.visible = pop < 0.2
      marker.visible = !collected
      burst.group.visible = collected
      const x = bubble.x * tile,
        z = -bubble.y * tile
      const height = 1.35 + 0.14 * Math.sin((bubble.collectedAt ?? game.time) * 3 + bubble.y)
      if (burst.group.visible) {
        burst.group.position.set(x, height, z)
        burst.group.quaternion.copy(camera.quaternion)
        burst.animate(pop)
      }
      if (!orb.visible) continue
      marker.position.set(x, 0.09, z)
      // Float a full-reserve pickup above the player instead of hiding the slime.
      const lift =
        !collected && fullNotice(game, bubble.type)
          ? 2 * Math.max(0, 1 - Math.hypot(game.x - bubble.x, game.y - bubble.y))
          : 0
      orb.position.set(x, height + lift, z)
      orb.lookAt(camera.position)
      orb.scale.setScalar(1 + 2 * pop)
      orb.material.opacity = (1 - 5 * pop) * Math.min(1, (11 - distance) / 3)
    }
  }
}
