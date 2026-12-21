export const defaultTouch = { style: 'arrows', portrait: {}, landscape: {} }
export const controlNames = ['move', 'jump', 'dash']
export const controlRanges = {
  size: { min: 75, max: 140 },
  opacity: { min: 20, max: 100 },
}

export function readTouch(saved) {
  const touch = { style: ['joystick', 'floating'].includes(saved?.style) ? saved.style : 'arrows' }
  for (const orientation of ['portrait', 'landscape']) {
    const positions = {}
    for (const name of controlNames) {
      const savedControl = saved?.[orientation]?.[name]
      if (!savedControl) continue
      const { x, y } = savedControl
      const control = [x, y].every(n => Number.isFinite(n) && n >= 0 && n <= 1) ? { x, y } : {}
      for (const [key, { min, max }] of Object.entries(controlRanges)) {
        const value = savedControl[key]
        if (Number.isFinite(value) && value >= min && value <= max) control[key] = value
      }
      if (Object.keys(control).length) positions[name] = control
    }
    touch[orientation] = positions
  }
  return touch
}

// Store a fraction of the travel available to each control, so at 100%
// its far edge sits inside the screen even when browser toolbars change.
export function relativePosition(left, top, box, area) {
  const ratio = (offset, span) => Math.max(0, Math.min(1, offset / Math.max(1, span)))
  return { x: ratio(left, area.width - box.width), y: ratio(top, area.height - box.height) }
}

export function touchLayout(area, style, positions, autoPlace = false) {
  const { width, height } = area
  const preferred = Math.max(44, Math.min(width * 0.14, height * 0.15))
  const base = Math.max(1, Math.floor(Math.min(74, (width - 24) / 5.6, height / 2.8, preferred)))
  function scaled(name, limit) {
    return Math.max(1, Math.min(Math.floor(limit), Math.round(base * (positions[name]?.size ?? 100) / 100)))
  }
  // Leave room for Jump and Dash to stack beside the pad on narrow screens.
  const actionLimit = Math.min((height - 10) / 2, (width - 12) / 4.55)
  const jump = scaled('jump', actionLimit)
  const dash = scaled('dash', actionLimit)
  const jumpWidth = Math.round(jump * 1.55)
  const column = Math.max(jumpWidth, dash)
  const stick = style !== 'arrows'
  const move = scaled('move', stick
    ? Math.min(height, width - column - 6) / 2.55
    : Math.min((height - 3) / 2, (width - column - 12) / 3))
  const padWidth = stick ? Math.round(move * 2.55) : 3 * move + 6
  const stacked = style !== 'floating' && padWidth + dash + jumpWidth + 16 > width
  function place(name, w, h, dx = 0, dy = 0) {
    const point = !autoPlace && positions[name]
    const left = point?.x != null ? point.x * (width - w) : dx
    const top = point?.y != null ? point.y * (height - h) : height - h - dy
    return { left: Math.round(left), top: Math.round(top), width: w, height: h }
  }
  const boxes = {
    move: place('move', padWidth, stick ? padWidth : 2 * move + 3),
    jump: place('jump', jumpWidth, jump, width - jumpWidth),
    dash: stacked ? place('dash', dash, dash, width - dash, jump + 10)
      : place('dash', dash, dash, width - jumpWidth - dash - 10, dash / 2),
  }
  // Floating movement has no reserved screen space. Only the buttons can collide.
  const fixed = style === 'floating' ? [boxes.jump, boxes.dash] : Object.values(boxes)
  const overlap = fixed.some((a, i, all) => all.slice(i + 1).some(b =>
    a.left < b.left + b.width + 5 && b.left < a.left + a.width + 5 &&
    a.top < b.top + b.height + 5 && b.top < a.top + a.height + 5))
  return { boxes, overlap, sizes: { move, jump, dash } }
}
