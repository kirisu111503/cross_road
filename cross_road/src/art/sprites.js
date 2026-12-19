import { brush, canvas, ink } from './pixels'

const letters = {
  S: [
    '01111110',
    '11111111',
    '11100111',
    '11100000',
    '11111110',
    '01111111',
    '00000111',
    '11100111',
    '11111111',
    '01111110',
  ],
  L: [
    '1110000',
    '1110000',
    '1110000',
    '1110000',
    '1110000',
    '1110000',
    '1110000',
    '1110000',
    '1111111',
    '1111111',
  ],
  I: ['1111', '1111', '1111', '1111', '1111', '1111', '1111', '1111', '1111', '1111'],
  M: [
    '111000111',
    '111101111',
    '111111111',
    '111111111',
    '111010111',
    '111000111',
    '111000111',
    '111000111',
    '111000111',
    '111000111',
  ],
  E: [
    '1111111',
    '1111111',
    '1110000',
    '1110000',
    '1111110',
    '1111110',
    '1110000',
    '1110000',
    '1111111',
    '1111111',
  ],
  O: [
    '01111110',
    '11111111',
    '11100111',
    '11100111',
    '11100111',
    '11100111',
    '11100111',
    '11100111',
    '11111111',
    '01111110',
  ],
  N: [
    '11100111',
    '11100111',
    '11110111',
    '11110111',
    '11111111',
    '11111111',
    '11101111',
    '11101111',
    '11100111',
    '11100111',
  ],
  R: [
    '11111110',
    '11111111',
    '11100111',
    '11100111',
    '11111110',
    '11111110',
    '11101110',
    '11100111',
    '11100111',
    '11100111',
  ],
  A: [
    '00111100',
    '01111110',
    '11100111',
    '11100111',
    '11100111',
    '11111111',
    '11111111',
    '11100111',
    '11100111',
    '11100111',
  ],
  D: [
    '11111100',
    '11111110',
    '11100111',
    '11100111',
    '11100111',
    '11100111',
    '11100111',
    '11100111',
    '11111110',
    '11111100',
  ],
}

export function logo() {
  const ctx = canvas(204, 87)
  const { box, sparkle } = brush(ctx)
  function word(text, top, scale, colors) {
    const width = [...text].reduce((w, c) => w + (c === ' ' ? 3 : letters[c][0].length + 1), -1)
    const start = Math.floor((204 - width * scale) / 2)
    function draw(offset, stroke, color) {
      let x = start
      for (const c of text) {
        if (c === ' ') {
          x += scale * 3
          continue
        }
        const glyph = letters[c]
        glyph.forEach((row, y) => {
          for (let i = 0; i < row.length; i++) {
            if (row[i] === '0') continue
            const left = x + i * scale
            const t = top + y * scale + offset
            box(left - stroke, t - stroke, scale + stroke * 2, scale + stroke * 2, color || colors[y])
            if (!color && glyph[y - 1]?.[i] !== '1') box(left, t, scale, 1, '#fffde6')
            if (!color && glyph[y + 1]?.[i] !== '1') box(left, t + scale - 1, scale, 1, colors[9])
          }
        })
        x += (glyph[0].length + 1) * scale
      }
    }
    draw(5, 3, ink)
    draw(3, 3, ink)
    draw(4, 1, '#39508b')
    draw(0, 3, ink)
    draw(0, 0)
  }
  word('SLIME', 3, 4, [
    '#ffffff',
    '#ffffff',
    '#ffffff',
    '#ffffff',
    '#fffef1',
    '#fffef1',
    '#fffef1',
    '#d9f6ff',
    '#bceaff',
    '#80c5f8',
  ])
  word('ON ROAD', 47, 3, [
    '#fff98a',
    '#fff678',
    '#ffea52',
    '#ffe43c',
    '#ffdf2b',
    '#ffd322',
    '#ffc120',
    '#ffb01f',
    '#ff981f',
    '#f67925',
  ])
  for (const [x, y] of [
    [10, 16],
    [192, 27],
    [7, 64],
    [197, 65],
  ]) {
    sparkle(x, y, 5, ink)
    sparkle(x, y, 4, '#ffdb30')
    sparkle(x, y, 2, '#ffffe2')
  }
  return ctx.canvas
}
