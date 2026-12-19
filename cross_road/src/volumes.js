export const defaults = { music: 35, ambience: 70, effects: 60 }

// Preserve the original mix at the defaults, with headroom above each one.
const original = { music: 0.105, ambience: 1, effects: 0.45 }
export function gainFor(channel, percent) {
  return original[channel] * (percent / defaults[channel])
}

export function parseVolumes(json) {
  const levels = { ...defaults }
  try {
    const saved = JSON.parse(json)
    for (const key of Object.keys(levels)) {
      const value = saved?.[key]
      if (Number.isInteger(value) && value >= 0 && value <= 100) levels[key] = value
    }
  } catch {
    // Ignore malformed saved preferences.
  }
  return levels
}
