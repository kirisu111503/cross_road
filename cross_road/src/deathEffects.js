import { hitDuration } from './game.js'
import { skins } from './skins.js'
import { haloBars } from './aliceHalo.js'

const turn = Math.PI * 2
const clamp = (v) => Math.max(0, Math.min(1, v))
const easeOut = (t) => 1 - (1 - t) ** 3
const rainbow = skins.prism.palette.map((c) => '#' + c.toString(16).padStart(6, '0'))

// Derive every frame from the hit timer. Pausing, skipping a render or
// previewing a skin never advances the simulation or consumes random rolls.
export function deathProgress(game, id) {
  if (!game || !skins[id].death) return null
  if (game.state === 'over' || game.waitingToRespawn) return 1
  return game.hit > 0 ? clamp(1 - game.hit / hitDuration) : null
}

function polygon(ctx, color, ...points) {
  ctx.beginPath()
  ctx.moveTo(points[0], points[1])
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1])
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
}

function oval(ctx, color, x, y, w, h, angle = 0, stroke = 0) {
  ctx.beginPath()
  ctx.ellipse(x, y, w, h, angle, 0, turn)
  if (stroke) {
    ctx.strokeStyle = color
    ctx.lineWidth = stroke
    ctx.stroke()
  } else {
    ctx.fillStyle = color
    ctx.fill()
  }
}

function glint(ctx, color, x, y, r) {
  const b = r * 0.24
  polygon(ctx, color, x, y - r, x + b, y - b, x + r, y, x + b, y + b,
    x, y + r, x - b, y + b, x - r, y, x - b, y - b)
}

function shard(ctx, color, x, y, angle, width, height) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  polygon(ctx, color, 0, -height, width, 0, 0, height, -width, 0)
  polygon(ctx, '#ffffffac', 0, -height, 0, 0, -width, 0)
  polygon(ctx, '#18225266', 0, height, 0, 0, width, 0)
  ctx.restore()
}

function frost(ctx, t) {
  const crack = easeOut(clamp(t / 0.24))
  const split = easeOut(clamp((t - 0.2) / 0.8))
  for (let i = 0; i < 6; i++) {
    const a = i * turn / 6 + 0.3
    for (let j = -1; j <= 1; j++) {
      const direction = a + j * split * 0.32
      const distance = crack * 17 + split * (j === 0 ? 68 : 43 + 14 * j)
      const x = Math.cos(direction) * distance
      const y = Math.sin(direction) * distance + 18 * t * t
      const size = crack * (1 - split * 0.45)
      shard(ctx, j === 0 ? '#bafcff' : '#41cfff', x, y,
        a + Math.PI / 2 + j * (0.5 + 5 * t * split), size * 7, size * (j ? 14 : 23))
      glint(ctx, '#ffffff', x * 1.13, y * 1.13, 5 * (1 - t))
    }
  }
}

function royal(ctx, t) {
  const jewels = ['#ff3979', '#ffce24', '#46ffe3', '#cc7cff']
  for (let i = 0; i < 22; i++) {
    const x = (i % 2 ? -1 : 1) * (28 + (i * 31) % 79) * t
    const y = t * (190 * t - 110 - (i * 17) % 128)
    shard(ctx, jewels[i % 4], x, y, i + 6 * t, 5, 8)
    if (i % 2) glint(ctx, '#fff5a0', x * 1.1, y - 11, 5)
  }
  ctx.save()
  ctx.translate(15 * t, -230 * t + 265 * t * t)
  ctx.rotate(-0.22 + t * t * 4.2)
  const scale = 0.55 + 0.55 * Math.sin(Math.PI * t)
  ctx.scale(scale, scale)
  polygon(ctx, '#ffae13', -24, 14, -30, -17, -12, -5, 0, -26, 12, -5, 30, -17, 24, 14)
  polygon(ctx, '#fff173', -24, 10, -26, 4, 26, 4, 24, 10)
  shard(ctx, '#ff174c', 0, -2, 0, 6, 10)
  for (const s of [-1, 0, 1]) oval(ctx, '#fff49c', 30 * s, s ? -17 : -26, 4, 4)
  ctx.restore()
}

function blossom(ctx, t) {
  const open = easeOut(clamp(t * 4))
  for (let i = 0; i < 28; i++) {
    const a = i * 2.4 + t * 2.6
    const r = (55 + (i * 17) % 48) * easeOut(t)
    const x = r * Math.cos(a), y = r * Math.sin(a) * 0.78 + 48 * t * (t - 1)
    oval(ctx, i % 2 ? '#ff8ebc' : '#ffdfed', x, y, 3 + 2 * Math.cos(i + t * 9), 8, a + 5 * t)
  }
  const size = open * (1 - t ** 2)
  for (let i = 0; i < 5; i++) {
    const a = i * turn / 5 + t
    const r = 15 * open + 65 * t ** 3
    const x = Math.cos(a) * r, y = Math.sin(a) * r
    oval(ctx, '#ff438e', x, y, 21 * size, 14 * size, a)
    oval(ctx, '#ffb5d5', x, y, 17 * size, 11 * size, a)
  }
  oval(ctx, '#ffbf21', 0, 0, 11 * size, 11 * size)
  glint(ctx, '#fffbd9', 0, 0, 9 * size)
}

function ember(ctx, t) {
  const r = 94 * easeOut(t)
  oval(ctx, '#ff7026', 0, 9, r, r * 0.34, 0, 6 * (1 - t))
  for (let i = 0; i < 26; i++) {
    const x = Math.sin(i * 2.4) * r
    const y = t * (96 * t - 64 - (i * 13) % 133)
    shard(ctx, i % 2 ? '#ffb515' : '#fff39d', x, y, x / 140, 3, 8 * (1 - t))
  }
  for (let i = -3; i <= 3; i++) {
    const x = i * 14 * easeOut(t)
    const bottom = 15 - 70 * t ** 3
    const h = (110 - 16 * Math.abs(i)) * Math.sin(Math.PI * t ** 0.7)
    const tip = x + 11 * Math.sin(i + t * 9)
    polygon(ctx, '#ff4118', x - 15, bottom - 8, tip, bottom - h, x + 15, bottom - 8, x, bottom + 5)
    polygon(ctx, '#ffdd42', x - 10, bottom - 7, tip, bottom - h * 0.68, x + 10, bottom - 7, x, bottom)
  }
}

function orbit(ctx, t) {
  const collapse = 1 - t ** 3
  const r = 29 * easeOut(clamp(t * 5)) * collapse
  oval(ctx, '#0e0729', 0, 0, r, r)
  oval(ctx, '#daaaff', 0, 0, r, r, 0, 3)
  for (let i = 0; i < 3; i++) {
    const radius = r * (1.6 + i * 0.35)
    oval(ctx, ['#83ffff', '#af83ff', '#ffdf69'][i], 0, 0, radius, radius * 0.27,
      t * 3.6 + i * 0.36, 2.5)
  }
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4 + 3 * t + 8 * t ** 3
    const d = (48 + i * 2.35) * (1 - t ** 2)
    glint(ctx, i % 2 ? '#ffe887' : '#acfbff', Math.cos(a) * d, Math.sin(a) * d, 3 + i % 6)
  }
}

function prism(ctx, t) {
  const reach = easeOut(t)
  const inner = 85 * t ** 2
  for (let i = 0; i < 12; i++) {
    const angle = i * turn / 12 + t * 0.7
    const hue = rainbow[i % rainbow.length]
    const outer = (i % 2 ? 87 : 103) * reach
    ctx.save()
    ctx.rotate(angle)
    polygon(ctx, hue, inner, 0, outer * 0.86, -8, outer, 0, outer * 0.86, 8)
    glint(ctx, '#ffffff', outer, 0, 8 * (1 - t))
    shard(ctx, hue, outer * 0.8, 16, 4 * t, 4, 8)
    ctx.restore()
  }
  glint(ctx, '#ffffff', 0, 0, 38 * (1 - t))
}

// Cut each bar across alternating diagonals. At rest the edges fit together
// exactly, then each shard spins away from its own point on the halo.
const fragments = haloBars.flatMap(([x, y, w, h]) => {
  const vertical = h > w
  const count = Math.ceil(Math.max(w, h) / 0.15)
  const length = Math.max(w, h) / count
  const half = Math.min(w, h) / 2
  return Array.from({ length: count }, (_, i) => {
    const offset = (i + 0.5 - count / 2) * length
    const cut = (i % 2 ? 1 : -1) * half * 0.85
    return {
      x: x + (vertical ? 0 : offset), y: -y + (vertical ? offset : 0),
      rotation: vertical ? Math.PI / 2 : 0, length, half,
      left: i ? cut : 0, right: i === count - 1 ? 0 : -cut,
    }
  })
})

function haloShatter(ctx, t) {
  const rise = easeOut(clamp(t / 0.24))
  const split = clamp((t - 0.26) / 0.74)
  const spread = easeOut(split)
  const size = 43 + 71 * rise
  ctx.translate(0, -43 + 31 * rise + 54 * split ** 2)
  ctx.rotate(-0.123)
  for (const [i, f] of fragments.entries()) {
    const angle = Math.atan2(f.y, f.x) + 0.43 * Math.sin(i * 7)
    const d = spread * (35 + (i * 23) % 28)
    const x = f.x * size + d * Math.cos(angle)
    const y = f.y * size + d * Math.sin(angle)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(f.rotation + split * (i % 2 ? -1 : 1) * (3 + i % 5))
    const scale = size * (1 - 0.58 * split)
    ctx.scale(scale, scale)
    const r = f.length / 2, h = f.half
    polygon(ctx, '#63ffda', -r + f.left, -h, r + f.right, -h, r - f.right, h, -r - f.left, h)
    polygon(ctx, '#efffff', -r + f.left, -h, r + f.right, -h, r, -h * 0.42, -r, -h * 0.15)
    polygon(ctx, '#277fe3', -r - f.left, h, r - f.right, h, -r, h * 0.27)
    ctx.restore()
    if (i % 2 === 0) glint(ctx, '#ffffff', x, y, 8 * (1 - split) * rise)
    if (split) shard(ctx, '#afffff', x * 0.65, y * 0.72, i + 6 * split, 2, 6 * (1 - split))
  }
  glint(ctx, '#ffffff', 0, 0, 36 * Math.sin(Math.PI * clamp((t - 0.25) / 0.18)))
}

const animations = { frost, royal, blossom, ember, orbit, prism, exclusive: haloShatter }

// Gameplay and the shop share a centered 240-unit drawing area.
export function drawDeathFrame(ctx, id, t) {
  const { width, height } = ctx.canvas
  ctx.clearRect(0, 0, width, height)
  if (t >= 1 || t < 0 || !animations[id]) return
  ctx.save()
  const scale = Math.min(width, height) / 240
  ctx.translate(width / 2, height / 2)
  ctx.scale(scale, scale)
  ctx.globalAlpha = clamp(t * 12) * clamp((1 - t) * 4)
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 100)
  glow.addColorStop(0, skins[id].color + 'ba')
  glow.addColorStop(1, skins[id].color + '00')
  ctx.fillStyle = glow
  ctx.fillRect(-100, -100, 200, 200)
  animations[id](ctx, t)
  ctx.restore()
}
