import * as THREE from 'three'
import { tile } from './game.js'

// The bolt reaches the end of the dash ahead of Alice. The ionized path stays
// fixed to the firing lane for a short time as the camera catches up.
export function createRailgun(parent) {
  const shot = new THREE.Group()
  shot.name = 'railgun-shot'
  shot.visible = false
  parent.add(shot)
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, 1, 16),
    new THREE.MeshBasicMaterial({ color: 0xedffff }),
  )
  beam.rotation.x = Math.PI / 2
  shot.add(beam)
  const glow = new THREE.Mesh(beam.geometry, new THREE.MeshBasicMaterial({
    color: 0x00eaff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }))
  glow.rotation.x = beam.rotation.x
  shot.add(glow)
  const rings = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.035, 6, 40),
    new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }), 4)
  const arcs = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 64)
  rings.frustumCulled = arcs.frustumCulled = false
  shot.add(rings, arcs)
  const point = new THREE.Object3D()
  const color = new THREE.Color()
  const start = new THREE.Vector3(), end = new THREE.Vector3()
  for (let i = 0; i < 4; i++) rings.setColorAt(i, color.set(i % 2 ? 0x76ffde : 0x56bcff))
  for (let i = 0; i < 64; i++) arcs.setColorAt(i, color.set(i % 3 ? 0x31efff : 0x3688ff))
  let born, distance, duration

  function fire(g) {
    const move = g.move
    born = g.time - move.elapsed
    duration = move.duration
    distance = Math.min(move.distance, g.finish - move.fromY) * tile
    shot.position.set(g.x * tile - 1.02, 0.86, -move.fromY * tile)
    shot.visible = true
  }

  function draw(time) {
    if (!shot.visible) return
    const age = time - born
    const fade = 1 - Math.max(0, age - duration) / 0.28
    if (fade <= 0) {
      shot.visible = false
      return
    }
    const length = (distance + 1.65) * Math.min(1, 0.18 + age / 0.055)
    const radius = (0.13 + 0.09 * Math.exp(-age * 19)) * fade
    beam.position.z = glow.position.z = -length / 2
    beam.scale.set(radius, length, radius)
    glow.scale.set(radius * 2.7, length, radius * 2.7)
    glow.material.opacity = 0.42 * fade
    rings.count = 0
    rings.material.opacity = fade
    for (let i = 0; i < 4; i++) {
      const z = (distance + 1.65) * (0.08 + i * 0.29)
      if (z > length) break
      const size = 0.49 + 0.39 * i / 3 + 1.85 * age
      point.position.set(0, 0, -z)
      point.scale.set(size, Math.min(0.78, size), size)
      point.rotation.set(0, 0, 0)
      point.updateMatrix()
      rings.setMatrixAt(rings.count++, point.matrix)
    }
    rings.instanceMatrix.needsUpdate = true
    // Two jagged spirals wrap around the core. Use simulation time so pausing
    // freezes the discharge and it never changes the gameplay random sequence.
    arcs.count = 0
    for (const sign of [-1, 1]) {
      for (let i = 0; i <= 32; i++) {
        const angle = i * 0.55 + time * 29 + 0.22 * Math.sin(i * 7.5)
        const r = sign * fade * (0.44 + 0.16 * Math.sin(i * 17 + time * 57))
        end.set(r * Math.cos(angle), r * Math.sin(angle), -i * length / 32)
        if (i) {
          point.position.lerpVectors(start, end, 0.5)
          point.lookAt(end)
          point.scale.set(0.055 * fade, 0.055 * fade, start.distanceTo(end) + 0.022)
          point.updateMatrix()
          arcs.setMatrixAt(arcs.count++, point.matrix)
        }
        start.copy(end)
      }
    }
    arcs.instanceMatrix.needsUpdate = true
  }

  return { fire, draw, shot }
}
