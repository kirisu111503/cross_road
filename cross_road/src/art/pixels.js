// Pixel art is drawn once at native resolution, then scaled with nearest-neighbor sampling.
export const ink = '#121d40'

export function canvas(width, height) {
  const sheet = document.createElement('canvas')
  sheet.width = width
  sheet.height = height
  const ctx = sheet.getContext('2d')
  ctx.imageSmoothingEnabled = false
  return ctx
}

export function brush(ctx) {
  function box(x, y, w, h, color) {
    ctx.fillStyle = color
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
  }

  function sparkle(x, y, size, color = '#fffde2') {
    box(x - size, y, size * 2 + 1, 1, color)
    box(x, y - size, 1, size * 2 + 1, color)
    if (size > 2) box(x - 1, y - 1, 3, 3, color)
  }
  return { box, sparkle }
}
