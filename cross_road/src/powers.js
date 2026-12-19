export const maxDashes = 5
export const maxFlight = 3
export const maxLives = 5
export const powerIcons = {
  heart: 'M2 2h4v1h1v1h2V3h1V2h4v2h2v5h-2v2h-2v2h-2v2H6v-2H4v-2H2V9H0V4h2z',
  shield: 'M7 0h2v1h3v1h3v7h-1v2h-2v2h-2v2H9v1H7v-1H6v-2H4v-2H2V9H1V2h3V1h3zM8 3v10h1v-2h2V9h1V5h-2V4H9V3z',
  dash: 'M8 1h6l-4 5h4L4 16l2-6H2z',
  wings: 'M0 2h3v1h2v1h2v2h2V4h2V3h2V2h3v4h-4v1h3v2h-4v1h2v2h-3v2H6v-2H3v-2h2V9H1V7h3V6H0z',
  armor: 'M3 1h3v2h4V1h3v3h2v4h-2v7H3V8H1V4h2zM5 7v2h6V7zM5 11v1h6v-1z',
  clock:
    'M5 0h6v2H9v1h3v1h2v2h1v7h-2v2h-2v1H5v-1H3v-2H1V6h1V4h2V3h3V2H5zM5 5v1H4v1H3v5h2v2h6v-2h2V7h-1V6h-1V5zM7 6h2v3h2v2H7z',
}
export const powers = {
  life: { icon: 'heart', color: '#ff507a', label: '+1 life', spawnChance: 0.1 },
  armor: { icon: 'armor', color: '#ffb532', label: 'Armor', duration: 10, spawnChance: 0.4 },
  immunity: { icon: 'shield', color: '#42dfff', label: 'Immune', duration: 3, spawnChance: 0.1 },
  dash: { icon: 'dash', color: '#99ed46', label: '+1 dash', spawnChance: 0.8 },
  flight: { icon: 'wings', color: '#ff8ae2', label: 'Fly Boost', duration: maxFlight, spawnChance: 0.3 },
  slow: { icon: 'clock', color: '#c793ff', label: 'Traffic −30%', duration: 5, spawnChance: 0.6 },
}
export const notices = {
  ...powers,
  blocked: { ...powers.armor, label: 'Hit blocked' },
  full: { ...powers.dash, label: 'Dashes full' },
  noDashes: { icon: 'dash', color: '#ff8e99', label: 'Out of dashes!' },
  dashCooldown: { icon: 'dash', color: '#ffdb39', label: 'Dash in' },
  flightFull: { ...powers.flight, label: 'Fly Boost full' },
  noFlight: { icon: 'wings', color: '#ff8e99', label: 'Fly Boost empty' },
  heartsFull: { ...powers.life, label: 'Hearts full' },
}

export function fullNotice(g, type) {
  if (type === 'life' && g.hearts >= maxLives) return 'heartsFull'
  if (type === 'dash' && g.dashes >= maxDashes) return 'full'
  if (type === 'flight' && g.flight >= maxFlight) return 'flightFull'
}

// Dash and slow cover opposite ends of one roll. Their ranges overlap, so
// at least one appears without rerolling life, immunity or armor.
export function placeBubbles(streets, random) {
  const common = random()
  const types = Object.keys(powers).filter((type) => {
    if (type === 'dash') return common < powers.dash.spawnChance
    if (type === 'slow') return common >= 1 - powers.slow.spawnChance
    return random() < powers[type].spawnChance
  })
  const spots = [...streets]
  const bubbles = []
  for (const type of types) {
    const index = Math.floor(random() * spots.length)
    const [street] = spots.splice(index, 1)
    const side = random() < 0.5 ? -1 : 1
    const x = side * (street === streets[0] ? 1 : 1 + Math.floor(random() * 3))
    const y = street.start + Math.floor(random() * street.count)
    bubbles.push({ type, x, y, collectedAt: null })
  }
  return bubbles
}

export function collectBubbles(g, onPickup) {
  for (const bubble of g.bubbles) {
    if (bubble.collectedAt !== null || Math.abs(g.y - bubble.y) > 0.55) continue
    if (Math.hypot(g.x - bubble.x, g.y - bubble.y) > 0.55) continue
    const { type } = bubble
    const full = fullNotice(g, type)
    if (full) {
      // Repeated full-reserve notices should not hide feedback for a rejected move.
      if (g.noticeTime > 0 && ['noDashes', 'dashCooldown', 'noFlight'].includes(g.notice)) continue
      g.notice = full
      g.noticeTime = 0.65
      continue
    }
    if (type === 'life') g.hearts++
    else if (type === 'dash') g.dashes++
    else {
      g[type] = powers[type].duration
      if (type === 'immunity') g.bubbleProtection = true
    }
    bubble.collectedAt = g.time
    g.notice = type
    g.noticeTime = 1.15
    onPickup?.(type)
  }
}
