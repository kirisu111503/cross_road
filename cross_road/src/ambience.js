import { skyState } from './weather.js'

// Results stop the simulation, but the soundtrack spans the whole play session.
export function syncRoundAudio(music, ambience, game, backgrounded) {
  if (music.muted || backgrounded || game.state === 'paused') {
    music.pause()
    ambience?.pause()
    return
  }
  if (music.paused) music.play().catch(() => {})
  ambience?.play(game.environment)
}

export function ambientMix(environment, { daylight, twilight, rain, fog }) {
  const forest = environment === 'Forest'
  const city = environment === 'City'
  const calm = (1 - 0.88 * rain) * (1 - 0.45 * fog)
  return {
    traffic: city ? (0.17 + 0.17 * daylight) * (1 - 0.28 * fog) : 0,
    wind: (city ? 0.084 : forest ? 0.067 : 0.105) * (1 - 0.4 * fog + 0.25 * rain),
    birds: city ? 0 : (forest ? 0.058 : 0.035) * daylight * (1 + 0.45 * twilight) * calm,
    crickets: city ? 0 : (forest ? 0.021 : 0.032) * (1 - daylight) * calm,
    rain: rain * (0.13 - 0.032 * daylight),
    cutoff: 12500 - 8900 * fog - 1500 * (1 - daylight),
  }
}

// Independent stereo noise, with short decaying bursts for individual drops.
function noise(ctx, output, rain) {
  const buffer = ctx.createBuffer(2, ctx.sampleRate * (rain ? 6 : 3), ctx.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel)
    let splash = 0,
      tone = 0,
      phase = 0
    const decay = Math.exp(-1 / (0.009 * ctx.sampleRate))
    for (let i = 0; i < samples.length; i++) {
      if (rain) {
        splash *= decay
        if (Math.random() < 36 / ctx.sampleRate) {
          splash = Math.random() * 0.5
          tone = (2 * Math.PI * (620 + Math.random() * 1850)) / ctx.sampleRate
          phase = 0
        }
        phase += tone * (1 - 0.45 * splash)
      }
      const hiss = Math.random() * 2 - 1
      samples[i] = rain ? hiss * (0.25 + splash * 0.7) + Math.sin(phase) * splash * 0.48 : hiss
    }
  }
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  const filter = ctx.createBiquadFilter()
  filter.type = rain ? 'bandpass' : 'lowpass'
  filter.frequency.value = rain ? 1900 : 550
  filter.Q.value = rain ? 0.42 : 0
  source.connect(filter).connect(output)
  source.start()
  return filter.frequency
}

// Short arcing whistles by day, clusters of pulsed trills by night.
function call(ctx, output, bird, forest) {
  const pan = ctx.createStereoPanner()
  pan.pan.value = Math.random() * 1.6 - 0.8
  pan.connect(output)
  const base = bird ? (forest ? 1850 : 1250) + Math.random() * 850 : 3950 + Math.random() * 550
  const count = bird ? 2 + Math.floor(Math.random() * 3) : 5
  let start = ctx.currentTime + 0.02
  for (let i = 0; i < count; i++) {
    const voice = ctx.createOscillator()
    const envelope = ctx.createGain()
    const duration = bird ? 0.08 + Math.random() * 0.13 : 0.042
    const pitch = bird ? base * (0.87 + Math.random() * 0.3) : base
    voice.frequency.setValueAtTime(pitch, start)
    voice.frequency.exponentialRampToValueAtTime(pitch * (bird ? 1.32 : 1.02), start + duration * 0.35)
    voice.frequency.exponentialRampToValueAtTime(
      pitch * (bird ? 0.68 + Math.random() * 0.53 : 1),
      start + duration,
    )
    envelope.gain.setValueAtTime(0, start)
    envelope.gain.linearRampToValueAtTime(0.55 + Math.random() * 0.45, start + duration * 0.19)
    envelope.gain.exponentialRampToValueAtTime(0.001, start + duration)
    voice.connect(envelope).connect(pan)
    voice.start(start)
    voice.stop(start + duration)
    start += duration + (bird ? 0.04 + Math.random() * 0.08 : 0.02)
  }
}

// Created from Play or Unmute. The game loop supplies the clock and forecast,
// so there are no independent timers running behind a paused game.
export function createAmbience(volume = 1) {
  if (!window.AudioContext) return null
  const ctx = new AudioContext()
  const distance = ctx.createBiquadFilter()
  distance.type = 'lowpass'
  distance.Q.value = -3
  const master = ctx.createGain()
  master.gain.value = volume
  distance.connect(master).connect(ctx.destination)
  const layers = {}
  for (const name of ['traffic', 'wind', 'rain', 'birds', 'crickets']) {
    const gain = ctx.createGain()
    gain.gain.value = 0
    gain.connect(distance)
    layers[name] = gain
  }
  const breeze = noise(ctx, layers.wind, false)
  noise(ctx, layers.rain, true)
  // Stream the original long traffic recording only in the city.
  const traffic = new Audio()
  traffic.preload = 'none'
  traffic.loop = true
  // Tame the near pass-bys without losing the distant engines between them.
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -15
  limiter.knee.value = 10
  limiter.ratio.value = 3
  ctx.createMediaElementSource(traffic).connect(limiter).connect(layers.traffic)
  let nextUpdate = 0,
    nextBird = 0,
    nextCricket = 0
  return {
    // Share the unlocked context, bypassing the ambient volume and weather filters.
    pop(volume) {
      // The first pickup after unmuting can arrive while resume() is pending.
      if (volume <= 0 || ctx.state === 'closed') return
      const now = ctx.currentTime
      const tone = ctx.createOscillator()
      const envelope = ctx.createGain()
      tone.frequency.setValueAtTime(310, now)
      tone.frequency.exponentialRampToValueAtTime(1120, now + 0.046)
      tone.frequency.exponentialRampToValueAtTime(865, now + 0.12)
      envelope.gain.setValueAtTime(0, now)
      envelope.gain.linearRampToValueAtTime(volume * 0.55, now + 0.003)
      envelope.gain.exponentialRampToValueAtTime(volume * 0.19, now + 0.046)
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + 0.14)
      tone.connect(envelope).connect(ctx.destination)
      tone.start(now)
      tone.stop(now + 0.14)
    },
    setVolume(value) {
      if (ctx.state === 'suspended' || value === 0) master.gain.setValueAtTime(value, ctx.currentTime)
      else master.gain.setTargetAtTime(value, ctx.currentTime, 0.012)
    },
    play(environment) {
      if (ctx.state !== 'running') ctx.resume().catch(() => {})
      if (environment === 'City') {
        if (!traffic.src) {
          traffic.src = '/vehiclebgm.mp3'
          traffic.currentTime = 3.8
        }
        if (traffic.paused) traffic.play().catch(() => {})
      } else if (!traffic.paused) traffic.pause()
      nextUpdate = 0
    },
    pause() {
      traffic.pause()
      ctx.suspend().catch(() => {})
    },
    update(game, weatherEnabled = true) {
      const now = ctx.currentTime
      if (now < nextUpdate) return
      nextUpdate = now + 0.08
      const sky = skyState(game.weather, weatherEnabled)
      const mix = ambientMix(game.environment, sky)
      const forest = game.environment === 'Forest'
      const gust = Math.sin(game.weather.time * 0.78) * 0.15 + Math.sin(game.weather.time * 1.73) * 0.07
      mix.wind *= 1 + gust
      mix.rain *= 1 + gust * 0.32
      const windFrequency = forest ? 1100 : game.environment === 'City' ? 310 : 480
      breeze.setTargetAtTime(windFrequency * (1 + gust), now, 0.28)
      distance.frequency.setTargetAtTime(mix.cutoff, now, 0.18)
      for (const name in layers) layers[name].gain.setTargetAtTime(mix[name], now, 0.1)
      if (mix.birds > 0.006 && now >= nextBird) {
        call(ctx, layers.birds, true, forest)
        nextBird = now + (forest ? 1.1 : 3) + Math.random() * (forest ? 2.2 : 4)
      }
      if (mix.crickets > 0.003 && now >= nextCricket) {
        call(ctx, layers.crickets, false, forest)
        nextCricket = now + 0.45 + Math.random() * 0.88
      }
    },
    dispose() {
      traffic.pause()
      traffic.removeAttribute('src')
      traffic.load()
      ctx.close().catch(() => {})
    },
  }
}
