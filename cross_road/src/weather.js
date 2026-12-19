export const dayLength = 90
export const transition = 4
const conditions = ['clear', 'rain', 'fog']

// Keep a separate stream for the forecast so changing the weather never changes traffic.
function random(sky) {
  sky.seed = (Math.imul(1664525, sky.seed) + 1013904223) >>> 0
  return sky.seed / 4294967296
}

function schedule(sky) {
  // Shuffle the three conditions without an immediate repeat across shuffles.
  if (!sky.remaining.length) sky.remaining = conditions.slice()
  const choices = sky.remaining.filter((name) => name !== sky.to)
  sky.from = sky.to
  sky.to = choices[Math.floor(random(sky) * choices.length)]
  sky.remaining = sky.remaining.filter((name) => name !== sky.to)
  sky.duration = 16 + 10 * random(sky)
}

export function newWeather(seed) {
  const sky = { seed, remaining: [], elapsed: 0, time: 0 }
  sky.time = random(sky) * dayLength
  schedule(sky)
  sky.from = sky.to
  return sky
}

export function advanceWeather(sky, dt) {
  sky.time += dt
  sky.elapsed += dt
  while (sky.elapsed >= sky.duration) {
    sky.elapsed -= sky.duration
    schedule(sky)
  }
}

export function skyState(sky, weatherEnabled = true) {
  const angle = 2 * Math.PI * (sky.time / dayLength)
  const elevation = Math.sin(angle)
  const t = Math.min(1, sky.elapsed / transition)
  const blend = t * t * (3 - 2 * t)
  const weight = (name) => (sky.from === name ? 1 - blend : 0) + (sky.to === name ? blend : 0)
  const daylight = Math.max(0, Math.min(1, (elevation + 0.28) / 0.72))
  return {
    angle,
    elevation,
    daylight: daylight * daylight * (3 - 2 * daylight),
    twilight: Math.max(0, 1 - Math.abs(elevation - 0.08) / 0.45) ** 2,
    rain: weatherEnabled ? weight('rain') : 0,
    fog: weatherEnabled ? weight('fog') : 0,
    condition: !weatherEnabled ? 'clear' : blend < 0.5 ? sky.from : sky.to,
    phase: elevation > 0.3 ? 'Day' : elevation < -0.24 ? 'Night' : Math.cos(angle) > 0 ? 'Dawn' : 'Dusk',
  }
}
