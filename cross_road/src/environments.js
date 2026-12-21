import * as THREE from 'three'
import { bound, tile } from './game'
import { hauntedHill, snowVillage } from './holidays'

export { tile }
const edge = (bound + 0.5) * tile
const white = 0xfff5dc
const wood = 0x985834

export const lighting = {
  City: { fog: 0xc9edff, distance: 91, sunlight: 0xffefdc, ground: 0x8293a7 },
  Countryside: { fog: 0xffefd2, distance: 112, sunlight: 0xffdfa5, ground: 0x9fd55e },
  Forest: { fog: 0x96d7c5, distance: 70, sunlight: 0xdffff1, ground: 0x40885c },
  [snowVillage]: { fog: 0xc9ddff, distance: 88, sunlight: 0xfff4ea, ground: 0xc9e0f5 },
  [hauntedHill]: { fog: 0xb490d9, distance: 76, sunlight: 0xffb280, ground: 0x533d68 },
}

// Batch all generated props by shape. Geometry in this group belongs to the
// current level only. Shared GLBs are kept in the parent course.
function shapes() {
  const batches = new Map()
  const add =
    (shape) =>
    (x, y, z, w, h, d, color, roll = 0, yaw = 0) => {
      if (!batches.has(shape)) batches.set(shape, [])
      batches.get(shape).push({ x, y, z, w, h, d, color, roll, yaw })
    }
  function finish() {
    const group = new THREE.Group()
    const material = new THREE.MeshLambertMaterial({ flatShading: true })
    const lamps = new THREE.MeshLambertMaterial({ emissive: 0xffc261, emissiveIntensity: 0 })
    group.userData.lamps = lamps
    const transform = new THREE.Object3D()
    const tint = new THREE.Color()
    for (const [shape, parts] of batches) {
      const geometry =
        shape === 'box' || shape === 'lamp'
          ? new THREE.BoxGeometry()
          : shape === 'cone'
            ? new THREE.ConeGeometry(0.5, 1, 8)
            : shape === 'round'
              ? new THREE.CylinderGeometry(0.5, 0.5, 1, 10)
              : new THREE.DodecahedronGeometry(0.5)
      const mesh = new THREE.InstancedMesh(geometry, shape === 'lamp' ? lamps : material, parts.length)
      parts.forEach(({ x, y, z, w, h, d, color, roll, yaw }, i) => {
        transform.position.set(x, y, z)
        transform.scale.set(w, h, d)
        transform.rotation.set(0, yaw, roll)
        transform.updateMatrix()
        mesh.setMatrixAt(i, transform.matrix)
        mesh.setColorAt(i, tint.set(color))
      })
      group.add(mesh)
    }
    return group
  }
  return {
    box: add('box'),
    lamp: add('lamp'),
    cone: add('cone'),
    round: add('round'),
    rock: add('rock'),
    finish,
  }
}

// Extend the sidewalk past the flags and into a tree-lined avenue. The ground
// floor of the apartment GLB is narrower than its balconies and off-center.
function cityFinish({ box, round, rock, lamp }, length) {
  const end = -length
  box(0, -0.12, end - 49, 18, 0.2, 78, 0x454959)
  for (let j = 0; j < 12; j++) box(0, 0, end - 13 - j * 6, 0.16, 0.025, 3, white)
  for (let i = -4; i <= 4; i++) box(i * 1.9, 0.006, end - 12, 1, 0.02, 2.6, white)
  for (const sign of [-1, 1]) {
    box(sign * 36, -0.04, end - 49, 54, 0.34, 78, 0x949da9)
    box(sign * 9, 0.065, end - 49, 0.28, 0.24, 78, 0xd6dbe1)
    for (let i = 0; i < 6; i++) {
      const z = end - 15 - i * 12
      const x = sign * 11
      box(x, 0.36, z, 2.5, 0.52, 3.6, 0x667589)
      box(x, 0.65, z, 2.18, 0.12, 3.28, 0x468455)
      round(x, 2.05, z, 0.45, 3, 0.45, wood)
      rock(x, 4.3, z, 3.7, 3.9, 3.7, i % 2 ? 0x479967 : 0x62b967)
      round(sign * 9.65, 2.4, z - 4, 0.18, 4.6, 0.18, 0x263451)
      lamp(sign * 9.65, 4.9, z - 4, 0.56, 0.74, 0.56, white)
      box(sign * 9.65, 5.32, z - 4, 0.72, 0.14, 0.72, 0x344362)
    }
  }
  box(0, -0.12, end - 5.9, 82, 0.24, 8.2, 0x697484)
  for (let i = -11; i <= 11; i++) {
    for (let j = 0; j < 3; j++)
      box(i * tile, 0.042, end - 3.15 - j * 2.7, tile - 0.04, 0.08, 2.66, (i + j) % 2 ? 0xc1c8d1 : 0xb7c0ce)
  }
  box(0, 0.04, end - 9.95, 18, 0.18, 0.25, 0xf4d17c)
}

function city(props, scene, building, length, streets, random, spawn, finish) {
  const { box, round, rock, lamp } = props
  function apartment(x, z, turns, height = 1) {
    const town = building.clone()
    const yaw = (turns * Math.PI) / 2
    town.rotation.y = yaw
    town.scale.y *= height
    const centerX = x - Math.cos(yaw),
      centerZ = z + Math.sin(yaw)
    box(centerX, 0.18, centerZ, 26.5, 0.42, 23.3, 0x596375, 0, yaw)
    box(centerX, 0.39, centerZ, 25.9, 0.18, 22.5, 0x353d50, 0, yaw)
    town.position.set(x, 0.46, z)
    scene.add(town)
  }
  if (finish) cityFinish(props, length)
  // Behind the spawn line, extend the pavement past the foot of the camera.
  for (let j = -bound; spawn && j <= bound; j++) {
    const x = j * tile
    for (let k = 1; k <= 2; k++)
      box(x, -0.11, k * tile, tile - 0.04, 0.22, tile - 0.04, k === 1 ? 0x929bab : 0xa4aeb9)
    if (j === 0) continue
    round(x, 0.48, 2.8, 0.34, 1, 0.34, 0x37445c)
    round(x, 0.78, 2.8, 0.35, 0.16, 0.35, 0xffcc39)
    round(x, 1, 2.8, 0.38, 0.08, 0.38, 0x1b2939)
  }
  for (let i = -2; finish && i <= 2; i++) {
    if (i === 0) continue // Leave a view of the sky down the avenue.
    apartment(i * 27, -length - 26, i)
  }
  const blocks = Math.floor(length / 28) + (finish ? 1 : 0)
  for (const sign of [-1, 1]) {
    for (let i = 0; i < blocks; i++) {
      apartment(sign * 45, 4 - i * 28, sign * i, 0.7 + streets[i % streets.length].accent * 0.25)
    }
    // Recessed shop fronts and lit office windows along the avenues.
    for (let z = 0; z > -length + (finish ? 0 : 10); z -= 12) {
      const x = sign * 29
      const h = 9 + random() * 15
      box(x, h / 2, z, 5, h, 10, 0x415679)
      box(x, h, z, 5.4, 0.45, 10.4, 0x29455d)
      for (let y = 5; y < h - 1; y += 2.6)
        for (let k = -3; k <= 3; k += 2)
          if (random() < 0.38) lamp(x - sign * 2.52, y, z + k, 0.08, 1.2, 1.45, 0xffde86)
          else box(x - sign * 2.52, y, z + k, 0.08, 1.2, 1.45, 0x7cc2df)
    }
  }
  return (row, depth, accent, trees) => {
    const z = -(row + (depth - 1) / 2) * tile
    for (let k = 0; k < depth; k++) {
      for (let j = -bound; j <= bound; j++) {
        const x = j * tile,
          path = -(row + k) * tile
        box(x, -0.11, path, tile - 0.04, 0.22, tile - 0.04, (j + k) % 2 ? 0xbabfca : 0xd7d9df)
        if (k === 0 || k === depth - 1) {
          for (const sign of [-1, 1]) {
            if (depth > 1 && (k === 0) !== (sign === 1)) continue
            box(x, 0.012, path + sign * 1.62, tile - 0.04, 0.024, 0.24, 0xf6cd55)
          }
        }
      }
    }
    for (const sign of [-1, 1]) {
      const x = sign * edge
      // Traffic signals, street lamps, and raised beds stay beyond the driving lanes.
      round(x, 2.7, z, 0.19, 5.4, 0.19, 0x273953)
      box(x - sign * 0.94, 5.4, z, 2.05, 0.17, 0.17, 0x273953)
      lamp(x - sign * 1.72, 5.29, z, 1.05, 0.18, 0.55, white)
      box(x, 3.27, z, 0.85, 2.15, 0.52, 0x1f293d)
      for (let i = 0; i < 3; i++)
        rock(x, 3.94 - i * 0.65, z + 0.29, 0.49, 0.49, 0.2, [0xff3d49, 0xfdbb33, 0x31e586][i])
      box(x + sign * 5, 0.32, z, 8, 0.65, 2, 0x617087)
      for (let j = 0; j < 6; j++) rock(x + sign * (2 + j * 1.2), 1, z, 2, 1.52, 1.9, 0x36a96d)
      if (trees || depth > 1) {
        round(x + sign * 5, 2, z, 0.44, 4, 0.44, wood)
        rock(x + sign * 5, 4.4, z, 4.5, 4.9, 4.2, accent === 1 ? 0xff97b5 : 0x76c94d)
      }
    }
  }
}

function barn({ box, lamp }, x, z) {
  box(x, 2.6, z, 8, 5.2, 6, 0xbf3737)
  for (const sign of [-1, 1]) {
    box(x + sign * 2.1, 6.18, z, 5.1, 0.36, 6.8, 0x3f4156, -sign * 0.5)
    box(x + sign * 3.8, 2.6, z + 3, 0.24, 5.2, 0.24, white)
    box(x + sign * 1.72, 1.85, z + 3, 0.2, 3.7, 0.2, white)
    box(x, 1.8, z + 3.1, 4.7, 0.18, 0.12, white, sign * 0.8)
  }
  for (let j = 0; j < 10; j++) box(x, 5.27 + j * 0.2, z, 7.9 - j * 0.78, 0.21, 6, 0xcd4241)
  box(x, 1.8, z + 3, 3.2, 3.6, 0.08, 0x89292b)
  box(x, 3.7, z + 3.07, 3.7, 0.2, 0.2, white)
  box(x, 5.45, z + 3.04, 1.4, 1, 0.12, white)
  lamp(x, 5.45, z + 3.13, 1, 0.7, 0.12, 0x355168)
}

function farm(props, length, random, spawn, finish) {
  const { box, round, rock, cone } = props
  if (spawn) {
    box(0, -0.12, 5, 4.5, 0.23, 6.4, 0xeabb76)
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        const x = sign * (2.6 + 2 * i)
        box(x, 0.56, 3.3, 0.25, 1.32, 0.25, wood)
        for (const h of [0.33, 0.9]) box(x + sign, h, 3.3, 2, 0.16, 0.14, white)
        round(x + sign * 0.9, 0.67, 4.5, 1.45, 1.7, 1.45, 0xfbbc3a, Math.PI / 2)
        round(x + sign * 0.9, 0.67, 4.5, 1.48, 0.22, 1.48, 0xc58e35, Math.PI / 2)
      }
    }
  }
  for (let i = -3; finish && i <= 3; i++)
    rock(18 * i, -4, -length - 34 - random() * 12, 48, 22 + random() * 12, 36, 0x80b653)
  for (const sign of [-1, 1]) {
    for (let j = spawn ? 0 : 18; j < length + (finish ? 36 : -18); j += 20)
      rock(sign * 54, -3, -j, 33, 17 + random() * 12, 42, 0x8db447)
    for (let j = 14; j <= length + (finish ? 16 : -5); j += 39) {
      const x = sign * 26
      barn(props, x, -j)
      round(x + sign * 6, 4, -j, 3.5, 8, 3.5, 0xb8b7b2)
      cone(x + sign * 6, 9, -j, 4, 2, 4, 0xad3b3c)
    }
  }
  if (finish) {
    barn(props, -7, -length - 11)
    // A white windmill with four wooden sails at the far end of the fields.
    const z = -length - 13
    round(7, 5, z, 3.6, 10, 3.6, white)
    cone(7, 11, z, 5, 3, 5, 0xc25039)
    for (let i = 0; i < 4; i++) {
      const a = 0.5 + (i * Math.PI) / 2
      box(7 + Math.sin(a) * 2.5, 9 + Math.cos(a) * 2.5, z + 2, 0.22, 5, 0.24, wood, -a)
      box(7 + Math.sin(a) * 3.75, 9 + Math.cos(a) * 3.75, z + 2.1, 1, 3.9, 0.15, white, -a)
    }
    rock(7, 9, z + 2.3, 1.3, 1.3, 1, wood)
  }
  return (row, depth, accent) => {
    const z = -(row + (depth - 1) / 2) * tile
    const size = depth * tile
    box(0, -0.12, z, 4.5, 0.23, size, 0xeabb76)
    for (let i = 0; i < depth * 10; i++) {
      const x = (random() > 0.5 ? 1 : -1) * (1.15 + random() * 1.06)
      box(
        x,
        0.001,
        z + (random() - 0.5) * (size - 0.26),
        0.12 + random() * 0.24,
        0.025,
        0.11,
        i % 2 ? 0xd99d61 : 0xf7ce88,
      )
    }
    for (const sign of [-1, 1]) {
      for (let j = 0; j < 6; j++) {
        const x = sign * (edge + 0.15 + j * 1.35)
        box(x, 0.61, z, 0.22, 1.36, 0.22, 0xbc7038)
        if (j < 5) for (const h of [0.47, 0.97]) box(x + sign * 0.68, h, z, 1.37, 0.14, 0.15, white)
      }
      for (let j = 0; j < 3; j++) {
        const x = sign * (edge + 1.6 + j * 2)
        round(x, 0.87, z - 1.1, 1.7, 1.6, 1.7, 0xffbf32, Math.PI / 2)
        round(x, 0.87, z - 1.1, 1.78, 0.2, 1.78, 0xc68628, Math.PI / 2)
      }
      if (depth > 1) {
        for (let j = 0; j < 5; j++)
          box(sign * (edge + 3), 0.3, z + 1 + j * 0.52, 6.8, 0.7, 0.36, j % 2 ? 0xe6a724 : 0xffdb46)
      }
    }
    // Low flowers leave the full lawn traversable.
    for (let i = 0; i < depth * 32; i++) {
      const x = (i % 2 ? 1 : -1) * (2.6 + random() * 13)
      const p = z + (random() - 0.5) * (size - 0.6)
      box(x, 0.065, p, 0.07, 0.24, 0.07, 0x4f9033)
      rock(x + 0.07, 0.09, p, 0.25, 0.08, 0.09, 0x50a139, 0.43)
      rock(x, 0.2, p, 0.31, 0.23, 0.31, [0xfff6d8, 0xffce22, 0xfa5947][(i + accent) % 3])
    }
  }
}

function forest({ box, rock, cone, round }, length, random, spawn, finish) {
  function pine(x, z, h) {
    round(x, h * 0.18, z, 0.54, h * 0.36, 0.54, 0x653f32)
    for (let i = 0; i < 3; i++) {
      const w = h * (0.64 - i * 0.115)
      cone(x, h * (0.425 + 0.175 * i), z, w, h * 0.5, w, [0x104d48, 0x126950, 0x2f905e][i])
    }
  }
  for (let i = 0; finish && i < 26; i++) pine((random() - 0.5) * 65, -length - 5 - random() * 14, 7 + random() * 13)
  for (const sign of [-1, 1]) {
    for (let j = spawn ? -7 : 3; j < length + (finish ? 24 : -4); j += 3.1)
      pine(sign * (28 + random() * 10), -j, 8 + random() * 13)
    for (let j = 0; spawn && j < 7; j++) {
      const x = sign * (3.35 + 2.3 * j)
      pine(x, 3.8, 2.1 + random() * 0.48)
      rock(x - sign * 0.9, 0.26, 3, 1.1, 0.83, 1.25, 0x658a79)
    }
  }
  if (spawn) {
    box(0, -0.12, 5, 3.8, 0.23, 6.4, 0x996446)
    for (let i = 0; i < 4; i++) rock(i % 2 ? 0.44 : -0.44, 0.002, 2.7 + i * 1.8, 2.7, 0.1, 1.92, 0xb6b69a)
  }
  return (row, depth, accent) => {
    const z = -(row + (depth - 1) / 2) * tile
    for (const sign of [-1, 1]) {
      for (let j = 0; j < 4; j++) pine(sign * (edge + 1.9 + j * 2.8), z + random() - 0.5, 5 + random() * 5)
      for (let j = 0; j < 11; j++) {
        const size = random() * 1.9 + 1
        rock(sign * (edge + random() * 9), 0.42, z + 1, size, size * 0.85, size, j % 2 ? 0x658a79 : 0x3a6553)
      }
    }
    for (let j = 0; j < depth; j++) {
      const path = -(row + j) * tile
      box(0, -0.12, path, 3.8, 0.23, tile, 0x996446)
      for (let k = 0; k < 2; k++) {
        const x = (k === 1 ? 0.38 : -0.38) + random() * 0.35
        rock(x, 0.002, path - 0.92 + k * 1.8, 3, 0.114, 1.9, 0xb6b69a, 0, random() * 0.5)
      }
      for (let i = 0; i < 26; i++) {
        const x = (i % 2 ? 1 : -1) * (2.2 + random() * 13)
        const p = path + (random() - 0.5) * 2.92
        if (i % 7 === accent) {
          round(x, 0.1, p, 0.12, 0.34, 0.12, white)
          rock(x, 0.29, p, 0.55, 0.31, 0.55, 0xfc5935)
          rock(x, 0.435, p, 0.15, 0.05, 0.14, white)
        } else {
          cone(x, 0.09, p, 0.36, 0.38, 0.27, i % 3 ? 0x74bd46 : 0x237649, 0.35)
          cone(x + 0.14, 0.12, p, 0.22, 0.46, 0.27, 0x83c650, -0.36)
        }
      }
    }
  }
}

function winter({ box, rock, cone, round, lamp }, length, random, spawn, finish) {
  const snow = 0xf4fbff
  const red = 0xd62442
  const gold = 0xffc02d
  const pine = 0x126851
  const coal = 0x222e49
  function fir(x, z, height, decorated) {
    round(x, height * 0.14, z, 0.6, height * 0.28, 0.6, wood)
    for (let i = 0; i < 3; i++) {
      const width = height * (0.69 - i * 0.13)
      const y = height * (0.37 + i * 0.19)
      cone(x, y, z, width, height * 0.49, width, i === 0 ? 0x064f49 : pine)
      cone(x, y + height * 0.075, z, width * 0.82, height * 0.4, width * 0.82, snow)
      if (!decorated) continue
      for (let j = 0; j < 8; j++) {
        const a = j * Math.PI / 4 + i * 0.4
        const size = height * 0.045
        lamp(x + Math.sin(a) * width * 0.43, y - height * 0.19, z + Math.cos(a) * width * 0.43,
          size, size, size, [red, gold, 0x45eaff, 0xff86c6][(i + j) % 4])
      }
    }
    if (decorated) {
      const r = height * 0.11
      for (let i = 0; i < 3; i++) lamp(x, height * 1.05, z, r * 0.4, r * 1.65, r * 0.4, gold, i * Math.PI / 3)
    }
  }
  function present(x, z, size, color) {
    box(x, size * 0.45, z, size, size * 0.9, size, color)
    box(x, size * 0.84, z, size * 1.08, size * 0.2, size * 1.08, color)
    for (const yaw of [0, Math.PI / 2])
      box(x, size * 0.47, z, size * 0.18, size * 0.96, size * 1.1, gold, 0, yaw)
    for (const side of [-1, 1]) rock(x + side * size * 0.15, size, z, size * 0.39, size * 0.2, size * 0.2, gold, side * 0.5)
  }
  function snowman(x, z) {
    rock(x, 0.84, z, 2, 2.1, 2, snow)
    rock(x, 2.18, z, 1.56, 1.56, 1.56, snow)
    round(x, 1.59, z, 1.53, 0.29, 1.53, red)
    box(x + 0.38, 1.28, z + 0.76, 0.33, 0.84, 0.17, red, 0.22)
    for (const side of [-1, 1]) {
      rock(x + side * 0.27, 2.35, z + 0.65, 0.16, 0.16, 0.16, coal)
      round(x + side * 1.17, 1.25, z, 0.09, 1.2, 0.09, wood, -side * 0.92)
    }
    rock(x, 2.12, z + 0.84, 0.27, 0.29, 0.63, 0xff761c)
    round(x, 2.81, z, 1.78, 0.14, 1.78, coal)
    round(x, 3.19, z, 1.12, 0.76, 1.12, coal)
    round(x, 2.99, z, 1.14, 0.2, 1.14, red)
  }
  function chalet(x, z, color) {
    box(x, 2.5, z, 9, 5, 7, color)
    for (let j = 0; j < 10; j++) box(x, 5 + j * 0.32, z, 9 - j * 0.9, 0.33, 7, color)
    for (const side of [-1, 1]) {
      const roll = -side * 0.62
      box(x + side * 2.5, 6.52, z, 6.45, 0.5, 8.6, wood, roll)
      box(x + side * 2.5, 6.92, z, 6.5, 0.58, 8.7, snow, roll)
      const windowX = x + side * 2.65
      lamp(windowX, 2.7, z + 3.52, 1.8, 1.8, 0.12, 0xffb956)
      box(windowX, 2.7, z + 3.62, 0.14, 1.8, 0.1, wood)
      box(windowX, 2.7, z + 3.62, 1.8, 0.14, 0.1, wood)
      box(windowX, 1.78, z + 3.62, 2.1, 0.16, 0.45, snow)
    }
    box(x, 1.65, z + 3.53, 1.84, 3.3, 0.12, pine)
    box(x + 2.8, 7.33, z - 1, 1.15, 3.2, 1.15, 0x8c3943)
    box(x + 2.8, 8.95, z - 1, 1.4, 0.24, 1.4, snow)
    for (let i = -5; i <= 5; i++) lamp(x + i * 0.82, 4.2 + i * i * 0.036, z + 3.76, 0.28, 0.32, 0.28, i % 2 ? gold : red)
  }
  for (const side of [-1, 1]) {
    for (let j = 7; j < length - 5; j += 18) {
      chalet(side * 26, -j, random() > 0.5 ? 0xae3941 : 0x41688b)
      fir(side * 31, -j + 5, 11 + random() * 5, false)
      rock(side * 44, 0, -j, 24, 17, 16, snow)
    }
    if (spawn) present(side * 6, 3.4, 1.35, side < 0 ? pine : red)
    if (finish) {
      chalet(side * 12, -length - 12, side < 0 ? 0xad3449 : 0x50759a)
      snowman(side * 5, -length - 5)
      present(side * 2, -length - 5, 1.7, side < 0 ? red : pine)
    }
  }
  if (finish) {
    fir(0, -length - 11, 16, true)
    for (let i = -3; i <= 3; i++) cone(i * 16, 0, -length - 39, 36, 40 + random() * 20, 32, snow)
  }
  return (row, depth, accent) => {
    const z = -(row + (depth - 1) / 2) * tile
    const size = depth * tile
    box(0, -0.1, z, edge * 2, 0.21, size, 0xdcecfb)
    box(0, 0.012, z, 4.6, 0.018, size, 0xa5cbe6)
    for (let i = 0; i < depth * 6; i++) {
      const x = (i % 2 ? 1 : -1) * (0.32 + Math.floor(i / 2) * 0.02)
      rock(x, 0.022, z - size / 2 + 0.3 + i * 0.6, 0.36, 0.025, 0.52, 0xd6edff, 0, x * 0.6)
    }
    for (const side of [-1, 1]) {
      fir(side * (edge + 2), z, 7.5 + random() * 3, true)
      const x = side * (edge - 0.7)
      if ((row + accent) % 2 === Number(side > 0)) snowman(x, z)
      else {
        present(x, z, 1.45, red)
        present(x + side * 1.6, z + 0.25, 1.04, pine)
      }
      for (let i = 0; i < depth * 8; i++) {
        const p = z + (random() - 0.5) * (size - 0.75)
        rock(side * (2.9 + random() * 10.5), 0, p, 0.5 + random(), 0.09, 0.6, snow)
      }
    }
  }
}

function halloween({ box, rock, cone, round, lamp }, length, random, spawn, finish) {
  const ink = 0x211934
  const bark = 0x442940
  const flame = 0xffdd53
  // A flat lantern mosaic keeps the path clear and visible on narrow phones.
  function lanternTile(x, z) {
    box(x, 0, z, 1.66, 0.04, 1.27, 0xff7816)
    box(x, 0, z, 1.19, 0.04, 1.62, 0xff7816)
    box(x, 0.01, z - 0.92, 0.3, 0.05, 0.36, 0xa5bc5d, 0, -0.28)
    for (const side of [-1, 1]) {
      box(x + side * 0.32, 0.029, z - 0.24, 0.33, 0.03, 0.2, ink, 0, side * 0.35)
      box(x + side * 0.45, 0.029, z + 0.18, 0.15, 0.03, 0.22, ink)
    }
    box(x, 0.029, z + 0.35, 0.91, 0.03, 0.18, ink)
  }
  function pumpkin(x, z, size) {
    const y = size * 0.43
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4
      rock(x + Math.cos(angle) * size * 0.31, y, z + Math.sin(angle) * size * 0.31,
        size * 0.56, size * 0.93, size * 0.56, i % 2 ? 0xff7711 : 0xe85510)
    }
    round(x, size * 0.95, z, size * 0.16, size * 0.36, size * 0.16, 0x536137, -0.25)
    for (const s of [-1, 1]) {
      lamp(x + s * size * 0.2, size * 0.59, z + size * 0.51, size * 0.2, size * 0.11, size * 0.1, flame, s * 0.45)
      lamp(x + s * size * 0.2, size * 0.35, z + size * 0.52, size * 0.13, size * 0.09, size * 0.1, flame, s * 0.45)
    }
    lamp(x, size * 0.3, z + size * 0.56, size * 0.31, size * 0.09, size * 0.08, flame)
  }
  function tree(x, z, h) {
    round(x, h * 0.31, z, 0.95, h * 0.64, 0.95, bark, 0.1)
    round(x, h * 0.77, z, 0.54, h * 0.4, 0.54, bark, -0.4)
    for (const side of [-1, 1]) {
      const y = h * (side < 0 ? 0.6 : 0.46)
      round(x + side * 1.15 - 0.18, y, z, 0.48, 3.8, 0.48, bark, -side * 0.91)
      round(x + side * 2.6 - 0.18, y + 2.14, z, 0.26, 2.2, 0.26, bark, -side * 0.08)
      round(x + side * 3.2 - 0.18, y + 1.99, z, 0.2, 1.8, 0.2, bark, -side * 0.99)
      box(x + side * 1.7, y - 0.4, z, 0.065, 2.3, 0.065, ink)
      lamp(x + side * 1.7, y - 1.7, z, 0.58, 0.76, 0.58, 0xff9026)
      cone(x + side * 1.7, y - 1.14, z, 1.04, 0.48, 1.04, ink)
    }
  }
  function tower(x, z, width, h) {
    box(x, h / 2, z, width, h, width, 0x49325f)
    box(x, h, z, width * 1.13, 0.38, width * 1.13, ink)
    cone(x, h + width * 0.73, z, width * 1.55, width * 1.5, width * 1.55, ink)
    round(x, h + width * 1.5, z, 0.14, 2, 0.14, ink)
    for (let y = h - 2; y > 1; y -= 3) {
      for (const side of [-1, 1]) {
        const offset = side * width * 0.24
        lamp(x + offset, y, z + width / 2, 0.78, 1.5, 0.14, 0xff9736)
        box(x + offset, y, z + width / 2 + 0.1, 0.1, 1.6, 0.12, ink)
        lamp(x + side * width / 2, y, z, 0.12, 1.5, 0.82, 0xff9736)
      }
    }
  }
  for (const side of [-1, 1]) {
    for (let j = 7; j < length - 5; j += 15) {
      tower(side * 27, -j, 6.5, 8 + random() * 8)
      tree(side * 23, -j + 4, 10)
      rock(side * 40, -2, -j, 23, 22, 15, 0x36264d)
    }
    if (spawn) pumpkin(side * 5.6, 3.5, 1.6)
    if (finish) {
      tower(side * 6, -length - 14, 6, 11)
      tree(side * 11, -length - 6, 10)
      pumpkin(side * 4, -length - 4, 2.6)
    }
  }
  if (finish) {
    tower(0, -length - 15, 8, 15)
    box(0, 2.2, -length - 10.9, 3.6, 4.4, 0.4, ink)
    lamp(0, 4.8, -length - 10.6, 1, 1, 0.15, flame, Math.PI / 4)
  }
  return (row, depth, accent) => {
    const z = -(row + (depth - 1) / 2) * tile
    for (const side of [-1, 1]) {
      tree(side * (edge + 3.5), z, 7 + random() * 3)
      pumpkin(side * (edge - 0.2), z, 2.3)
      pumpkin(side * (edge + 1.8), z + 0.65, 1.25)
      for (let i = 0; i < 3; i++) {
        const x = side * (edge + 4 + i * 2.1)
        box(x, 0.84, z, 1.4, 1.8, 0.5, 0x827592)
        rock(x, 1.66, z, 1.51, 1.1, 0.57, 0x827592)
        box(x, 1.1, z + 0.27, 0.18, 1, 0.07, ink)
        box(x, 1.3, z + 0.27, 0.74, 0.17, 0.07, ink)
      }
    }
    for (let j = 0; j < depth; j++) {
      const path = -(row + j) * tile
      const mark = (accent === 1 ? -1 : 1) * 3.35
      if (!j) lanternTile(mark, path)
      for (let k = 0; k < 3; k++)
        rock((k - 1) * 1.36, -0.08, path, 1.56, 0.27, 3.4, (k + j) % 2 ? 0x9585ac : 0x84749e)
      for (let k = 0; k < 30; k++) {
        const x = (k % 2 ? 1 : -1) * (2.6 + random() * 11)
        if (!j && Math.abs(x - mark) < 1.1) continue
        rock(x, 0.02, path + random() * 3 - 1.5, 0.27, 0.09, 0.52,
          [0xf99236, 0xd34732, 0xffcc55][(k + accent) % 3], 0, random() * Math.PI)
      }
    }
  }
}

const landscapes = { Forest: forest, Countryside: farm, [snowVillage]: winter, [hauntedHill]: halloween }

export function buildLandscape(scene, game, section, road, tunnel, building) {
  const props = shapes()
  const { box } = props
  const { environment, streets, origin, end } = section
  const spawn = origin === 0
  const finish = end === game.finish
  const length = (end - origin) * tile
  const urban = environment === 'City'
  let seed = section.scenerySeed
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const behind = spawn ? 55 : tile / 2
  const ahead = finish ? 55 : -tile / 2
  box(0, -0.31, (behind - length - ahead) / 2, 160, 0.5, length + behind + ahead, lighting[environment].ground)
  const safeArea = urban
    ? city(props, scene, building, length, streets, random, spawn, finish)
    : landscapes[environment](props, length, random, spawn, finish)
  safeArea(0, 1, 0, true)
  for (const { start: absoluteStart, count, rest, trees, accent } of streets) {
    const start = absoluteStart - origin
    const middle = -(start + (count - 1) / 2) * tile
    const street = road.clone()
    street.scale.set(86 / 254, 0.025, (tile * count) / 127)
    street.position.set(0, -0.046, middle)
    if (count !== 2 || urban) street.getObjectByName('Box007_RoadRim_0').visible = false
    const crossing = (accent - 1) * 5
    if (count === 3 || urban)
      for (let j = 1; j < count; j++)
        for (let x = -25; x <= 25; x += 5) {
          if (urban && Math.abs(x - crossing) < 4.5) continue
          box(x, 0.016, middle + (j - count / 2) * tile, 2.6, 0.02, 0.15, 0xfffafa)
        }
    scene.add(street)
    for (const sign of [-1, 1]) {
      if (urban) {
        const arch = tunnel.clone()
        arch.scale.x *= count / 2
        arch.rotation.y = (sign * Math.PI) / 2
        arch.position.set(sign * 34, -0.15, middle)
        scene.add(arch)
      }
      box(0, 0.015, middle + sign * ((count * tile) / 2 - 0.14), 54, 0.02, 0.1, urban ? 0xffcc40 : white)
    }
    if (urban) {
      for (let k = -3; k <= 3; k++)
        box(crossing + k * 0.86, 0.043, middle, 0.48, 0.015, count * tile - 0.8, 0xe1e6e6)
    }
    // Reserve the last strip for the checkered line and flags, without props.
    if (absoluteStart + count === game.finish) {
      box(0, -0.11, -length, edge * 2, 0.22, tile, urban ? 0xd7d9df : lighting[environment].ground)
    } else if (absoluteStart + count !== end) {
      safeArea(start + count, rest, accent, trees)
    }
  }
  if (finish) finishLine(box, length)
  const generated = props.finish()
  scene.add(generated)
  return generated
}

function finishLine(box, length) {
  for (let j = 0; j < 54; j++)
    for (let k = 0; k < 3; k++)
      box(
        -edge + 0.3 + j * 0.6,
        0.062,
        -length - 0.6 + k * 0.6,
        0.602,
        0.024,
        0.602,
        (j + k) % 2 ? 0xffffff : 0x1a2542,
      )
  for (const sign of [-1, 1]) {
    box(sign * edge, 2, -length, 0.18, 4, 0.18, 0x244261)
    box(sign * (edge - 0.68), 3.6, -length, 1.4, 0.8, 0.15, 0xe3425a)
  }
}
