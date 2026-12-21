import { readTouch } from './touchLayout.js'

export const fpsLimits = [30, 60, 120, 0] // Zero leaves pacing to requestAnimationFrame.
export const defaultGraphics = { quality: 'High', shadows: true, weather: true, fpsLimit: 0, showFps: false }

// The 3D canvas can run below screen resolution while the HTML controls stay sharp.
export const presets = {
  Low: {
    scale: 0.65,
    maxRatio: 0.8,
    pixels: 720000,
    far: 64,
    lanes: 9,
    drops: 500,
    ripples: 0,
    fireflies: 0,
  },
  Medium: {
    scale: 0.85,
    maxRatio: 1.1,
    pixels: 1440000,
    far: 94,
    lanes: 12,
    drops: 1200,
    ripples: 480,
    fireflies: 90,
  },
  High: {
    scale: 1,
    maxRatio: 1.5,
    pixels: 2400000,
    far: 185,
    lanes: 16,
    drops: 2200,
    ripples: 2200,
    fireflies: 180,
  },
}

export function pixelRatio(preset, width, height, deviceRatio) {
  return Math.min(deviceRatio * preset.scale, preset.maxRatio, Math.sqrt(preset.pixels / (width * height)))
}

export function parsePreferences(json) {
  const settings = { ...defaultGraphics, winnerSounds: false, touch: readTouch() }
  try {
    const saved = JSON.parse(json)
    if (saved?.touch) settings.touch = readTouch(saved.touch)
    if (Object.keys(presets).includes(saved?.quality)) settings.quality = saved.quality
    if (fpsLimits.includes(saved?.fpsLimit)) settings.fpsLimit = saved.fpsLimit
    for (const key of ['shadows', 'weather', 'winnerSounds', 'showFps']) {
      if (typeof saved?.[key] === 'boolean') settings[key] = saved[key]
    }
  } catch {
    // Fall back to the original rendering and audio settings.
  }
  return settings
}
