import { advanceWeather, newWeather } from './weather.js'
import { collectPickups, maxDashes, placeBubbles, placeCoins } from './powers.js'
import { startingHearts, statsFor } from './upgrades.js'
import { isMapHoliday, isSeasonStart, seasonalMap } from './holidays.js'

export const roads = 8
export const lives = startingHearts
export const respawnProtection = 3
export const hitDuration = 0.64
const environments = ['City', 'Countryside', 'Forest']
export const bound = 4
export const moveSpeed = 4.5
export const tile = 3.6
const maxClassicPace = 2.2
const unlimitedPace = maxClassicPace * 0.5
const minSpacing = 6.5
const openingPeriod = 3.6
const trafficEdge = 33 / tile // Tunnel entrance in lane widths.
const maxTransitTime = 2 * trafficEdge * openingPeriod / minSpacing
const jumpDuration = 0.45
const jumpHeight = 1.05
const directions = { up: 1, down: 2, left: 4, right: 8 }
const jumpHeld = 16
const clamp = (x, min, max) => Math.min(max, Math.max(min, x))
const smooth = (t) => t * t * (3 - 2 * t)

// All distances use lane widths. Physics and the 3D scene consume the same layout.
function generateSection(pace, random, previous, origin = 0) {
  const streets = []
  const lanes = []
  let start = origin + 1
  for (let i = 0; i < roads; i++) {
    const first = start === 1
    const count = 1 + Math.floor(random() * (first ? 2 : 3))
    const rest = i === roads - 1 ? 1 : 1 + Math.floor(random() * 3)
    const direction = random() < 0.5 ? 1 : -1
    streets.push({ start, count, rest, trees: random() < 0.7, accent: Math.floor(random() * 3) })
    // Within each street, gaps pass the center in sequence at running speed.
    // A shared period means this opening repeats even when lanes run in opposite directions.
    const period = first ? openingPeriod / Math.min(pace, 1.2) : (2.3 + random() * 0.95) / pace
    const opening = first ? 0.45 : random() * period
    for (let j = 0; j < count; j++) {
      const spacing = minSpacing + random() * 2.3
      const speed = (direction * (j % 2 ? -1 : 1) * spacing) / period
      const arrival = opening + 0.05 + (j + 1) / moveSpeed
      const model = Math.floor(random() * (first ? 5 : 6))
      lanes.push({
        row: start + j,
        model,
        spacing,
        speed,
        clearTime: 0,
        clearedAt: -Infinity,
        offset: (spacing / 2 - speed * arrival) % spacing,
      })
    }
    start += count + rest
  }
  return {
    origin, streets, lanes, end: start - 1,
    scenerySeed: Math.floor(random() * 4294967296),
    ...chooseEnvironment(previous, random),
  }
}

function addPickups(section, random, stats) {
  section.bubbles = placeBubbles(section.streets, random, stats)
  section.coins = placeCoins(section.streets, section.bubbles, random)
}

// Only replace these lists when sections change. Keep the existing lane and
// pickup objects so passing a boundary never resets traffic or rewards.
function setSections(g, sections) {
  g.sections = sections
  for (const key of ['streets', 'lanes', 'coins', 'bubbles']) {
    g[key] = sections.length === 1 ? sections[0][key] : sections.flatMap(section => section[key])
  }
}

// Generate beyond the longest fog distance. Keep two streets behind the
// rearmost safe strip so the camera never sees the back edge of the world.
function extendRoad(g) {
  const ahead = 32
  const behind = 16
  let end = g.sections.at(-1).end
  if (end - g.y > ahead && g.y - g.sections[0].end <= behind) return
  const sections = [...g.sections]
  while (end - g.y <= ahead) {
    // The shuffle follows the last generated section, even when the player
    // is still several sections behind it or doubles back.
    const next = generateSection(unlimitedPace, g.random, sections.at(-1), end)
    addPickups(next, g.random, g.stats)
    sections.push(next)
    end = next.end
  }
  while (g.y - sections[0].end > behind) {
    sections.shift()
    g.minY = sections[0].streets[2].start - 1
  }
  setSections(g, sections)
}

// Change the shuffle at the start or end of an event, keeping existing streets intact.
function chooseEnvironment(previous, random) {
  const today = new Date()
  const seasonal = seasonalMap(today)
  const available = seasonal ? [...environments, seasonal, seasonal] : environments
  const pool = previous?.seasonal === seasonal && previous.remaining?.length ? previous.remaining : available
  const seasonStart = isSeasonStart(today) && previous?.seasonal !== seasonal
  const holidayStart = isMapHoliday(today) && !previous?.remaining
  const openWithSeasonal = (seasonStart || holidayStart) && previous?.environment !== seasonal
  // Reserve the last ordinary map to separate two seasonal slots.
  const seasonalSlots = pool.filter(name => name === seasonal).length
  const choices = openWithSeasonal || seasonalSlots > pool.length / 2
    ? [seasonal]
    : pool.filter(name => name !== previous?.environment)
  const environment = choices[Math.floor(random() * choices.length)]
  const remaining = [...pool]
  remaining.splice(remaining.indexOf(environment), 1)
  return { seasonal, environment, remaining }
}

function stopInput(game) {
  game.held.clear()
  game.stick = null
  game.taps = 0
  game.vx = game.vy = 0
  game.queued = null
  game.look = 0
}

function resetPosition(game, row = 0) {
  stopInput(game)
  Object.assign(game, {
    x: 0,
    y: row,
    height: 0,
    facing: 0,
    heading: 0,
    leanX: 0,
    leanZ: 0,
    stride: 0,
    motion: 0,
    viewX: 0,
    view: row,
    orbit: 0,
    move: null,
    wait: 0,
    landing: 0,
    hit: 0,
    waitingToRespawn: false,
    notice: null,
    noticeTime: 0,
  })
}

export function newRun(levels, environment, equippedSkin = 'classic', mode = 'classic', random = Math.random) {
  const stats = statsFor(mode === 'unlimited' ? undefined : levels)
  return newGame(0, stats.health, random, { stats, environment, equippedSkin, mode })
}

export function newGame(score = 0, hearts = lives, random = Math.random, previous = null) {
  const stats = previous?.stats ?? statsFor()
  const mode = previous?.mode ?? 'classic'
  const unlimited = mode === 'unlimited'
  const pace = unlimited ? unlimitedPace : Math.min(1 + score * 0.1, maxClassicPace)
  const section = generateSection(pace, random, previous)
  const game = {
    stats,
    mode,
    random: unlimited ? random : undefined,
    minY: 0,
    respawnY: 0,
    equippedSkin: previous?.equippedSkin ?? 'classic',
    score,
    hearts: Math.min(hearts, stats.health),
    time: 0,
    trafficTime: 0,
    dashes: previous?.dashes ?? maxDashes,
    flight: previous?.flight ?? stats.duration.flight,
    armor: previous?.armor ?? 0,
    slow: previous?.slow ?? 0,
    stop: previous?.stop ?? 0,
    trafficStops: previous?.stop ? [{ start: -Infinity, end: Infinity }] : [],
    immunity: previous?.bubbleProtection ? previous.immunity : 0,
    bubbleProtection: previous?.bubbleProtection ?? false,
    finish: unlimited ? Infinity : section.end,
    seasonal: section.seasonal,
    environment: section.environment,
    remaining: section.remaining,
    held: new Map(),
    state: 'running',
  }
  game.weather = previous?.weather ? { ...previous.weather } : newWeather(section.scenerySeed)
  addPickups(section, random, stats)
  setSections(game, [section])
  resetPosition(game)
  if (unlimited) extendRoad(game)
  return game
}

export function press(game, id, action) {
  if (game.state !== 'running' || game.hit || game.waitingToRespawn) return
  if (action === 'dash' && (!game.dashes || game.wait)) {
    game.notice = game.dashes ? 'dashCooldown' : 'noDashes'
    game.noticeTime = game.dashes ? game.wait : 1.5
    return
  }
  if (action === 'jump') {
    if (game.move?.action === 'jump') return
    game.held.set(id, jumpHeld)
  }
  if (action === 'jump' || action === 'dash') {
    game.queued = action
    return
  }
  const direction = directions[action]
  if (!direction) return
  game.held.set(id, direction)
  // A quick tap may begin and end between two animation frames.
  game.taps |= direction
}

export function pause(game) {
  if (game.state !== 'running') return
  game.state = 'paused'
  stopInput(game)
}

// Input is relative to the thumb's travel radius, with positive Y forward.
export function moveStick(game, x, y) {
  if (game.state !== 'running' || game.hit || game.waitingToRespawn) return
  const length = Math.hypot(x, y)
  const deadZone = 0.14
  if (length <= deadZone) {
    game.stick = null
    return
  }
  const scale = Math.min(1, (length - deadZone) / (1 - deadZone)) / length
  game.stick = { x: x * scale, y: y * scale }
}

function steer(g, dt) {
  let input = g.taps
  g.taps = 0
  for (const direction of g.held.values()) input |= direction
  const x = Number(!!(input & directions.right)) - Number(!!(input & directions.left)) + (g.stick?.x ?? 0)
  const y = Number(!!(input & directions.up)) - Number(!!(input & directions.down)) + (g.stick?.y ?? 0)
  const length = Math.hypot(x, y)
  const speed = moveSpeed / Math.max(1, length)
  const response = 1 - Math.exp(-dt * (length ? 20 : 34))
  g.vx += (x * speed - g.vx) * response
  g.vy += (y * speed - g.vy) * response
  if (Math.abs(g.vx) < 0.001) g.vx = 0
  if (Math.abs(g.vy) < 0.001) g.vy = 0

  if (g.queued && !g.move) {
    const dash = g.queued === 'dash'
    g.move = {
      action: g.queued,
      fromY: g.y,
      distance: dash ? 3 : 2,
      duration: dash ? 0.15 : jumpDuration,
      elapsed: 0,
      flightLimit: g.stats.duration.flight,
      flying: false,
    }
    if (dash) {
      g.dashes--
      g.wait = g.stats.cooldown
    }
    g.queued = null
  }

  // Hold at the peak of the normal jump, then resume its descent on release.
  const move = g.move
  const fromY = g.y
  if (move?.action !== 'dash') g.x += g.vx * dt
  if (move) {
    const jump = move.action === 'jump'
    const apex = jumpDuration / 2
    move.flying = false
    const pastPeak = move.elapsed + dt - apex
    if (jump && move.elapsed <= apex && pastPeak > 0 && (input & jumpHeld) && g.y < g.finish) {
      // A refill cannot extend a single hold past the upgraded flight limit.
      const used = Math.min(pastPeak, g.flight, move.flightLimit)
      move.flying = used > 0
      move.fromY += moveSpeed * used
      g.flight = countdown(g.flight, used)
      move.flightLimit = countdown(move.flightLimit, used)
      move.elapsed = apex + (pastPeak - used)
      if (!g.flight) {
        g.notice = 'noFlight'
        g.noticeTime = 1.5
      }
    } else move.elapsed += dt
    const t = Math.min(1, move.elapsed / move.duration)
    // Give the slime time to lift above a bumper before it enters the next lane.
    const travel = jump ? 0.64 * t + 0.36 * smooth(t) : smooth(t)
    g.y = move.fromY + move.distance * travel
    g.height = jump ? 4 * jumpHeight * t * (1 - t) : 0
    if (t === 1) {
      g.move = null
      g.landing = 0.13
    }
  } else g.y += g.vy * dt

  if (g.x <= -bound || g.x >= bound) g.vx = 0
  if (g.y <= g.minY || g.y >= g.finish) g.vy = 0
  g.x = clamp(g.x, -bound, bound)
  g.y = clamp(g.y, g.minY, g.finish)
  // The local move still identifies the dash on its final step, after landing.
  if (move?.action === 'dash' && g.equippedSkin === 'exclusive') {
    for (const lane of g.lanes) {
      const x = touchingCarX(g, lane, fromY)
      if (x === null) continue
      lane.destroyed ??= []
      lane.destroyed.push({ x, time: g.time, trafficTime: g.trafficTime })
    }
  }

  // The slime flexes as it glides. Only Space lifts its collision body off the ground.
  const dx = g.vx / moveSpeed
  const forward = move ? 1 : g.vy / moveSpeed
  const amount = Math.min(1, Math.hypot(dx, forward))
  const ease = 1 - Math.exp(-dt * 18)
  g.motion += (amount - g.motion) * ease
  g.stride += amount * dt * 14
  if (amount > 0.02) g.heading = Math.atan2(dx, -forward)
  const turn = g.heading - g.facing
  g.facing += Math.atan2(Math.sin(turn), Math.cos(turn)) * ease
  g.leanX += (-dx * 0.15 - g.leanX) * ease
  g.leanZ += (-forward * 0.15 - g.leanZ) * ease
  // Camera motion is independent of the animated body and uses elapsed time.
  g.view += (g.y - g.view) * (1 - Math.exp(-dt * 8))
  g.viewX += (g.x - g.viewX) * (1 - Math.exp(-dt * 7))
  g.orbit += (g.look - g.orbit) * (1 - Math.exp(-dt * 10))
}

// Follow the missing car to the tunnel without wrapping it onto the next car.
function destroyedX(g, lane, hit) {
  return hit.x + lane.speed * (g.trafficTime - hit.trafficTime)
}

// Rendering and collision detection share the same gaps in traffic.
export function carPresent(g, lane, x) {
  if (lane.clearTime > 0 || Math.abs(x) >= trafficEdge) return false
  if (lane.destroyed?.some(hit => Math.abs(destroyedX(g, lane, hit) - x) < 1e-6)) return false
  if (!g.trafficStops.length || !lane.speed) return true
  const entered = g.trafficTime - (trafficEdge + x * Math.sign(lane.speed)) / Math.abs(lane.speed)
  if (entered < lane.clearedAt) return false
  return !g.trafficStops.some(({ start, end }) => entered >= start && entered < end)
}

function touchingCarX(g, lane, fromY = g.y) {
  if (lane.row < fromY - 0.61 || lane.row > g.y + 0.61) return null
  const x = lane.offset + Math.round((g.x - lane.offset) / lane.spacing) * lane.spacing
  return Math.abs(g.x - x) < (lane.model === 5 ? 1.36 : 1.07) && carPresent(g, lane, x) ? x : null
}

function clearStreet(g, { start, count }) {
  for (const lane of g.lanes) {
    if (lane.row >= start && lane.row < start + count) lane.clearTime = g.stats.duration.blocked
  }
}

const countdown = (time, dt) => (time <= dt + 1e-9 ? 0 : time - dt)

// Fixed simulation steps keep movement and traffic independent of the display refresh rate.
export function step(g, dt, onPickup, holdRespawn = false) {
  if (g.state !== 'running') return
  g.time += dt
  advanceWeather(g.weather, dt)
  g.wait = countdown(g.wait, dt)
  g.armor = countdown(g.armor, dt)
  g.noticeTime = countdown(g.noticeTime, dt)
  const trafficStep = dt - (g.stats.slowPercent / 100) * Math.min(g.slow, dt)
  g.trafficTime += trafficStep
  g.slow = countdown(g.slow, dt)
  if (g.stop) {
    g.stop = countdown(g.stop, dt)
    if (!g.stop) g.trafficStops.at(-1).end = g.trafficTime
  }
  // Even the slowest car has crossed both tunnel entrances after this long.
  while (g.trafficStops.length && g.trafficTime - g.trafficStops[0].end > maxTransitTime) {
    g.trafficStops.shift()
  }
  g.landing = Math.max(0, g.landing - dt)
  for (const lane of g.lanes) {
    lane.offset = (lane.offset + lane.speed * trafficStep) % lane.spacing
    const hits = lane.destroyed
    if (hits?.length) {
      for (let i = hits.length - 1; i >= 0; i--) {
        if (Math.abs(destroyedX(g, lane, hits[i])) >= trafficEdge) hits.splice(i, 1)
      }
    }
    if (lane.clearTime) {
      // Cars erased by armor must not reappear while the stop sign is active.
      if (g.stop) lane.clearedAt = g.trafficTime
      lane.clearTime = countdown(lane.clearTime, dt)
    }
  }
  if (g.hit > 0 || g.waitingToRespawn) {
    g.hit = countdown(g.hit, dt)
    if (g.hit <= 0) {
      if (!g.hearts) g.state = 'over'
      else if (holdRespawn) g.waitingToRespawn = true
      else {
        resetPosition(g, g.respawnY)
        g.immunity = respawnProtection
      }
    }
    return
  }
  steer(g, dt)
  if (g.mode === 'unlimited') {
    g.score = Math.max(g.score, Math.floor(g.y))
    extendRoad(g)
    // The safe row after road eight belongs to the next section.
    const section = g.sections.find(section => g.y < section.end)
    g.seasonal = section.seasonal
    g.environment = section.environment
    g.remaining = section.remaining
  }
  // Count only active play, after the splat. Never block a protected finish.
  g.immunity = countdown(g.immunity, dt)
  if (!g.immunity) g.bubbleProtection = false
  collectPickups(g, onPickup)
  if (g.y === g.finish && !g.move) {
    g.state = 'clear'
    g.score++
    return 'clear'
  }
  if (g.immunity > 0 || g.move?.action === 'dash' || g.height > 0.72) return
  for (const lane of g.lanes) {
    if (touchingCarX(g, lane) === null) continue
    const street = g.streets.find(({ start, count }) => lane.row >= start && lane.row < start + count)
      ?? { start: lane.row, count: 1 }
    if (g.armor > 0) {
      g.armor = 0
      clearStreet(g, street)
      g.notice = 'blocked'
      g.noticeTime = 1.15
      continue
    }
    g.hit = hitDuration
    if (g.mode === 'unlimited') g.respawnY = street.start - 1
    g.hearts--
    stopInput(g)
    return 'hit'
  }
}
