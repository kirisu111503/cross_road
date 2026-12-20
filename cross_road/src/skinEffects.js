import * as THREE from 'three'
import { tile } from './game.js'
import { skins } from './skins.js'
import { createRailgun } from './railgun.js'

// Shapes face the camera, but their positions stay on the path the slime took.
function particleShape(id) {
  if (id === 'exclusive') return new THREE.PlaneGeometry(1.04, 1.04)
  const shape = new THREE.Shape()
  shape.moveTo(0, 1)
  if (id === 'blossom') {
    shape.bezierCurveTo(-0.9, 0.55, -0.55, -0.7, 0, -1)
    shape.bezierCurveTo(0.38, -0.6, 1.1, 0.8, 0.24, 1)
    shape.lineTo(0.12, 0.69)
  } else if (id === 'ember') {
    shape.lineTo(0.35, 0)
    shape.lineTo(0.57, 0.31)
    shape.bezierCurveTo(1, -1.15, -0.62, -1.25, -0.67, 0.08)
    shape.lineTo(-0.43, -0.16)
  } else {
    for (let i = 1; i < 8; i++) {
      const radius = i % 2 ? 0.32 : 1
      shape.lineTo(radius * Math.sin(i * Math.PI / 4), radius * Math.cos(i * Math.PI / 4))
    }
  }
  return new THREE.ShapeGeometry(shape, 6)
}

export function createSkinEffects(scene) {
  const group = new THREE.Group()
  scene.add(group)
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
  const meshes = new Map()
  function instances(geometry, capacity) {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity)
    mesh.frustumCulled = false
    mesh.count = 0
    group.add(mesh)
    return mesh
  }
  const maxSegments = 40
  const streaks = instances(new THREE.BoxGeometry(), maxSegments * skins.prism.palette.length)
  let pulse, railgun
  function jumpPulse(point, time) {
    if (!pulse) {
      const ring = new THREE.RingGeometry(0.91, 1, 4)
      pulse = instances(ring, 2)
      pulse.material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })
      pulse.rotation.x = -Math.PI / 2
      pulse.setColorAt(0, color.set(skins.exclusive.palette[0]))
      pulse.setColorAt(1, color.set(skins.exclusive.palette[2]))
    }
    pulse.position.set(point.x, 0.16, point.z)
    pulse.userData.born = time
    pulse.count = 2
  }
  function drawPulse(time) {
    if (!pulse?.count) return
    const t = (time - pulse.userData.born) / 0.36
    if (t >= 1) {
      pulse.count = 0
      return
    }
    const radius = 0.8 + 1.8 * (1 - (1 - t) ** 2)
    pulse.material.opacity = 1 - t ** 3
    for (let i = 0; i < 2; i++) {
      piece.rotation.set(0, 0, Math.PI / 4 + (i ? -1 : 1) * t * 0.65)
      piece.position.set(0, 0, i * 0.01)
      piece.scale.setScalar(radius * (i ? 0.74 : 1))
      piece.updateMatrix()
      pulse.setMatrixAt(i, piece.matrix)
    }
    pulse.instanceMatrix.needsUpdate = true
  }
  const piece = new THREE.Object3D()
  const color = new THREE.Color()
  const particles = Array.from({ length: 96 }, () => ({ life: 0 }))
  const path = []
  let previous, game, skin, sparks, serial = 0, remaining = 0

  function reset() {
    group.visible = false
    if (sparks) sparks.count = 0
    if (pulse) pulse.count = 0
    if (railgun) railgun.shot.visible = false
    streaks.count = 0
    for (const p of particles) p.life = 0
    previous = null
    game = null
    path.length = 0
    remaining = 0
  }

  function emit(x, y, z, time, count) {
    const burst = count > 1
    for (let i = 0; i < count; i++) {
      const p = particles[serial++ % particles.length]
      const angle = burst ? i * 2 * Math.PI / count : serial * 2.4
      const speed = burst ? 4.8 : 1.6
      p.born = time
      p.life = skin === 'ember' ? 0.36 : 0.54
      p.x = x
      p.y = y + 0.32
      p.z = z
      p.vx = Math.cos(angle) * speed
      p.vz = Math.sin(angle) * speed
      p.vy = 1.5 + (serial % 5) * 0.55
      p.size = (burst ? 0.24 : 0.18) + (serial % 3) * 0.04
      p.spin = angle
      p.color = skins[skin].palette[serial % skins[skin].palette.length]
    }
  }

  function drawParticles(time, camera) {
    sparks.count = 0
    for (const p of particles) {
      if (!p.life) continue
      const t = time - p.born
      if (t >= p.life) {
        p.life = 0
        continue
      }
      const size = p.size * (1 - (t / p.life) ** 2)
      const height = p.y + t * (p.vy - (skin === 'ember' ? 0 : 5 * t))
      piece.position.set(p.x + t * p.vx, Math.max(0.14, height), p.z + t * p.vz)
      piece.quaternion.copy(camera.quaternion)
      if (skin !== 'exclusive') piece.rotateZ(skin === 'ember' ? 0.27 * Math.sin(p.spin) : p.spin + t * 4)
      piece.scale.set(size, skin === 'ember' ? size * 1.9 : size, size)
      piece.updateMatrix()
      sparks.setMatrixAt(sparks.count, piece.matrix)
      sparks.setColorAt(sparks.count++, color.set(p.color))
    }
    if (sparks.count) {
      sparks.instanceMatrix.needsUpdate = true
      sparks.instanceColor.needsUpdate = true
    }
  }

  // A tapered strip per color. Keep the trail in world space so it follows
  // turns, the jump arc and the much faster three-lane dash.
  function drawTrail(time) {
    const { palette } = skins[skin]
    streaks.count = 0
    while (path.length && time - path[0].born >= path[0].life) path.shift()
    for (const segment of path) {
      const { from, to, born, life } = segment
      const fade = 1 - (time - born) / life
      const width = 1.08 * fade / palette.length
      piece.position.lerpVectors(from, to, 0.5)
      piece.lookAt(to)
      piece.scale.set(width * 1.05, 0.065 * fade, from.distanceTo(to) + 0.045)
      piece.translateX(-width * (palette.length - 1) / 2)
      for (const hue of palette) {
        piece.updateMatrix()
        streaks.setMatrixAt(streaks.count, piece.matrix)
        streaks.setColorAt(streaks.count++, color.set(hue))
        piece.translateX(width)
      }
    }
    if (streaks.count) {
      streaks.instanceMatrix.needsUpdate = true
      streaks.instanceColor.needsUpdate = true
    }
  }

  return (g, id, camera) => {
    if (!g || !skins[id].effect || g.hit || g.waitingToRespawn || g.state === 'over') {
      if (previous) reset()
      return
    }
    if (game !== g || skin !== id) {
      reset()
      game = g
      skin = id
      if (!meshes.has(id)) meshes.set(id, instances(particleShape(id), particles.length))
      sparks = meshes.get(id)
    }
    if (previous?.time === g.time) return
    if (id === 'exclusive' && g.move?.action === 'dash' && g.move !== previous?.move) {
      railgun ??= createRailgun(group)
      railgun.fire(g)
    }
    if (id === 'exclusive') {
      for (const lane of g.lanes) {
        if (!lane.destroyed?.length) continue
        for (const hit of lane.destroyed) {
          if (hit.time > (previous?.time ?? -1)) emit(hit.x * tile, 0.65, -lane.row * tile, hit.time, 18)
        }
      }
    }
    const point = new THREE.Vector3(g.x * tile, g.height * tile + 0.25, -g.y * tile)
    if (previous) {
      const { point: from, time, move } = previous
      const distance = from.distanceTo(point)
      const dash = (g.move || move)?.action === 'dash'
      const firing = id === 'exclusive' && dash
      if (g.move && g.move !== move) {
        if (!firing) emit(from.x, from.y, from.z, time, 14)
        if (id === 'exclusive' && g.move.action === 'jump') jumpPulse(from, time)
      }
      if (move && !g.move) {
        emit(point.x, point.y, point.z, g.time, 10)
        if (id === 'exclusive' && move.action === 'jump') jumpPulse(point, g.time)
      }
      // Sample by distance so capped frame rates don't leave gaps in a dash.
      const spacing = dash ? 0.32 : 0.48
      if (firing) remaining = distance
      while (remaining < distance) {
        const t = remaining / distance
        emit(from.x + t * (point.x - from.x), from.y + t * (point.y - from.y),
          from.z + t * (point.z - from.z), time + t * (g.time - time), 1)
        remaining += spacing
      }
      remaining -= distance
      if (distance > 0.001 && ((dash && !firing) || id === 'prism')) {
        if (path.length === maxSegments) path.shift()
        path.push({ from, to: point, born: g.time, life: dash ? 0.21 : 0.32 })
      }
    }
    previous = { point, time: g.time, move: g.move }
    drawParticles(g.time, camera)
    drawTrail(g.time)
    drawPulse(g.time)
    railgun?.draw(g.time)
    group.visible = sparks.count + streaks.count > 0 || !!pulse?.count || !!railgun?.shot.visible
  }
}
