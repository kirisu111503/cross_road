import { skyState } from './weather.js'
import { hauntedHill, snowVillage } from './holidays.js'

// Each note sweeps between two pitches (Hz), with duration, gain and optional delay.
export const skinSounds = {
  frost: {
    dash: [[2200, 720, 0.18, 0.25], [2800, 1550, 0.14, 0.13, 0.025]],
    fly: [[988, 1480, 0.32, 0.23], [1976, 2217, 0.3, 0.13, 0.09]],
    bubble: [[1568, 1568, 0.2, 0.23], [2349, 2349, 0.26, 0.15, 0.06]],
    // Ice cracks, then splits into bright, uneven shards.
    death: [[1100, 280, 0.11, 0.42], [3190, 2060, 0.22, 0.27, 0.13],
      [2380, 1640, 0.26, 0.2, 0.155], [3760, 2510, 0.23, 0.14, 0.21], [1820, 1250, 0.26, 0.19, 0.29]],
  },
  royal: {
    wave: 'triangle',
    dash: [[392, 196, 0.21, 0.42], [587, 294, 0.21, 0.25]],
    fly: [[294, 294, 0.22, 0.36], [440, 440, 0.22, 0.32, 0.06], [587, 587, 0.3, 0.32, 0.12]],
    bubble: [[659, 659, 0.17, 0.34], [880, 880, 0.26, 0.32, 0.07]],
    // Follow the crown up and down, with a metallic clink on landing.
    death: [[330, 880, 0.26, 0.38], [880, 220, 0.28, 0.31, 0.24],
      [1175, 1130, 0.14, 0.32, 0.49], [1810, 1760, 0.11, 0.18, 0.52]],
  },
  blossom: {
    dash: [[880, 440, 0.16, 0.3], [1175, 587, 0.17, 0.22, 0.04]],
    fly: [[523, 784, 0.28, 0.25], [659, 988, 0.31, 0.22, 0.1]],
    bubble: [[740, 988, 0.16, 0.3], [988, 1319, 0.19, 0.24, 0.075]],
    // A flutter of falling petals.
    death: [1319, 1175, 988, 784, 659].map((pitch, i) => [pitch, pitch * 0.8, 0.23, 0.24 - i * 0.025, i * 0.085]),
  },
  ember: {
    wave: 'triangle',
    dash: [[340, 48, 0.3, 0.55], [760, 90, 0.12, 0.28, 0.025]],
    fly: [[110, 440, 0.4, 0.45], [165, 660, 0.32, 0.28, 0.07]],
    bubble: [[180, 720, 0.13, 0.46], [360, 960, 0.16, 0.34, 0.05]],
    // A low eruption and a few sharp sparks.
    death: [[310, 48, 0.52, 0.55], [540, 85, 0.31, 0.31, 0.04],
      [1150, 280, 0.08, 0.23, 0.14], [850, 190, 0.09, 0.21, 0.24], [1420, 340, 0.08, 0.16, 0.36]],
  },
  orbit: {
    dash: [[1500, 80, 0.24, 0.36]],
    fly: [[220, 1320, 0.4, 0.29], [225, 1330, 0.4, 0.18]],
    bubble: [[480, 1440, 0.14, 0.3], [1440, 720, 0.2, 0.22, 0.06]],
    // Two spiralling tones converge as the black hole collapses.
    death: [[870, 80, 0.55, 0.24], [654, 80, 0.55, 0.19], [185, 45, 0.14, 0.48, 0.5]],
  },
  prism: {
    dash: [[1568, 784, 0.13, 0.22], [1175, 587, 0.13, 0.24, 0.035], [784, 392, 0.13, 0.26, 0.07]],
    fly: [[523, 523, 0.25, 0.25], [659, 659, 0.25, 0.25, 0.06], [784, 784, 0.3, 0.25, 0.12]],
    bubble: [[1047, 1047, 0.15, 0.24], [1319, 1319, 0.15, 0.22, 0.04], [1568, 1568, 0.2, 0.2, 0.08]],
    // One ringing note per color in the burst.
    death: [523, 659, 784, 1047, 1319, 1568].map((pitch, i) => [pitch, pitch, 0.31, 0.21, i * 0.046]),
  },
  exclusive: {
    // Keep the railgun, with quieter electronic cues under Alice's voice lines.
    dash: [[460, 2050, 0.09, 0.18], [1260, 60, 0.32, 0.31, 0.03], [155, 36, 0.46, 0.5, 0.03]],
    fly: [[440, 1760, 0.28, 0.16], [880, 1760, 0.19, 0.12, 0.06]],
    bubble: [[880, 880, 0.12, 0.17], [1760, 1760, 0.16, 0.13, 0.05]],
    death: [1580, 2380, 3120, 1950, 3550, 2650].map((pitch, i) => [pitch, pitch * 0.94, 0.3, 0.12, 0.16 + i * 0.025]),
  },
}

// The shop and game use the same notes, independent of background music and weather.
export function playSkinSound(ctx, skin, action, volume) {
  const sounds = skinSounds[skin]
  const notes = sounds?.[action]
  if (!notes || volume <= 0 || ctx.state === 'closed') return false
  const now = ctx.currentTime
  for (const [from, to, duration, gain, delay = 0] of notes) {
    const start = now + delay
    const tone = ctx.createOscillator()
    tone.type = sounds.wave ?? 'sine'
    const envelope = ctx.createGain()
    tone.frequency.setValueAtTime(from, start)
    tone.frequency.exponentialRampToValueAtTime(to, start + duration)
    envelope.gain.setValueAtTime(0, start)
    const peak = gain * volume * (action === 'fly' ? 1.35 : 1)
    envelope.gain.linearRampToValueAtTime(peak, start + 0.004)
    // Let the takeoff and longer death sweeps develop before fading out.
    if (action === 'fly' || action === 'death') {
      envelope.gain.linearRampToValueAtTime(peak * 0.42, start + duration * 0.56)
    }
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    tone.connect(envelope).connect(ctx.destination)
    tone.start(start)
    tone.stop(start + duration)
  }
  return true
}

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
  const winter = environment === snowVillage
  const haunted = environment === hauntedHill
  const calm = (1 - 0.88 * rain) * (1 - 0.45 * fog)
  return {
    traffic: city ? (0.17 + 0.17 * daylight) * (1 - 0.28 * fog) : 0,
    wind: (city ? 0.084 : forest ? 0.067 : 0.105) * (1 - 0.4 * fog + 0.25 * rain),
    birds: city || winter || haunted ? 0 : (forest ? 0.058 : 0.035) * daylight * (1 + 0.45 * twilight) * calm,
    crickets: city || winter ? 0 : (forest ? 0.021 : 0.032) * (1 - daylight) * calm,
    rain: winter ? 0 : rain * (0.13 - 0.032 * daylight),
    cutoff: (12500 - 8900 * fog - 1500 * (1 - daylight)) * (haunted ? 0.48 : 1),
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
  let flight
  return {
    flight(skin, volume) {
      const sounds = volume > 0 && skinSounds[skin]
      if (flight && (!sounds || flight.skin !== skin)) {
        const now = ctx.currentTime
        flight.gain.setTargetAtTime(0, now, 0.012)
        for (const tone of flight.tones) tone.stop(now + 0.07)
        flight = null
      }
      if (!sounds || flight?.volume === volume) return
      if (!flight) {
        // Slight detuning gives a soft wingbeat without replaying the takeoff.
        const pitch = sounds.fly[0][1]
        const base = pitch > 800 ? pitch / 2 : pitch
        const envelope = ctx.createGain()
        envelope.gain.value = 0
        envelope.connect(ctx.destination)
        const tones = [base, base + 4].map(frequency => {
          const tone = ctx.createOscillator()
          tone.type = sounds.wave ?? 'sine'
          tone.frequency.value = frequency
          tone.connect(envelope)
          tone.start()
          return tone
        })
        flight = { skin, gain: envelope.gain, tones }
      }
      flight.volume = volume
      flight.gain.setTargetAtTime(volume * 0.09, ctx.currentTime, 0.09)
    },
    // Share the unlocked context, bypassing the ambient volume and weather filters.
    action(skin, action, volume) {
      // The first pickup after unmuting can arrive while resume() is pending.
      if (volume <= 0 || ctx.state === 'closed') return
      if (playSkinSound(ctx, skin, action, volume)) return true
      // Coins and ordinary skins' power bubbles keep the original pop.
      if (action !== 'coin' && action !== 'bubble') return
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
