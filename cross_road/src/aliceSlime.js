import * as THREE from 'three'
import { haloBars } from './aliceHalo.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const ink = 0x14182a, charcoal = 0x282e42, slate = 0x48536d
const white = 0xf5f9ff, silver = 0xa3b2cb, blue = 0x2064c9, mint = 0x75ffdf

// Bake the small costume details into one vertex-colored mesh per moving part.
// The same lighting keeps the eyes and the halo readable on night roads.
function batch() {
  const parts = []
  const sun = new THREE.Vector3(-0.45, 0.82, 0.36).normalize()
  const n = new THREE.Vector3(), tint = new THREE.Color()
  function add(shape, paint, position, size, rotation = [0, 0, 0]) {
    const g = shape.index ? shape.toNonIndexed() : shape
    g.deleteAttribute('uv')
    g.scale(...size)
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)))
    g.translate(...position)
    const { position: p, normal } = g.attributes
    const colors = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3)
    for (let i = 0; i < p.count; i++) {
      const light = n.fromBufferAttribute(normal, i).dot(sun)
      if (typeof paint === 'function') paint(tint, p.getY(i), light, p.getX(i))
      else tint.set(paint).multiplyScalar(0.8 + 0.25 * light)
      colors.setXYZ(i, tint.r, tint.g, tint.b)
    }
    g.setAttribute('color', colors)
    parts.push(g)
  }
  function oval(color, center, size, rotation) {
    const small = size[0] < 0.1
    add(new THREE.SphereGeometry(1, small ? 14 : 24, small ? 10 : 16), color, center, size, rotation)
  }
  function panel(color, outline, z, depth = 0.035) {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)))
    add(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), color, [0, 0, z], [1, 1, 1])
  }
  function box(color, center, size, angle = 0) {
    add(new THREE.BoxGeometry(), color, center, size, [0, 0, angle])
  }
  function finish(name) {
    const geometry = mergeGeometries(parts)
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }))
    mesh.name = name
    return mesh
  }
  return { add, oval, box, panel, finish }
}

// Loft elliptical cross sections down a curved lock. Each row gives the center,
// half-width and depth, letting the tips curl out past the slime's footprint.
function lock(rows) {
  const sides = 14
  const positions = [], indices = []
  for (const [j, [x, y, z, w, d]] of rows.entries()) {
    for (let i = 0; i < sides; i++) {
      const a = i * 2 * Math.PI / sides
      positions.push(x + w * Math.cos(a), y, z + d * Math.sin(a))
      if (!j) continue
      const k = j * sides + i, next = j * sides + (i + 1) % sides
      indices.push(k - sides, next - sides, k, k, next - sides, next)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

const silverTip = new THREE.Color(0x9bb7ce)
function hair(tint, y, light, x) {
  tint.set(0x33394e).multiplyScalar(0.75 + 0.69 * light)
  const sheen = Math.abs(y - 1.21 + 0.19 * x * x - 0.02 * x)
  if (sheen < 0.083) tint.multiplyScalar(1 + 1.45 * (1 - sheen / 0.083))
  if (y < 0.33) tint.lerp(silverTip, 0.62 * (1 - y / 0.33) ** 2)
}

function addHair({ oval, add, box }) {
  oval(hair, [0, 0.81, -0.195], [0.924, 0.706, 0.802])
  oval(hair, [0, 1.115, 0.038], [0.774, 0.409, 0.674])
  const strand = rows => add(lock(rows), hair, [0, 0, 0], [1, 1, 1])
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x = s * (0.147 + 0.282 * i), z = -0.92 + 0.071 * i * i
      strand([
        [x * 0.53, 1.32, z * 0.41, 0.095, 0.069], [x * 0.81, 1.163, z * 0.76, 0.152, 0.115],
        [x * 0.955, 0.971, z * 0.91, 0.176, 0.128],
        [x, 0.78, z, 0.211, 0.132], [x, 0.32, z, 0.22, 0.118],
        [x * 1.08, 0.14, z, 0.199, 0.099], [x * 1.36, 0.015, z - 0.095, 0, 0],
      ])
    }
    // Long outer locks, a shorter face-framing layer and the parted fringe.
    strand([
      [s * 0.39, 1.41, 0, 0.112, 0.09], [s * 0.62, 1.2, 0, 0.21, 0.38],
      [s * 0.71, 1, 0, 0.212, 0.48], [s * 0.76, 0.62, 0, 0.203, 0.55],
      [s * 0.82, 0.3, 0, 0.222, 0.598], [s * 0.92, 0.088, 0, 0.237, 0.555],
      [s * 1.06, 0.034, 0, 0.183, 0.393], [s * 1.32, 0.012, 0, 0, 0],
    ])
    strand([
      [s * 0.37, 1.402, 0.27, 0.13, 0.08], [s * 0.57, 1.2, 0.43, 0.174, 0.15],
      [s * 0.63, 1.08, 0.464, 0.17, 0.171], [s * 0.68, 0.82, 0.54, 0.139, 0.161],
      [s * 0.72, 0.54, 0.58, 0.114, 0.12], [s * 0.785, 0.283, 0.583, 0.091, 0.09],
      [s * 0.945, 0.118, 0.52, 0, 0],
    ])
    strand([
      [-0.077, 1.47, 0.308, 0.13, 0.05], [s * 0.22, 1.37, 0.522, 0.236, 0.1],
      [s * 0.304, 1.21, 0.6, 0.264, 0.127], [s * 0.385, 1.13, 0.63, 0.22, 0.115],
      [s * 0.47, 1.01, 0.676, 0.132, 0.105], [s * 0.582, 0.819, 0.684, 0, 0],
    ])
    // A narrow silver-blue edge picks out the individual locks at game scale.
    add(lock([
      [s * 0.653, 1.01, 0.649, 0, 0], [s * 0.695, 0.822, 0.703, 0.014, 0.009],
      [s * 0.737, 0.54, 0.703, 0.015, 0.009], [s * 0.811, 0.281, 0.672, 0.011, 0.009],
      [s * 0.931, 0.133, 0.544, 0, 0],
    ]), 0x7884a3, [0, 0, 0], [1, 1, 1])
    oval(0x727c98, [s * 0.36, 1.177, 0.751], [0.073, 0.017, 0.012], [0, 0, -s * 0.34])
    oval(0x727c98, [s * 0.466, 1.14, 0.741], [0.025, 0.016, 0.013], [0, 0, -s * 0.34])
    for (let i = 0; i < 2; i++) {
      box(ink, [s * (0.64 + 0.027 * i), 1.133 - i * 0.084, 0.64], [0.182, 0.042, 0.062], -s * 0.41)
    }
  }
  // The asymmetrical center bang crosses between the two eyes.
  strand([
    [-0.145, 1.49, 0.238, 0.061, 0.04], [-0.097, 1.389, 0.535, 0.14, 0.117],
    [-0.062, 1.224, 0.69, 0.17, 0.117], [-0.021, 1.132, 0.759, 0.148, 0.105],
    [0.027, 0.983, 0.816, 0.126, 0.088], [0.102, 0.774, 0.854, 0.081, 0.059],
    [0.165, 0.529, 0.851, 0, 0],
  ])
}

function faceAndCollar({ oval, box, panel, add }) {
  const body = new THREE.SphereGeometry(1, 48, 36)
  const p = body.attributes.position
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), radius = 0.858 * (1 - 0.185 * y)
    p.setXYZ(i, p.getX(i) * radius, Math.max(0, 0.638 + y * 0.783), p.getZ(i) * radius)
  }
  add(body, (c, y, light) => {
    if (y < 0.105) c.set(charcoal)
    else if (y < 0.435) c.set(white)
    else c.set(0xfff2ec)
    c.multiplyScalar(0.93 + 0.13 * light)
  }, [0, 0, 0], [1, 1, 1])
  for (const s of [-1, 1]) {
    const x = s * 0.317
    const angle = [-0.38, s * 0.4, 0]
    oval(ink, [x, 0.806, 0.735], [0.132, 0.177, 0.062], angle)
    oval(0x116380, [x, 0.793, 0.766], [0.106, 0.151, 0.058], angle)
    oval(mint, [x, 0.735, 0.814], [0.09, 0.079, 0.042], angle)
    oval(0x0b374b, [x, 0.82, 0.821], [0.05, 0.082, 0.017], angle)
    oval(white, [x - 0.033, 0.872, 0.841], [0.044, 0.05, 0.022])
    oval(white, [x + 0.047, 0.727, 0.857], [0.02, 0.022, 0.015])
    box(ink, [s * 0.423, 0.918, 0.713], [0.118, 0.03, 0.048], s * 0.52)
    oval(0xff9fb4, [s * 0.459, 0.624, 0.725], [0.084, 0.034, 0.032], [0, s * 0.57, 0])
    panel(blue, [[0, 0.24], [s * 0.46, 0.43], [s * 0.42, 0.31], [0, 0.156]], 0.858)
    panel(white, [[0, 0.273], [s * 0.31, 0.447], [s * 0.455, 0.437], [0, 0.194]], 0.896)
    oval(white, [s * 0.496, 0.24, 0.681], [0.198, 0.168, 0.158])
  }
  panel(0x28bdd4, [[0, 0.314], [-0.067, 0.165], [0, 0.101], [0.067, 0.165]], 0.933)
  box(mint, [0, 0.318, 0.964], [0.092, 0.092, 0.053], Math.PI / 4)
}

// The smile opens downwards. The inner mouth and tongue collapse into the
// smile line at rest. One morph weight animates the mesh without rebuilding it.
function makeMouth() {
  const rest = [], open = [], colors = [], indices = []
  const bands = [charcoal, 0x672438, 0xff8094, charcoal]
  const segments = 20
  for (const [band, paint] of bands.entries()) {
    const color = new THREE.Color(paint)
    for (let i = 0; i <= segments; i++) {
      const angle = Math.PI * (i / segments - 0.5)
      const x = Math.sin(angle), curve = Math.cos(angle)
      const smile = -0.041 * curve
      const closed = [smile + 0.014 * curve, smile, smile, smile, smile - 0.014 * curve]
      const talking = [0.036 * curve, 0.018 * curve, -0.049 * curve, -0.096 * curve, -0.114 * curve]
      const k = rest.length / 3
      for (const row of [band, band + 1]) {
        rest.push(0.079 * x, closed[row], 0)
        open.push(0.093 * x, talking[row], 0)
        colors.push(color.r, color.g, color.b)
      }
      if (i) indices.push(k - 2, k - 1, k, k, k - 1, k + 1)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(rest, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.morphAttributes.position = [new THREE.Float32BufferAttribute(open, 3)]
  const mouth = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }))
  mouth.name = 'alice-mouth'
  mouth.position.set(0, 0.608, 0.877)
  return mouth
}

function railgun() {
  const { box, panel, finish } = batch()
  // The long, split white barrel runs diagonally across the back. Repeat the
  // inset plates on both faces so the chase camera sees the blue power cell.
  box(charcoal, [-0.04, 0, 0], [2.93, 0.275, 0.27])
  box(ink, [1.188, 0.144, 0], [0.61, 0.31, 0.33])
  box(ink, [-1.443, 0, 0], [0.236, 0.279, 0.31])
  box(silver, [0.615, -0.08, 0], [0.133, 0.305, 0.41])
  box(white, [1.455, 0.074, 0], [0.14, 0.516, 0.43])
  box(0xffb530, [0.858, -0.087, 0], [0.294, 0.247, 0.345])
  box(slate, [0.022, 0, -0.185], [1.056, 0.312, 0.089])
  box(ink, [0.02, 0, -0.238], [0.891, 0.16, 0.046])
  box(blue, [0.02, 0, -0.266], [0.836, 0.096, 0.018])
  box(mint, [0.02, 0, -0.279], [0.721, 0.042, 0.013])
  for (const s of [-1, 1]) {
    const plate = (color, points, depth) => panel(color, points, s * depth - 0.015, 0.03)
    plate(white, [[-1.61, 0.01], [-1.46, 0.214], [-0.615, 0.214], [-0.44, 0.04], [-1.47, -0.11]], 0.176)
    plate(silver, [[-1.487, -0.15], [-0.41, 0], [-0.54, -0.178], [-1.38, -0.247]], 0.17)
    plate(white, [[0.918, -0.054], [1.037, 0.31], [1.48, 0.31], [1.48, -0.163], [1.047, -0.163]], 0.212)
    plate(ink, [[1.02, -0.037], [1.096, 0.22], [1.411, 0.22], [1.411, -0.037]], 0.232)
    box(blue, [1.248, 0.089, s * 0.254], [0.27, 0.154, 0.03])
    box(mint, [1.236, 0.051, s * 0.274], [0.247, 0.029, 0.02])
    box(blue, [-0.82, 0.074, s * 0.2], [0.365, 0.075, 0.022], 0.1)
    for (let i = 0; i < 3; i++) {
      box(slate, [-1.363 + 0.076 * i, 0.066, s * 0.203], [0.036, 0.134, 0.025], -0.27)
    }
  }
  const gun = finish('railgun')
  gun.rotation.z = 0.38
  gun.position.set(0, 0.886, -0.907)
  return gun
}

function halo() {
  const { box, finish } = batch()
  // The offset crown has two open rectangular arches and a downward tab.
  const glow = (c, y, light) => c.set(0x88ffe5).multiplyScalar(0.81 + 0.44 * light)
  for (const [x, y, w, h] of haloBars) box(glow, [x, y, 0], [w, h, 0.087])
  const crown = finish('mint-halo')
  crown.rotation.z = 0.123
  crown.position.set(-0.182, 1.757, -0.211)
  return crown
}

export function makeAliceSlime() {
  const model = new THREE.Group()
  const body = batch()
  faceAndCollar(body)
  addHair(body)
  const crown = halo()
  const gun = railgun()
  const mouth = makeMouth()
  model.add(body.finish('alice'), gun, crown, mouth)
  model.animate = (time, camera, game, speech = 0) => {
    mouth.morphTargetInfluences[0] = speech
    const dash = game?.move?.action === 'dash'
    // Bring the barrel around to point down the lane. Counteract the slime's
    // dash stretch so the gun keeps its proportions.
    if (dash) {
      gun.rotation.set(0, Math.PI / 2, 0)
      gun.position.set(1.02, 0.82, 0.08)
      gun.scale.x = 1 / 1.7
    } else {
      gun.rotation.set(0, 0, 0.38)
      gun.position.set(0, 0.886, -0.907)
      gun.scale.x = 1
    }
    crown.visible = !game?.hit
    crown.position.y = 1.757 + 0.035 * Math.sin(time * 3)
    if (camera) {
      crown.quaternion.copy(model.parent.quaternion).invert().multiply(camera.quaternion)
      crown.rotateZ(0.123)
    } else crown.rotation.set(0, 0, 0.123)
  }
  return model
}
