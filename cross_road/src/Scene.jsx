import { useCallback, useEffect, useRef, useState } from 'react'
import PropTypes from 'prop-types'
import { newGame, newRun, pause, press, respawnProtection, step } from './game'
import { maxDashes, notices } from './powers'
import { skyState } from './weather'
import { syncRoundAudio } from './ambience'
import { aliceGreeting, createAliceVoice } from './aliceVoice'
import { createFramePacer, createFpsMeter } from './frameTiming'
import { CoinCount, Icon, Tools } from './objects/Controls'
import './Scene.css'

const keys = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  Space: 'jump',
  KeyQ: 'dash',
}
const dialogs = {
  paused: ['Paused', 'Resume'],
  over: ['Game over', 'Try again'],
  clear: ['You made it!', 'Next level'],
}
const timedPowers = ['armor', 'blocked', 'immunity', 'slow', 'stop']

function display(g, waitingForWin = false) {
  const { phase, condition } = skyState(g.weather)
  return {
    phase,
    condition,
    state: g.state,
    waitingForWin,
    score: g.score,
    hearts: g.hearts,
    gained: g.gained,
    bubbleProtection: g.bubbleProtection,
    dashes: g.dashes,
    flight: Math.ceil(g.flight * 10) / 10,
    flying: !!g.move?.flying,
    armor: Math.ceil(g.armor * 10) / 10,
    blocked: Math.ceil((g.lanes.find((lane) => lane.clearTime)?.clearTime ?? 0) * 10) / 10,
    slow: Math.ceil(g.slow * 10) / 10,
    stop: Math.ceil(g.stop * 10) / 10,
    notice: g.noticeTime > 0 ? g.notice : null,
    row: Math.floor(g.y * 10) / 10,
    finish: g.finish,
    environment: g.environment,
    immunity: Math.ceil(g.immunity * 10) / 10,
    delay: Math.ceil(g.wait * 10) / 10,
    hit: g.hit > 0 || g.waitingToRespawn,
  }
}

export default function Scene({
  world,
  mode,
  best,
  equippedSkin,
  options,
  quit,
  music,
  ambience,
  effectsVolume,
  openSettings,
  muted,
  toggle,
  onRecord,
  levels,
  coins,
  coinsSaved,
  collectCoin,
  lastEnvironment,
}) {
  const game = useRef(null)
  const latestLevels = useRef(levels)
  latestLevels.current = levels
  if (!game.current) game.current = newRun(levels, lastEnvironment, equippedSkin, mode)
  const { stats } = game.current
  const [hud, setHud] = useState(() => display(game.current))
  const [fps, setFps] = useState(null)
  const [backgrounded, setBackgrounded] = useState(document.hidden)
  const latest = useRef(hud)
  const advanceButton = useRef(null)
  const sound = useRef({})
  const voice = useRef(null)
  useEffect(() => {
    game.current.equippedSkin = equippedSkin
    if (equippedSkin !== 'exclusive') return
    const alice = createAliceVoice(new Audio())
    voice.current = alice
    return () => {
      alice.stop()
      voice.current = null
    }
  }, [equippedSkin])
  useEffect(() => {
    voice.current?.sync(effectsVolume, muted, backgrounded || hud.state === 'paused')
  }, [equippedSkin, effectsVolume, muted, backgrounded, hud.state])
  const effectLevel = useRef(effectsVolume)
  useEffect(() => {
    effectLevel.current = effectsVolume
    for (const effect of Object.values(sound.current)) effect.volume = effectsVolume
  }, [effectsVolume])
  const record = useRef(onRecord)
  record.current = onRecord

  const update = useCallback((delta = 0) => {
    const g = game.current
    const next = display(g, g.state === 'clear' && voice.current?.waitingFor('win', delta))
    if (Object.keys(next).some((key) => next[key] !== latest.current[key])) {
      latest.current = next
      setHud(next)
    }
  }, [])

  useEffect(() => {
    if (hud.state === 'clear' && !hud.waitingForWin && document.activeElement === document.body) {
      advanceButton.current?.focus()
    }
  }, [hud.state, hud.waitingForWin])

  const resume = useCallback(() => {
    const g = game.current
    if (g.state === 'clear') {
      if (voice.current?.waitingFor('win')) return
      sound.current.clear?.pause()
      game.current = newGame(g.score, g.hearts, Math.random, g)
    } else if (g.state === 'over') {
      sound.current.hit?.pause()
      game.current = newRun(latestLevels.current, g.environment, g.equippedSkin, g.mode)
    } else g.state = 'running'
    // Retry interrupted playback directly in the button/key gesture.
    syncRoundAudio(music.current, ambience.current, game.current, document.hidden)
    setFps(null)
    update()
  }, [update, music, ambience])

  const stop = useCallback(() => {
    pause(game.current)
    update()
  }, [update])

  useEffect(() => {
    syncRoundAudio(music.current, ambience.current, game.current, backgrounded)
    for (const effect of Object.values(sound.current)) effect.muted = muted || backgrounded
  }, [hud.state, hud.environment, muted, backgrounded, music, ambience])

  useEffect(() => {
    const audio = music.current
    let frame,
      last = performance.now(),
      dirty = true
    const fixedStep = 1 / 120
    const frameDue = createFramePacer(options.fpsLimit)
    let countFrame
    let elapsed = 0
    let lastSpeech = 0
    function resize() {
      dirty = true
    }
    function onPickup(type) {
      if (type === 'coin') collectCoin()
      if (!audio.muted && !document.hidden) {
        ambience.current?.action(game.current.equippedSkin, type === 'coin' ? 'coin' : 'bubble', effectLevel.current)
        if (type !== 'coin') voice.current?.say('get-power')
      }
    }
    function playResult(event) {
      if (audio.muted || document.hidden || !effectLevel.current) return
      if (event === 'clear' && !options.winnerSounds) return
      if (event === 'hit') {
        voice.current?.say('defeated')
        if (ambience.current?.action(game.current.equippedSkin, 'death', effectLevel.current)) return
      } else if (voice.current) {
        voice.current.say('win')
        return
      }
      const effect = (sound.current[event] ??= new Audio(
        event === 'hit' ? '/splat.mp3' : '/levelup.mp3',
      ))
      effect.currentTime = event === 'hit' ? 0 : 1
      effect.volume = effectLevel.current
      effect.play().catch(() => {})
    }
    function tick(now) {
      const delta = Math.max(0, Math.min(0.1, (now - last) / 1000))
      last = now
      const g = game.current
      if (g.state === 'running') {
        const previousScore = g.score
        elapsed += delta
        while (elapsed >= fixedStep) {
          elapsed -= fixedStep
          if (voice.current && !document.hidden && !audio.muted && effectLevel.current > 0 && g.time === 0) {
            if (!g.score) voice.current.say(aliceGreeting())
            else if (options.winnerSounds) voice.current.say('level-up')
          }
          const previousMove = g.move
          const wasFlying = g.move?.flying
          const holdRespawn = (g.hit > 0 || g.waitingToRespawn) && voice.current?.waitingFor('defeated', fixedStep)
          const event = step(g, fixedStep, onPickup, holdRespawn)
          if (!audio.muted && !document.hidden && effectLevel.current > 0) {
            if (!wasFlying && g.move?.flying) {
              ambience.current?.action(g.equippedSkin, 'fly', effectLevel.current)
              voice.current?.say('using-skill')
            }
            if (g.move !== previousMove && g.move?.action === 'dash') {
              ambience.current?.action(g.equippedSkin, 'dash', effectLevel.current)
              voice.current?.say('battle')
            }
          }
          if (event) playResult(event)
        }
        if (g.score > previousScore) record.current(g.score)
        // Simulation and input keep their own timing even when a draw is skipped.
        if (g.state !== 'running' || frameDue(now)) {
          update()
          dirty = true
        }
      } else if (g.state === 'clear' && latest.current.waitingForWin) {
        // A cleared level no longer advances the simulation. Keep checking
        // playback until the victory line ends or becomes unavailable.
        update(delta)
      }
      // Keep bird calls and crickets scheduled even while the result is shown.
      const flying = g.state === 'running' && g.move?.flying && !g.hit && !audio.muted && !document.hidden
      ambience.current?.flight(flying ? g.equippedSkin : null, effectLevel.current)
      if (g.state !== 'paused' && !audio.muted && !document.hidden) {
        ambience.current?.update(g, options.weather)
      }
      if (g.state !== 'running') countFrame = null
      const speech = g.state === 'paused' ? 0 : voice.current?.mouthOpen() ?? 0
      // The level stops moving at the finish, but Alice can still be speaking.
      if (g.state !== 'running' && speech !== lastSpeech && frameDue(now)) dirty = true
      if (dirty) {
        world.draw(g, now, options, speech)
        lastSpeech = speech
        if (options.showFps && g.state === 'running') {
          countFrame ??= createFpsMeter(setFps)
          countFrame(now)
        }
      }
      dirty = false
      frame = requestAnimationFrame(tick)
    }
    function keyDown(e) {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      const g = game.current
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (!e.repeat) {
          if (g.state === 'paused') resume()
          else stop()
        }
        return
      }
      if (g.state !== 'running' || !keys[e.code]) return
      if (e.code === 'Space' && e.target.matches?.('button:not(.jump):focus-visible')) return
      e.preventDefault()
      if (!e.repeat) press(g, e.code, keys[e.code])
    }
    function keyUp(e) {
      game.current.held.delete(e.code)
    }
    function background() {
      setBackgrounded(true)
      stop()
    }
    function visibility() {
      if (document.hidden) background()
      else setBackgrounded(false)
    }
    // Drag to check either direction without locking the mouse or changing
    // the movement axes. The camera settles behind the player on release.
    let drag
    function lookStart(e) {
      if (e.button !== 0 || game.current.state !== 'running') return
      drag = { id: e.pointerId, x: e.clientX }
      world.canvas.setPointerCapture(e.pointerId)
    }
    function lookMove(e) {
      if (e.pointerId !== drag?.id || game.current.state !== 'running') return
      game.current.look = Math.max(-1.15, Math.min(1.15, ((drag.x - e.clientX) * 3) / window.innerWidth))
    }
    function lookEnd(e) {
      if (e.pointerId !== drag?.id) return
      drag = null
      game.current.look = 0
    }

    resize()
    frame = requestAnimationFrame(tick)
    window.addEventListener('keydown', keyDown)
    window.addEventListener('keyup', keyUp)
    window.addEventListener('blur', background)
    window.addEventListener('focus', visibility)
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', visibility)
    world.canvas.addEventListener('pointerdown', lookStart)
    world.canvas.addEventListener('pointermove', lookMove)
    world.canvas.addEventListener('lostpointercapture', lookEnd)
    const effects = sound.current
    return () => {
      cancelAnimationFrame(frame)
      for (const effect of Object.values(effects)) effect.pause()
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('keyup', keyUp)
      window.removeEventListener('blur', background)
      window.removeEventListener('focus', visibility)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', visibility)
      world.canvas.removeEventListener('pointerdown', lookStart)
      world.canvas.removeEventListener('pointermove', lookMove)
      world.canvas.removeEventListener('lostpointercapture', lookEnd)
    }
  }, [stop, resume, update, music, ambience, world, options, collectCoin])

  function control(action, content) {
    return (
      <button
        key={action}
        className={`pixel ${action}${action === 'dash' ? dashStyle : ''}`}
        aria-label={action === 'dash' ? 'Dash' : action}
        onPointerDown={(e) => {
          e.preventDefault()
          e.currentTarget.setPointerCapture(e.pointerId)
          press(game.current, e.pointerId, action)
        }}
        onLostPointerCapture={(e) => game.current.held.delete(e.pointerId)}
        onClick={(e) => {
          if (!e.detail) {
            press(game.current, 'keyboard', action)
            game.current.held.delete('keyboard')
          }
        }}
      >
        {content}
      </button>
    )
  }

  const dialog = dialogs[hud.state]
  const unlimited = mode === 'unlimited'
  const distance = hud.score + (hud.score === 1 ? ' row' : ' rows')
  const condition = options.weather ? hud.condition : 'clear'
  const reward = notices[hud.notice]
  let rewardLabel = reward?.label
  if (hud.notice === 'slow') rewardLabel = `Traffic −${stats.slowPercent}%`
  if (hud.notice === 'life' && hud.gained > 1) rewardLabel = `+${hud.gained} lives`
  if (hud.notice === 'dash' && hud.gained > 1) rewardLabel = `+${hud.gained} dashes`
  const activePowers = timedPowers.filter((type) => hud[type] > 0)
  const dashCount = hud.dashes + '/' + maxDashes
  const cooling = hud.dashes > 0 && hud.delay > 0
  const dashStyle = !hud.dashes ? ' empty' : cooling ? ' cooling' : ''
  const flightMeter = (
    <strong
      className={hud.flight ? 'flight-time' : 'flight-time empty'}
      aria-label={`Flight time remaining: ${hud.flight.toFixed(1)} seconds`}
    >
      <Icon name="wings" />{hud.flight.toFixed(1)}s
    </strong>
  )
  return (
    <>
      <div className="readouts">
        <div className="status pixel">
          <span>{unlimited ? distance : 'LV ' + (hud.state === 'clear' ? hud.score : hud.score + 1)}</span>
          <div className="lives" role="img" aria-label={hud.hearts + ' lives'}>
            {Array.from({ length: stats.health }, (_, i) => (
              <span key={i} className={i < hud.hearts ? '' : 'lost'}>
                <Icon name="heart" />
              </span>
            ))}
          </div>
        </div>
        <div className="route pixel">
          <span className="location">
            <span role="img" className="weather" aria-label={hud.phase + ', ' + condition}>
              <Icon name={hud.phase === 'Night' ? 'moon' : 'sun'} />
              {condition !== 'clear' && <Icon name={condition} />}
            </span>
            {hud.environment}
            <CoinCount coins={coins} saved={coinsSaved} />
          </span>
          {unlimited ? (
            <span className="road-best"><Icon name="trophy" /> Best {best} {best === 1 ? 'row' : 'rows'}</span>
          ) : (
            <div
              className="progress"
              aria-label="Level progress"
              role="progressbar"
              aria-valuemax={hud.finish}
              aria-valuenow={hud.row}
            >
              <div style={{ width: (hud.row / hud.finish) * 100 + '%' }} />
            </div>
          )}
        </div>
        {activePowers.length > 0 && (
          <div className="powers pixel">
            {activePowers.map((type) => {
              const { icon, color, label: name } = notices[type]
              const duration = type === 'immunity' && !hud.bubbleProtection
                ? respawnProtection : stats.duration[type]
              return (
                <div key={type} role="timer" aria-label={name} style={{ color }}>
                  <Icon name={icon} />
                  <span>{name}</span>
                  {hud[type].toFixed(1)}s
                  <div className="power-track">
                    <div style={{ transform: `scaleX(${hud[type] / duration})` }} />
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
      {reward && !hud.hit && !dialog && (
        <div key={hud.notice} className="pickup pixel" role="status" style={{ color: reward.color }}>
          <Icon name={reward.icon} />
          {rewardLabel}
          {hud.notice === 'dashCooldown' && ` ${hud.delay.toFixed(1)}s`}
        </div>
      )}
      {hud.hit && (
        <div className="impact" role="status">
          -1 <Icon name="heart" />
        </div>
      )}
      {!dialog && (
        <>
          <Tools muted={muted} toggle={toggle} pause={stop}>
            {options.showFps && (
              <span className="pixel fps">
                <b>{fps ?? '–'}</b> FPS
              </span>
            )}
          </Tools>
          <div className="pad" onContextMenu={(e) => e.preventDefault()}>
            {['up', 'left', 'down', 'right'].map((d) => control(d, <Icon name="up" />))}
          </div>
          <div className="hints pixel">
            <span>
              <kbd>WASD</kbd> / Arrows
            </span>
            <span>
              <kbd>Space</kbd> Jump / Hold to fly {flightMeter}
            </span>
            <span>
              <kbd>Q</kbd> Dash <strong className={hud.dashes ? 'charges' : 'empty'}>{dashCount}</strong>
              {cooling && ' ' + hud.delay.toFixed(1) + 's'}
            </span>
            <span>
              <kbd>Esc</kbd> Pause
            </span>
          </div>
          <div className="actions" onContextMenu={(e) => e.preventDefault()}>
            {control(
              'dash',
              <>
                {cooling ? hud.delay.toFixed(1) : <Icon name="dash" />}
                <span>{dashCount}</span>
              </>,
            )}
            {control('jump', <>{hud.flying ? 'Fly' : 'Jump'}{flightMeter}</>)}
          </div>
        </>
      )}
      {dialog && (
        <div className="shade">
          <section className="dialog pixel" role="dialog" aria-modal="true" aria-label={dialog[0]}>
            <h2>{dialog[0]}</h2>
            <p>
              {unlimited
                ? <>Unlimited Road<br />{distance} · Best {best}</>
                : <>{hud.score} {hud.score === 1 ? 'crossing' : 'crossings'} complete</>}
            </p>
            <button
              ref={advanceButton}
              autoFocus
              className="pixel primary"
              disabled={hud.waitingForWin}
              onClick={resume}
            >
              {hud.waitingForWin && <Icon name="sound" />}
              {dialog[1]}
            </button>
            {hud.state === 'paused' && (
              <button className="pixel" onClick={openSettings}>
                <Icon name="settings" /> Settings
              </button>
            )}
            <button className="pixel" onClick={() => quit(hud.environment)}>
              Main menu
            </button>
          </section>
        </div>
      )}
    </>
  )
}
Scene.propTypes = {
  world: PropTypes.object.isRequired,
  mode: PropTypes.oneOf(['classic', 'unlimited']).isRequired,
  best: PropTypes.number.isRequired,
  equippedSkin: PropTypes.string.isRequired,
  options: PropTypes.object.isRequired,
  lastEnvironment: PropTypes.string,
  quit: PropTypes.func,
  music: PropTypes.object,
  ambience: PropTypes.object.isRequired,
  effectsVolume: PropTypes.number.isRequired,
  openSettings: PropTypes.func.isRequired,
  muted: PropTypes.bool,
  toggle: PropTypes.func,
  onRecord: PropTypes.func,
  levels: PropTypes.object.isRequired,
  coins: PropTypes.number.isRequired,
  coinsSaved: PropTypes.bool.isRequired,
  collectCoin: PropTypes.func.isRequired,
}
