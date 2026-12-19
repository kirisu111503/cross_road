import { brush, ink } from './pixels'

// Draw the loading art locally so it never depends on a game asset arriving.
export function drawSkyline(ctx) {
  const { width, height } = ctx.canvas
  const { box, sparkle } = brush(ctx)
  const sky = ctx.createLinearGradient(0, 0, 0, height)
  sky.addColorStop(0, '#132454')
  sky.addColorStop(0.46, '#3558a3')
  sky.addColorStop(0.76, '#a074bc')
  sky.addColorStop(1, '#ffab7c')
  box(0, 0, width, height, sky)

  // Keep the same skyline when React remounts the screen.
  let seed = 27
  const pick = (n) => {
    seed = (seed * 16807) % 2147483647
    return Math.floor((seed / 2147483647) * n)
  }
  for (let i = 0; i < 150; i++) {
    sparkle(pick(width), pick(105), i % 12 === 0 ? 1 : 0, i % 3 ? '#7d9edc' : '#ffebba')
  }
  for (let i = 0; i < 18; i++) {
    const x = pick(width), y = 66 + pick(49)
    box(x, y, 12 + pick(38), 2, '#ffbcca47')
    box(x + 5, y - 2, 11, 2, '#ffbcca47')
  }
  for (const [layer, color] of ['#695e9c', '#383e7d', ink].entries()) {
    for (let x = 0; x < width;) {
      const w = 9 + pick(20)
      const y = height - 9 - pick(46 - layer * 9)
      box(x, y, w, height - y, color)
      box(x + 3, y - 3, w - 7, 3, color)
      if (pick(4) === 0) {
        box(x + 5, y - 10, 1, 8, color)
        box(x + 5, y - 11, 1, 1, '#ff8792')
      }
      if (layer > 0) {
        box(x, y, w, 1, layer === 1 ? '#847aba' : '#4b558b')
        for (let row = y + 3; row < height; row += 5) {
          for (let col = x + 2; col < x + w - 2; col += 4) {
            if (pick(3)) box(col, row, 2, 2, pick(6) ? '#5163a1' : '#ffd587')
          }
        }
      }
      x += w + pick(5)
    }
  }
}

export function drawTaxi(ctx) {
  const { box } = brush(ctx)
  // Roof sign, cabin and windows.
  box(19, 0, 10, 5, ink)
  box(20, 1, 8, 3, '#fff3a2')
  for (let x = 21; x < 28; x += 2) box(x, 2, 1, 1, ink)
  for (let i = 0; i < 5; i++) {
    box(14 - i * 2, 4 + i * 2, 19 + i * 4, 3, ink)
    box(15 - i * 2, 5 + i * 2, 17 + i * 4, 2, '#ffca28')
  }
  for (let i = 0; i < 4; i++) {
    box(15 - i * 2, 7 + i * 2, 17 + i * 4, 2, '#316397')
    box(15 - i * 2, 7 + i * 2, 17 + i * 4, 1, '#77dafa')
    box(25 - i * 2, 7 + i * 2, 3, 2, '#d9ffff')
  }
  box(20, 7, 3, 8, ink)
  box(15, 6, 17, 1, ink)
  // Body, checkers and lights.
  box(2, 13, 46, 10, ink)
  box(0, 16, 50, 6, ink)
  box(3, 14, 44, 6, '#ffcc24')
  box(4, 14, 42, 1, '#fff584')
  box(3, 20, 44, 2, '#e47722')
  box(2, 16, 4, 3, '#ff5266')
  box(44, 16, 4, 3, '#fff9cc')
  for (let i = 0; i < 7; i++) box(18 + i * 2, 16 + i % 2 * 2, 2, 2, ink)
  for (const x of [7, 34]) {
    box(x, 19, 9, 5, ink)
    box(x + 1, 18, 7, 7, ink)
    box(x + 2, 20, 5, 3, '#96add2')
    box(x + 3, 19, 3, 5, '#96add2')
    box(x + 4, 21, 1, 1, ink)
  }
}
