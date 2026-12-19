import { advanceWeather, newWeather } from './weather.js'
import { collectBubbles, maxDashes, maxFlight, maxLives, placeBubbles } from './powers.js'

export const roads = 8
export const lives = maxLives
export const cooldown = 3
export const respawnProtection = 3
const environments = ['City', 'Countryside', 'Forest']
export const bound = 4
export const moveSpeed = 4.5
const jumpDuration = 0.45
const jumpHeight = 1.05
const directions = { up: 1, down: 2, left: 4, right: 8 }
const jumpHeld = 16
const clamp = (x, min, max) => Math.min(max, Math.max(min, x))
const smooth = (t) => t * t * (3 - 2 * t)

// All distances use lane widths. Physics and the 3D scene consume the same layout.
function generateCourse(score, random) {
  const streets = []
  const lanes = []
  const pace = 1 + Math.min(score, 12) * 0.1
  let start = 1
  for (let i = 0; i < roads; i++) {
    const count = 1 + Math.floor(random() * (i === 0 ? 2 : 3))
    const rest = i === roads - 1 ? 1 : 1 + Math.floor(random() * 3)
    const direction = random() < 0.5 ? 1 : -1
    streets.push({ start, count, rest, trees: random() < 0.7, accent: Math.floor(random() * 3) })
    // Within each street, gaps pass the center in sequence at running speed.
    // A shared period means this opening repeats even when lanes run in opposite directions.
    const period = i === 0 ? 3.6 / Math.min(pace, 1.2) : (2.3 + random() * 0.95) / pace
    const opening = i === 0 ? 0.45 : random() * period
    for (let j = 0; j < count; j++) {
      const spacing = 6.5 + random() * 2.3
      const speed = (direction * (j % 2 ? -1 : 1) * spacing) / period
      const arrival = opening + 0.05 + (j + 1) / moveSpeed
      const model = Math.floor(random() * (i === 0 ? 5 : 6))
      lanes.push({
        row: start + j,
        model,
        spacing,
        speed,
        offset: (spacing / 2 - speed * arrival) % spacing,
      })
    }
    start += count + rest
  }
  return { streets, lanes, finish: start - 1, scenerySeed: Math.floor(random() * 4294967296) }
}

// Visit each setting once per group of three. Avoid repeats at group boundaries too.
function chooseEnvironment(previous, random) {
  const pool = previous?.remaining?.length ? previous.remaining : environments
  const choices = pool.filter((name) => name !== previous?.environment)
  const environment = choices[Math.floor(random() * choices.length)]
  return { environment, remaining: pool.filter((name) => name !== environment) }
}

function stopInput(game) {
  game.held.clear()
  game.taps = 0
  game.vx = game.vy = 0
  game.queued = null
  game.look = 0
}

function resetPosition(game) {
  stopInput(game)
  Object.assign(game, {
    x: 0,
    y: 0,
    height: 0,
    facing: 0,
    heading: 0,
    leanX: 0,
    leanZ: 0,
    stride: 0,
    motion: 0,
    viewX: 0,
    view: 0,
    orbit: 0,
    move: null,
    wait: 0,
    landing: 0,
    hit: 0,
    blockedLane: null,
    notice: null,
    noticeTime: 0,
  })
}

export function newGame(score = 0, hearts = lives, random = Math.random, previous = null) {
  const game = {
    score,
    hearts: Math.min(hearts, lives),
    time: 0,
    trafficTime: 0,
    dashes: previous?.dashes ?? maxDashes,
    flight: previous?.flight ?? maxFlight,
    armor: previous?.armor ?? 0,
    slow: previous?.slow ?? 0,
    immunity: previous?.bubbleProtection ? previous.immunity : 0,
    bubbleProtection: previous?.bubbleProtection ?? false,
    ...generateCourse(score, random),
    ...chooseEnvironment(previous, random),
    held: new Map(),
    state: 'running',
  }
  game.weather = previous?.weather ? { ...previous.weather } : newWeather(game.scenerySeed)
  game.bubbles = placeBubbles(game.streets, random)
  resetPosition(game)
  return game
}

export function press(game, id, action) {
  if (game.state !== 'running' || game.hit) return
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

function steer(g, dt) {
  let input = g.taps
  g.taps = 0
  for (const direction of g.held.values()) input |= direction
  const x = Number(!!(input & directions.right)) - Number(!!(input & directions.left))
  const y = Number(!!(input & directions.up)) - Number(!!(input & directions.down))
  const length = Math.hypot(x, y)
  const speed = moveSpeed / (length || 1)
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
      flightLimit: maxFlight,
      flying: false,
    }
    if (dash) {
      g.dashes--
      g.wait = cooldown
    }
    g.queued = null
  }

  // Hold at the peak of the normal jump, then resume its descent on release.
  const move = g.move
  if (move?.action !== 'dash') g.x += g.vx * dt
  if (move) {
    const jump = move.action === 'jump'
    const apex = jumpDuration / 2
    move.flying = false
    const pastPeak = move.elapsed + dt - apex
    if (jump && move.elapsed <= apex && pastPeak > 0 && (input & jumpHeld) && g.y < g.finish) {
      // A refill cannot extend a single hold past three seconds.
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
  if (g.y <= 0 || g.y >= g.finish) g.vy = 0
  g.x = clamp(g.x, -bound, bound)
  g.y = clamp(g.y, 0, g.finish)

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

function touchingCar(g, lane) {
  if (Math.abs(g.y - lane.row) > 0.61) return false
  const distance = (g.x - lane.offset) / lane.spacing
  const dx = Math.abs(distance - Math.round(distance)) * lane.spacing
  return dx < (lane.model === 5 ? 1.36 : 1.07)
}

const countdown = (time, dt) => (time <= dt + 1e-9 ? 0 : time - dt)

// Fixed simulation steps keep movement and traffic independent of the display refresh rate.
export function step(g, dt, onPickup) {
  if (g.state !== 'running') return
  g.time += dt
  advanceWeather(g.weather, dt)
  g.wait = countdown(g.wait, dt)
  g.armor = countdown(g.armor, dt)
  g.noticeTime = countdown(g.noticeTime, dt)
  const trafficStep = dt - 0.3 * Math.min(g.slow, dt)
  g.trafficTime += trafficStep
  g.slow = countdown(g.slow, dt)
  g.landing = Math.max(0, g.landing - dt)
  for (const lane of g.lanes) lane.offset = (lane.offset + lane.speed * trafficStep) % lane.spacing
  if (g.hit > 0) {
    g.hit -= dt
    if (g.hit <= 0) {
      if (!g.hearts) g.state = 'over'
      else {
        resetPosition(g)
        g.immunity = respawnProtection
      }
    }
    return
  }
  steer(g, dt)
  // Count only active play, after the splat. Never block a protected finish.
  g.immunity = countdown(g.immunity, dt)
  if (!g.immunity) g.bubbleProtection = false
  collectBubbles(g, onPickup)
  if (g.y === g.finish && !g.move) {
    g.state = 'clear'
    g.score++
    return 'clear'
  }
  // A car can overlap the player for many steps. Spend armor once and ignore
  // only that contact until they separate. Other lanes remain dangerous.
  if (g.blockedLane && !touchingCar(g, g.blockedLane)) g.blockedLane = null
  if (g.immunity > 0 || g.move?.action === 'dash' || g.height > 0.72) return
  for (const lane of g.lanes) {
    if (lane === g.blockedLane || !touchingCar(g, lane)) continue
    if (g.armor > 0) {
      g.armor = 0
      g.blockedLane = lane
      g.notice = 'blocked'
      g.noticeTime = 1.15
      continue
    }
    g.hit = 0.64
    g.hearts--
    stopInput(g)
    return 'hit'
  }
}
