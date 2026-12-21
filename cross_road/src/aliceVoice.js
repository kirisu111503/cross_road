import { mouthFps, mouthTracks } from './aliceMouthTracks.js'
import { isChristmas } from './holidays.js'

const talkFiles = [
  'Alice_Cafe_Act_4-random-talk',
  'Alice_Cafe_Act_5-random-talk',
  'Alice_Lobby_3-random-talk',
  'Alice_MemorialLobby_3_1-random-talk',
]

// Each visit cycles through the four lobby clips before repeating one.
export function createTalkPicker(random = Math.random) {
  let remaining = []
  let last
  return () => {
    if (!remaining.length) remaining = [...talkFiles]
    const choices = remaining.filter(file => file !== last)
    last = choices[Math.floor(random() * choices.length)]
    remaining.splice(remaining.indexOf(last), 1)
    return last
  }
}

// Use the player's local calendar. After the greeting, retries use the short intro.
export function createGreetingPicker() {
  let lastHoliday
  return (date = new Date()) => {
    const key = date.toDateString()
    if (key === lastHoliday) return 'intro'
    let greeting
    if (isChristmas(date)) greeting = 'xmas-only-audio'
    if (date.getMonth() === 0 && date.getDate() === 1) greeting = 'new-year-only-audio'
    if (!greeting) return 'intro'
    lastHoliday = key
    return greeting
  }
}

export const aliceGreeting = createGreetingPicker()

function clipName(line) {
  if (line === 'get-power') return 'alice - get power'
  return talkFiles.includes(line) ? line : 'alice-' + line
}

// One voice at a time. Results take priority over movement and pickup lines.
export function createAliceVoice(audio) {
  let current = null
  let track
  let enabled = false
  let suspended = false
  let playback = 0
  let lastPosition = 0
  let stalled = 0
  function play() {
    const attempt = ++playback
    audio.play().catch(() => {
      // Pausing or switching lines can reject an earlier play request.
      if (attempt === playback && !suspended) stop()
    })
  }
  function stop() {
    playback++
    audio.pause()
    current = null
    track = null
    suspended = false
  }
  return {
    mouthOpen() {
      if (!track || !enabled || audio.paused || audio.ended || audio.error || audio.muted) return 0
      // Follow the playback clock even after a pause, seek or playback rate change.
      const frame = audio.currentTime * mouthFps
      const i = Math.floor(frame)
      const a = Number(track[i] ?? 0), b = Number(track[i + 1] ?? 0)
      return (a + (b - a) * (frame - i)) / 9
    },
    waitingFor(line, dt = 0) {
      if (current !== line || audio.ended || audio.error) return false
      if (suspended) return true
      // A stalled request may never end or report an error. Only count time
      // without progress, never limit how long a playing line can last.
      stalled = audio.currentTime === lastPosition ? stalled + dt : 0
      lastPosition = audio.currentTime
      if (stalled < 5) return true
      stop()
      return false
    },
    sync(volume, muted, paused) {
      audio.volume = volume
      enabled = !muted && volume > 0 && !paused
      if (muted || volume === 0) stop()
      else if (paused && current && !audio.ended) {
        audio.pause()
        suspended = true
      } else if (enabled && suspended) {
        suspended = false
        play()
      }
    },
    say(line) {
      if (!enabled) return
      if (current && !audio.ended && !audio.error) {
        if (current === 'win' && line === 'level-up') return
        if (!audio.paused && (current === line || line === 'using-skill')) return
      }
      stop()
      current = line
      stalled = 0
      lastPosition = 0
      const file = clipName(line)
      track = mouthTracks[file]
      audio.src = '/audio/alice-audio/' + file + '.ogg'
      play()
    },
    stop,
  }
}
