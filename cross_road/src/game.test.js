import test from 'node:test'
import assert from 'node:assert/strict'
import { ambientMix, syncRoundAudio } from './ambience.js'
import { maxDashes, placeBubbles, powers } from './powers.js'
import { createFramePacer, createFpsMeter } from './frameTiming.js'
import { defaults, gainFor, parseVolumes } from './volumes.js'
import { defaultGraphics, parsePreferences, pixelRatio, presets } from './preferences.js'
import { bound, lives, moveSpeed, newGame, pause, press, roads, step } from './game.js'
import { advanceWeather, dayLength, newWeather, skyState, transition } from './weather.js'
import { trackAssets } from './gameAssets.js'

test('parallel downloads count cumulative bytes once and report decoding separately', async () => {
  let latest
  const track = trackAssets([800, 200], (progress) => { latest = progress })
  assert.deepEqual(latest, { loaded: 0, total: 2, loadedBytes: 0, totalBytes: 1000 })
  let report, finish
  const large = track(0, (progress) => {
    report = progress
    return new Promise((resolve) => { finish = resolve })
  })
  report({ loaded: 100 })
  await track(1, async () => 'cached')
  report({ loaded: 500 })
  report({ loaded: 500 })
  assert.equal(latest.loadedBytes, 700)
  report({ loaded: 800 })
  assert.equal(latest.loadedBytes, 1000)
  assert.equal(latest.loaded, 1)
  finish('ready')
  assert.equal(await large, 'ready')
  assert.deepEqual(latest, { loaded: 2, total: 2, loadedBytes: 1000, totalBytes: 1000 })
})

const dt = 1 / 120

function advance(g, seconds) {
  for (let i = 0; i < Math.round(seconds / dt); i++) step(g, dt)
}

function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}

function emptyRoad() {
  const g = newGame()
  g.lanes = []
  g.bubbles = []
  return g
}

function pickup(g, type) {
  const bubble = { type, x: g.x, y: g.y, collectedAt: null }
  g.bubbles.push(bubble)
  step(g, dt)
  return bubble
}

test('five dashes per run, charged only on launch, with no free refill on death or level change', () => {
  const g = emptyRoad()
  assert.equal(g.dashes, 5)
  g.finish = 40
  press(g, 'q', 'dash')
  pause(g)
  assert.equal(g.dashes, 5)
  g.state = 'running'
  for (let i = 0; i < maxDashes; i++) {
    press(g, 'q', 'dash')
    step(g, dt)
    assert.equal(g.dashes, maxDashes - i - 1)
    press(g, 'q', 'dash')
    advance(g, 3)
    assert.equal(g.y, 3 * (i + 1))
  }
  press(g, 1, 'dash')
  advance(g, 4)
  assert.equal(g.y, 15)
  assert.equal(g.dashes, 0)
  g.lanes = [{ row: 15, spacing: 7, offset: 0, speed: 0, model: 0 }]
  assert.equal(step(g, dt), 'hit')
  advance(g, 0.7)
  assert.equal(g.y, 0)
  assert.equal(g.dashes, 0)
  g.y = g.finish
  assert.equal(step(g, dt), 'clear')
  assert.equal(newGame(g.score, g.hearts, seeded(7), g).dashes, 0)
  assert.equal(newGame(0, lives, seeded(7), { environment: g.environment }).dashes, 5)
})

test('empty dash attempts refresh a warning without moving or queuing a dash', () => {
  const g = emptyRoad()
  g.dashes = 1
  press(g, 'KeyQ', 'dash')
  step(g, dt)
  assert.equal(g.dashes, 0)
  assert.equal(g.notice, null)
  press(g, 'KeyQ', 'dash')
  assert.equal(g.notice, 'noDashes')
  advance(g, 1)
  assert.ok(g.noticeTime > 0)
  const remaining = g.noticeTime
  press(g, 42, 'dash')
  assert.ok(g.noticeTime > remaining)
  advance(g, 2)
  assert.equal(g.noticeTime, 0)
  assert.equal(g.y, 3)
  pickup(g, 'life')
  press(g, 42, 'dash')
  step(g, dt)
  assert.equal(g.notice, 'noDashes')
  assert.equal(g.queued, null)
  assert.equal(g.move, null)
  pickup(g, 'dash')
  assert.equal(g.notice, 'dash')
  assert.equal(g.dashes, 1)
  press(g, 'KeyQ', 'dash')
  advance(g, 0.2)
  assert.equal(g.y, 6)
})

test('even when all other rolls miss, dash and slow cover every level', () => {
  const streets = newGame(0, lives, seeded(42)).streets
  for (const [roll, expected] of [
    [0, ['dash']],
    [0.4, ['dash', 'slow']],
    [0.8, ['slow']],
    [0.999, ['slow']],
  ]) {
    const rolls = [roll]
    const bubbles = placeBubbles(streets, () => rolls.shift() ?? 0.999)
    assert.deepEqual(bubbles.map((b) => b.type), expected)
  }
})

test('every level has pickups, with life and immunity each appearing on 10% of levels', () => {
  const random = seeded(123)
  const levels = 10000
  const counts = { life: 0, immunity: 0, armor: 0, slow: 0, dash: 0, flight: 0 }
  for (let n = 0; n < levels; n++) {
    const { bubbles } = newGame(0, lives, random)
    assert.ok(bubbles.length >= 1)
    for (const bubble of bubbles) counts[bubble.type]++
  }
  const expected = { life: 0.1, immunity: 0.1, armor: 0.4, slow: 0.6, dash: 0.8, flight: 0.3 }
  for (const [type, chance] of Object.entries(expected)) {
    assert.ok(Math.abs(counts[type] / levels - chance) < 0.02, type)
  }
})

test('each pickup appears at most once in an active lane on a separate road', () => {
  const random = seeded(99)
  for (let n = 0; n < 100; n++) {
    const g = newGame(0, lives, random)
    assert.equal(new Set(g.bubbles.map((b) => b.type)).size, g.bubbles.length)
    const occupiedRoads = new Set()
    for (const b of g.bubbles) {
      assert.ok(Math.abs(b.x) >= 1 && Math.abs(b.x) <= bound && b.y > 0 && b.y < g.finish)
      assert.ok(g.lanes.some((lane) => lane.row === b.y && lane.speed !== 0))
      occupiedRoads.add(g.streets.find((s) => b.y >= s.start && b.y < s.start + s.count))
    }
    assert.equal(occupiedRoads.size, g.bubbles.length)
  }
})

test('a heart can be collected in a traffic gap, but the next car still hits', () => {
  const g = newGame(0, lives - 1, seeded(42))
  const lane = g.lanes[0]
  const heart = { type: 'life', x: 1, y: lane.row, collectedAt: null }
  g.bubbles = [heart]
  g.x = heart.x
  g.y = heart.y
  lane.offset = heart.x - lane.spacing / 2
  step(g, dt)
  assert.equal(g.hearts, lives)
  assert.equal(heart.collectedAt, g.time)
  lane.offset = g.x
  assert.equal(step(g, dt), 'hit')
  assert.equal(g.hearts, lives - 1)
})

test('hearts cap at five and wait for damage before popping once', () => {
  const g = emptyRoad()
  assert.equal(g.hearts, 5)
  assert.equal(newGame(1, 6).hearts, 5)
  const heart = pickup(g, 'life')
  const pops = []
  const listen = (type) => pops.push(type)
  step(g, dt, listen)
  assert.equal(g.notice, 'heartsFull')
  assert.equal(heart.collectedAt, null)
  assert.equal(g.hearts, 5)
  assert.deepEqual(pops, [])
  g.hearts--
  step(g, dt, listen)
  const collected = g.time
  step(g, dt, listen)
  assert.equal(heart.collectedAt, collected)
  assert.equal(g.hearts, 5)
  assert.deepEqual(pops, ['life'])
})

test('each power emits one pop on collection, even if a car breaks armor on the same step', () => {
  for (const type of Object.keys(powers)) {
    const g = emptyRoad()
    const pops = []
    const listen = (power) => pops.push(power)
    g.hearts--
    g.dashes--
    g.flight--
    g.bubbles.push({ type, x: 0, y: 0, collectedAt: null })
    if (type === 'armor') g.lanes.push({ row: 0, spacing: 7, offset: 0, speed: 0, model: 0 })
    step(g, dt, listen)
    step(g, dt, listen)
    assert.deepEqual(pops, [type])
    if (type === 'armor') assert.equal(g.notice, 'blocked')
  }
})

test('lightning waits for a free slot and a collected heart cannot be farmed on respawn', () => {
  const g = emptyRoad()
  const lightning = pickup(g, 'dash')
  assert.equal(g.notice, 'full')
  assert.equal(lightning.collectedAt, null)
  assert.equal(g.dashes, 5)
  g.dashes = 4
  step(g, dt)
  assert.equal(g.dashes, 5)
  g.dashes = 0
  advance(g, 1)
  assert.equal(g.dashes, 0)
  pickup(g, 'dash')
  assert.equal(g.dashes, 1)
  g.hearts--
  pickup(g, 'life')
  assert.equal(g.hearts, lives)
  g.y = 1
  g.lanes = [{ row: 1, spacing: 7, offset: 0, speed: 0, model: 0 }]
  assert.equal(step(g, dt), 'hit')
  advance(g, 1)
  assert.equal(g.hearts, lives - 1)
  assert.equal(g.dashes, 1)
})

test('immunity protects armor for three seconds, then armor absorbs a single continuous contact', () => {
  const g = emptyRoad()
  pickup(g, 'armor')
  pickup(g, 'immunity')
  g.lanes = [{ row: 0, spacing: 7, offset: 0, speed: 0, model: 0 }]
  advance(g, 3 - dt)
  assert.ok(g.armor > 0 && g.immunity > 0)
  step(g, dt)
  assert.equal(g.armor, 0)
  assert.equal(g.notice, 'blocked')
  advance(g, 1)
  assert.equal(g.hearts, lives)
  g.x = 2
  step(g, dt)
  g.x = 0
  assert.equal(step(g, dt), 'hit')
  assert.equal(g.hearts, lives - 1)
})

test('armor expires after ten seconds and timed rewards freeze on pause', () => {
  const g = emptyRoad()
  pickup(g, 'armor')
  advance(g, 1)
  pickup(g, 'slow')
  pause(g)
  const before = structuredClone(g)
  advance(g, 12)
  assert.deepEqual(g, before)
  g.state = 'running'
  advance(g, 9 - 2 * dt)
  assert.ok(g.armor > 0)
  g.lanes = [{ row: 0, spacing: 7, offset: 0, speed: 0, model: 0 }]
  assert.equal(step(g, dt), 'hit')
  assert.equal(g.armor, 0)
})

test('slow time moves cars at 70 percent for five seconds and leaves player speed unchanged', () => {
  const slow = emptyRoad(),
    normal = emptyRoad()
  pickup(slow, 'slow')
  step(normal, dt)
  for (const g of [slow, normal]) {
    g.finish = 50
    g.lanes = [{ row: 35, spacing: 50, offset: 0, speed: 2, model: 0 }]
    press(g, 'w', 'up')
    advance(g, 5)
  }
  assert.equal(slow.slow, 0)
  assert.equal(slow.y, normal.y)
  assert.ok(Math.abs(slow.lanes[0].offset - 7) < 1e-8)
  advance(slow, 1)
  assert.ok(Math.abs(slow.lanes[0].offset - 9) < 1e-8)
})

test('graphics and winner sound preferences restore independently, including disabled options', () => {
  const original = { ...defaultGraphics, winnerSounds: false }
  assert.deepEqual(parsePreferences(null), original)
  assert.deepEqual(parsePreferences('broken'), original)
  const saved = {
    quality: 'Low',
    shadows: false,
    weather: false,
    winnerSounds: true,
    showFps: true,
    fpsLimit: 60,
  }
  assert.deepEqual(parsePreferences(JSON.stringify(saved)), saved)
  assert.deepEqual(parsePreferences('{"quality":"constructor","weather":"false","shadows":false}'), {
    ...original,
    shadows: false,
  })
  assert.deepEqual({ ...saved, ...defaultGraphics }, { ...original, winnerSounds: true })
})

test('frame settings accept the four limits and safely upgrade older saved preferences', () => {
  for (const fpsLimit of [30, 60, 120, 0]) {
    const saved = parsePreferences(JSON.stringify({ showFps: true, fpsLimit }))
    assert.equal(saved.fpsLimit, fpsLimit)
    assert.equal(saved.showFps, true)
  }
  const older = parsePreferences('{"quality":"Medium","shadows":false}')
  assert.equal(older.fpsLimit, 0)
  assert.equal(older.showFps, false)
  assert.equal(older.shadows, false)
  assert.deepEqual(parsePreferences('{"fpsLimit":90,"showFps":"false"}'), parsePreferences(null))
})

test('frame pacing holds the target across different refresh rates and never invents frames', () => {
  for (const hz of [60, 90, 120, 144, 165, 240]) {
    for (const limit of [30, 60, 120, 0]) {
      const due = createFramePacer(limit)
      let renders = 0
      for (let i = 0; i < hz * 10; i++) if (due((i * 1000) / hz)) renders++
      assert.equal(renders, 10 * Math.min(limit || hz, hz), limit + ' FPS on ' + hz + ' Hz')
    }
  }
})

test('counter samples actual rendered frames and pacing avoids catch-up bursts after stalls', () => {
  const samples = []
  const count = createFpsMeter((fps) => samples.push(fps))
  const due = createFramePacer(30)
  for (let i = 0; i <= 120; i++) {
    const now = (i * 1000) / 120
    if (due(now)) count(now)
  }
  assert.deepEqual(samples, [30, 30])
  assert.equal(due(6000), true)
  assert.equal(due(6008), false)
  const slower = createFpsMeter((fps) => samples.push(fps))
  for (let i = 0; i <= 10; i++) slower(i * 50)
  assert.equal(samples.at(-1), 20)
})

test('lower quality presets reduce render resolution, distance and particle counts', () => {
  const { Low, Medium, High } = presets
  for (const screen of [
    [960, 600, 1],
    [390, 844, 3],
    [3840, 2160, 2],
  ]) {
    const ratios = [Low, Medium, High].map((preset) => pixelRatio(preset, ...screen))
    assert.ok(ratios[0] > 0 && ratios[0] < ratios[1] && ratios[1] < ratios[2])
    assert.ok(ratios[0] ** 2 * screen[0] * screen[1] <= Low.pixels + 1)
  }
  for (const key of ['far', 'lanes', 'drops', 'ripples', 'fireflies']) {
    assert.ok(Low[key] < Medium[key] && Medium[key] < High[key])
  }
})

test('weather off clears rain and fog without resetting daylight or changing the forecast', () => {
  const sky = { ...newWeather(7), from: 'rain', to: 'fog', elapsed: transition / 2 }
  const forecast = skyState(sky)
  const clear = skyState(sky, false)
  assert.deepEqual(clear, { ...forecast, condition: 'clear', rain: 0, fog: 0 })
  assert.equal(ambientMix('City', clear).rain, 0)
  assert.deepEqual(skyState(sky, true), forecast)
})

test('volume settings preserve zero, reject invalid values and fall back per channel', () => {
  assert.deepEqual(parseVolumes(null), defaults)
  assert.deepEqual(parseVolumes('corrupt'), defaults)
  const saved = { music: 0, ambience: 100, effects: 27 }
  assert.deepEqual(parseVolumes(JSON.stringify(saved)), saved)
  assert.deepEqual(parseVolumes('{"music":-1,"effects":101,"ambience":25}'), { ...defaults, ambience: 25 })
  assert.deepEqual(parseVolumes('{"effects":"50","music":null}'), defaults)
})

test('each slider can silence its source and defaults preserve the original balance', () => {
  for (const [channel, gain] of Object.entries({ music: 0.105, ambience: 1, effects: 0.45 })) {
    assert.equal(gainFor(channel, 0), 0)
    assert.equal(gainFor(channel, defaults[channel]), gain)
    assert.ok(gainFor(channel, 100) > gain)
    if (channel !== 'ambience') assert.ok(gainFor(channel, 100) <= 1)
  }
})

test('wins and final losses keep audio running through the next round without restarting music', () => {
  for (const outcome of ['clear', 'over']) {
    const calls = []
    const music = {
      paused: false,
      muted: false,
      play: async () => calls.push('restart'),
      pause: () => calls.push('stop music'),
    }
    const ambience = { play: (env) => calls.push(env), pause: () => calls.push('stop ambience') }
    const g = newGame(0, 1, seeded(18))
    if (outcome === 'clear') g.y = g.finish
    else {
      g.y = 1
      g.lanes = [{ row: 1, model: 0, spacing: 6, speed: 0, offset: 0 }]
    }
    advance(g, 1)
    assert.equal(g.state, outcome)
    syncRoundAudio(music, ambience, g, false)
    const next = newGame(g.score, lives, seeded(23), g)
    syncRoundAudio(music, ambience, next, false)
    assert.deepEqual(calls, [g.environment, next.environment])
  }
})

test('pause, mute and backgrounding still suspend audio and an interrupted track can resume', () => {
  const calls = []
  const music = {
    paused: true,
    muted: false,
    play: async () => calls.push('music'),
    pause: () => calls.push('pause'),
  }
  const ambience = { play: (env) => calls.push(env), pause: () => calls.push('suspend') }
  const game = { state: 'paused', environment: 'Forest' }
  syncRoundAudio(music, ambience, game, false)
  game.state = 'clear'
  syncRoundAudio(music, ambience, game, true)
  music.muted = true
  syncRoundAudio(music, ambience, game, false)
  music.muted = false
  game.state = 'running'
  syncRoundAudio(music, ambience, game, false)
  assert.deepEqual(calls, ['pause', 'suspend', 'pause', 'suspend', 'pause', 'suspend', 'music', 'Forest'])
})

test('each environment has a distinct mix by day and night', () => {
  const day = { daylight: 1, twilight: 0, rain: 0, fog: 0 }
  const night = { ...day, daylight: 0 }
  const city = ambientMix('City', day)
  const forest = ambientMix('Forest', day)
  const farm = ambientMix('Countryside', day)
  assert.ok(city.traffic > ambientMix('City', night).traffic)
  assert.equal(city.birds + city.crickets, 0)
  assert.equal(farm.traffic + forest.traffic, 0)
  assert.ok(forest.birds > farm.birds && farm.birds > 0)
  assert.ok(farm.wind > forest.wind)
  for (const env of ['Forest', 'Countryside']) {
    assert.equal(ambientMix(env, night).birds, 0)
    assert.equal(ambientMix(env, day).crickets, 0)
    assert.ok(ambientMix(env, night).crickets > 0)
  }
})

test('rain follows the visual fade and fog softens distant sounds', () => {
  const sky = { ...newWeather(88), time: dayLength / 4, from: 'clear', to: 'rain', elapsed: 0 }
  const mix = () => ambientMix('Forest', skyState(sky))
  const dry = mix()
  assert.equal(dry.rain, 0)
  advanceWeather(sky, transition / 2)
  const shower = mix()
  advanceWeather(sky, transition / 2)
  const wet = mix()
  assert.ok(shower.rain > 0 && shower.rain < wet.rain)
  assert.ok(dry.birds > shower.birds && shower.birds > wet.birds)
  sky.time = dayLength * 0.75
  assert.ok(mix().rain > wet.rain)
  sky.to = 'fog'
  assert.equal(mix().rain, 0)
  assert.ok(mix().cutoff < dry.cutoff)
})

test('a full day passes through dawn, daylight, dusk and night', () => {
  const sky = newWeather(312)
  sky.time = 0
  for (const phase of ['Dawn', 'Day', 'Dusk', 'Night', 'Dawn']) {
    const state = skyState(sky)
    assert.equal(state.phase, phase)
    if (phase === 'Day') assert.equal(state.daylight, 1)
    if (phase === 'Night') assert.equal(state.daylight, 0)
    advanceWeather(sky, dayLength / 4)
  }
})

test('each weather shuffle visits all three conditions with smooth transitions and no repeats', () => {
  const sky = newWeather(504)
  const weights = () => {
    const { rain, fog } = skyState(sky)
    return { rain, fog, clear: 1 - rain - fog }
  }
  for (let batch = 0; batch < 10; batch++) {
    const seen = new Set()
    for (let i = 0; i < 3; i++) {
      const old = sky.to
      seen.add(old)
      assert.ok(sky.duration >= 16 && sky.duration <= 26)
      advanceWeather(sky, sky.duration - sky.elapsed)
      assert.notEqual(sky.to, old)
      assert.equal(weights()[old], 1)
      advanceWeather(sky, transition / 2)
      assert.equal(weights()[old], 0.5)
      assert.equal(weights()[sky.to], 0.5)
      advanceWeather(sky, transition / 2)
      assert.equal(weights()[sky.to], 1)
    }
    assert.deepEqual(seen, new Set(['clear', 'rain', 'fog']))
  }
})

test('weather continues after a collision and into the next environment, freezing during pause', () => {
  const g = newGame(0, lives, seeded(12))
  const start = g.weather.time
  g.lanes = [{ row: 1, model: 0, spacing: 6, speed: 0, offset: 0 }]
  g.y = 1
  advance(g, 1)
  assert.ok(g.immunity > 0)
  assert.ok(Math.abs(g.weather.time - start - 1) < 1e-8)
  pause(g)
  const frozen = structuredClone(g.weather)
  advance(g, 5)
  assert.deepEqual(g.weather, frozen)
  g.state = 'running'
  g.y = g.finish
  assert.equal(step(g, dt), 'clear')
  const next = newGame(g.score, g.hearts, seeded(22), g)
  assert.deepEqual(next.weather, g.weather)
  advance(next, 1)
  assert.ok(next.weather.time > g.weather.time)
})

test('held movement runs at a constant speed across lane boundaries without hopping', () => {
  const g = emptyRoad()
  press(g, 'w', 'up')
  advance(g, 0.5)
  for (let i = 0; i < 240; i++) {
    const before = g.y
    step(g, dt)
    assert.ok(Math.abs(g.y - before - moveSpeed * dt) < 0.00001)
    assert.equal(g.height, 0)
    assert.equal(g.move, null)
  }
  assert.ok(g.stride > 0 && g.motion > 0.99)
})

test('release stops at a fractional position, and even a short tap moves less than a lane', () => {
  const g = emptyRoad()
  press(g, 'd', 'right')
  advance(g, 0.35)
  g.held.clear()
  const released = g.x
  advance(g, 0.4)
  const stopped = g.x
  assert.ok(stopped > released && stopped - released < 0.15)
  assert.ok(stopped > 1.2 && stopped < 1.8)
  advance(g, 0.4)
  assert.equal(g.x, stopped)
  press(g, 'a', 'left')
  g.held.clear()
  advance(g, 0.2)
  assert.ok(g.x < stopped && g.x > stopped - 0.1)
})

test('diagonals are normalized, opposite keys cancel, and direction changes mid-stride', () => {
  const g = emptyRoad()
  press(g, 'w', 'up')
  press(g, 'a', 'left')
  press(g, 'ArrowUp', 'up')
  advance(g, 0.4)
  assert.ok(Math.abs(Math.hypot(g.vx, g.vy) - moveSpeed) < 0.01)
  assert.ok(Math.abs(g.x + g.y) < 1e-6)
  press(g, 's', 'down')
  advance(g, 0.4)
  assert.ok(Math.abs(g.vy) < 0.01)
  g.held.delete('a')
  press(g, 'd', 'right')
  advance(g, 0.06)
  assert.ok(g.vx > 0)
  advance(g, 3)
  assert.equal(g.x, bound)
  assert.equal(g.vx, 0)
})

test('camera trails movement, recenters after dragging and stays level during a jump', () => {
  const g = emptyRoad()
  press(g, 'd', 'right')
  g.look = 1
  advance(g, 0.17)
  assert.ok(g.viewX > 0 && g.viewX < g.x)
  assert.ok(g.orbit > 0 && g.orbit < 1)
  g.look = 0
  g.held.clear()
  advance(g, 1)
  assert.ok(g.orbit < 0.001 && Math.abs(g.viewX - g.x) < 0.01)
  press(g, 'Space', 'jump')
  advance(g, 0.22)
  assert.ok(g.height > 1 && g.view > 0 && g.view < g.y)
})

test('jump clears a car, supports lateral steering and resumes held movement', () => {
  const g = newGame()
  g.bubbles = []
  g.lanes = [{ row: 1, model: 0, spacing: 6, speed: 0, offset: 0 }]
  press(g, 'Space', 'jump')
  advance(g, 0.2)
  g.held.delete('Space')
  press(g, 'd', 'right')
  advance(g, 0.3)
  assert.equal(g.flight, 3)
  assert.ok(g.x > 0.5 && g.y === 2)
  assert.equal(g.hearts, lives)
  assert.equal(g.height, 0)
  assert.ok(g.vx > 4 && g.landing > 0)
})

test('holding jump flies over traffic and releasing saves unused flight time', () => {
  const g = emptyRoad()
  g.lanes = [1, 2, 3, 4, 5].map((row) => ({ row, spacing: 7, offset: 0, speed: 0, model: 0 }))
  press(g, 'Space', 'jump')
  advance(g, 0.225)
  assert.equal(g.flight, 3)
  advance(g, 0.8)
  assert.ok(g.move.flying && g.height > 1)
  press(g, 'd', 'right')
  advance(g, 0.2)
  assert.ok(g.x > 0.5 && g.y > 5)
  g.held.delete('Space')
  advance(g, 0.3)
  assert.equal(g.height, 0)
  assert.equal(g.move, null)
  assert.equal(g.hearts, lives)
  assert.ok(Math.abs(g.flight - 2) < 1e-8)
  const saved = g.flight
  g.lanes = []
  g.held.clear()
  advance(g, 5)
  assert.equal(g.flight, saved)
  g.lanes = [{ row: g.y, spacing: 7, offset: g.x, speed: 0, model: 0 }]
  assert.equal(step(g, dt), 'hit')
  advance(g, 1)
  assert.equal(g.flight, saved)
  assert.equal(newGame(1, g.hearts, seeded(12), g).flight, saved)
})

test('flight runs out after three seconds and only Fly Boost restores it', () => {
  const g = emptyRoad()
  assert.equal(pickup(g, 'flight').collectedAt, null)
  assert.equal(g.notice, 'flightFull')
  g.bubbles = []
  press(g, 1, 'jump')
  advance(g, 0.225 + 3)
  assert.equal(g.flight, 0)
  advance(g, 1)
  assert.equal(g.move, null)
  assert.equal(g.height, 0)
  assert.ok(Math.abs(g.y - (2 + 3 * moveSpeed)) < 1e-8)
  const next = newGame(1, g.hearts, seeded(12), g)
  assert.equal(next.flight, 0)
  next.lanes = []
  next.bubbles = []
  press(next, 3, 'jump')
  advance(next, 0.6)
  assert.equal(next.notice, 'noFlight')
  assert.equal(next.y, 2)
  assert.equal(next.height, 0)
  pickup(next, 'dash')
  assert.equal(next.flight, 0)
  pickup(next, 'flight')
  assert.equal(next.flight, 3)
  assert.equal(next.notice, 'flight')
})

test('a midair refill cannot extend one continuous flight beyond three seconds', () => {
  const g = emptyRoad()
  press(g, 'Space', 'jump')
  advance(g, 1.225 - dt)
  pickup(g, 'flight')
  assert.equal(g.flight, 3)
  advance(g, 2.3)
  assert.equal(g.move, null)
  assert.ok(Math.abs(g.flight - 1) < 1e-8)
})

test('pausing stops flight consumption and clears the held control', () => {
  const g = emptyRoad()
  press(g, 1, 'jump')
  advance(g, 0.75)
  const left = g.flight
  pause(g)
  advance(g, 5)
  assert.equal(g.flight, left)
  g.state = 'running'
  advance(g, 0.5)
  assert.equal(g.height, 0)
  assert.equal(g.flight, left)
})

test('early dash attempts show the remaining cooldown without resetting it or queuing a dash', () => {
  const g = emptyRoad()
  press(g, 'KeyQ', 'dash')
  advance(g, 0.5)
  press(g, 1, 'dash')
  assert.equal(g.notice, 'dashCooldown')
  assert.equal(g.noticeTime, g.wait)
  advance(g, 1)
  assert.equal(g.noticeTime, g.wait)
  const left = g.wait
  press(g, 'KeyQ', 'dash')
  assert.equal(g.wait, left)
  assert.equal(g.queued, null)
  pause(g)
  advance(g, 2)
  assert.equal(g.noticeTime, left)
  g.state = 'running'
  advance(g, 1.6)
  assert.equal(g.noticeTime, 0)
  assert.equal(g.dashes, 4)
  assert.equal(g.y, 3)
})

test('dash skips traffic, has a cooldown, and pause clears controls and stops the clock', () => {
  const g = emptyRoad()
  g.lanes = [{ row: 1, model: 5, spacing: 6, speed: 1, offset: 0 }]
  press(g, 'q', 'dash')
  advance(g, 0.3)
  assert.equal(g.y, 3)
  press(g, 'q', 'dash')
  advance(g, 0.4)
  assert.equal(g.y, 3)
  press(g, 'w', 'up')
  pause(g)
  const frozen = structuredClone(g)
  press(g, 'a', 'left')
  advance(g, 5)
  assert.deepEqual(g, frozen)
  g.state = 'running'
  advance(g, 2.5)
  assert.equal(g.y, 3)
  press(g, 'q', 'dash')
  advance(g, 0.2)
  assert.equal(g.y, 6)
})

test('a collision takes one heart, stops movement and preserves the level layout', () => {
  const g = newGame(2, 2)
  const streets = g.streets
  const environment = g.environment
  g.lanes = [{ row: 1, model: 0, spacing: 6, speed: 0, offset: 0 }]
  press(g, 1, 'up')
  advance(g, 1.2)
  assert.deepEqual([g.hearts, g.score, g.x, g.y, g.height, g.held.size, g.vy], [1, 2, 0, 0, 0, 0, 0])
  assert.equal(g.streets, streets)
  assert.equal(g.environment, environment)
  advance(g, 3)
  press(g, 1, 'up')
  advance(g, 1.2)
  assert.equal(g.state, 'over')
  assert.equal(g.hearts, 0)
  assert.equal(g.score, 2)
  assert.equal(g.immunity, 0)
})

test('respawn immunity lasts three seconds of play, excluding the splat and pause', () => {
  const g = newGame()
  g.lanes = [{ row: 1, model: 5, spacing: 6, speed: 0, offset: 0 }]
  assert.equal(g.immunity, 0)
  g.y = 1
  assert.equal(step(g, dt), 'hit')
  assert.equal(g.immunity, 0)
  advance(g, 0.65)
  // 77 fixed steps complete the 0.64 s splat, leaving one protected step.
  assert.ok(Math.abs(g.immunity - (3 - dt)) < 1e-8)
  assert.equal(g.y, 0)
  press(g, 'w', 'up')
  advance(g, 0.22)
  g.held.clear()
  assert.ok(g.y > 0.6)
  pause(g)
  const left = g.immunity
  advance(g, 4)
  assert.equal(g.immunity, left)
  g.state = 'running'
  advance(g, left - dt)
  assert.equal(g.hearts, lives - 1)
  assert.ok(g.immunity > 0)
  assert.equal(step(g, dt), 'hit')
  assert.equal(g.hearts, lives - 2)
  assert.equal(g.immunity, 0)
  advance(g, 0.65)
  assert.ok(g.immunity > 2.98)
})

test('a shield does not block scoring or transfer into the next level', () => {
  const g = newGame()
  g.immunity = 1
  g.y = g.finish
  assert.equal(step(g, dt), 'clear')
  const next = newGame(g.score, g.hearts, Math.random, g)
  assert.equal(next.immunity, 0)
  assert.notEqual(g.environment, next.environment)
})

test('every trio visits all three environments and adjacent levels always differ', () => {
  const random = seeded(98)
  let previous = null
  for (let batch = 0; batch < 30; batch++) {
    const seen = new Set()
    for (let i = 0; i < 3; i++) {
      const game = newGame(batch * 3 + i, lives, random, previous)
      assert.notEqual(previous?.environment, game.environment)
      seen.add(game.environment)
      previous = game
    }
    assert.deepEqual(seen, new Set(['City', 'Countryside', 'Forest']))
  }
})

test('generated layouts vary in road width, median depth and distance, with safe starts and finishes', () => {
  const layouts = new Set(),
    lengths = new Set(),
    widths = new Set(),
    depths = new Set()
  const random = seeded(803)
  for (let i = 0; i < 200; i++) {
    const g = newGame(0, lives, random)
    layouts.add(g.streets.map((s) => [s.count, s.rest].join('/')).join(','))
    lengths.add(g.finish)
    assert.equal(g.streets.length, roads)
    let start = 1
    const rows = []
    for (const s of g.streets) {
      assert.equal(s.start, start)
      widths.add(s.count)
      depths.add(s.rest)
      for (let j = 0; j < s.count; j++) rows.push(start + j)
      start += s.count + s.rest
    }
    assert.deepEqual(
      g.lanes.map((l) => l.row),
      rows,
    )
    assert.equal(g.finish, start - 1)
    assert.equal(rows.at(-1), g.finish - 1)
    assert.ok(g.lanes.every((l) => l.spacing >= 6.5 && l.model >= 0 && l.model < 6))
  }
  assert.ok(layouts.size > 195 && lengths.size >= 8)
  assert.deepEqual([...widths].sort(), [1, 2, 3])
  assert.deepEqual([...depths].sort(), [1, 2, 3])
})

test('the opening is safe for players starting immediately or after a short delay', () => {
  const random = seeded(67)
  for (let i = 0; i < 60; i++) {
    const g = newGame(0, lives, random)
    advance(g, [0, 0.4, 0.8][i % 3])
    press(g, 'w', 'up')
    advance(g, g.streets[0].count / moveSpeed + 0.24)
    assert.equal(g.hearts, lives)
    assert.ok(g.y > g.streets[0].count + 0.61)
  }
})

test('every road has a repeatable gap for a straight crossing, even at top speed', () => {
  const random = seeded(268)
  for (let i = 0; i < 100; i++) {
    const g = newGame(i % 13, lives, random)
    for (const street of g.streets) {
      g.y = street.start - 1
      g.vy = 0
      const first = g.lanes.find((l) => l.row === street.start)
      const period = first.spacing / Math.abs(first.speed)
      const gap = (first.spacing / 2 - first.offset) / first.speed
      const delay = gap - 0.05 - 1 / moveSpeed
      advance(g, ((delay % period) + period) % period)
      press(g, 'w', 'up')
      advance(g, (street.count + 1) / moveSpeed + 0.05)
      g.held.clear()
      assert.equal(g.hearts, lives)
      assert.ok(g.y > street.start + street.count - 0.2)
    }
    assert.equal(g.state, 'clear')
    advance(g, 2)
    assert.equal(g.score, (i % 13) + 1)
  }
})
