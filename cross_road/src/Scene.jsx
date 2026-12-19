import { useCallback, useEffect, useRef, useState } from 'react'
import PropTypes from 'prop-types'
import { lives, newGame, pause, press, step } from './game'
import { maxDashes, notices, powers } from './powers'
import { skyState } from './weather'
import { syncRoundAudio } from './ambience'
import { createFramePacer, createFpsMeter } from './frameTiming'
import { Icon, Tools } from './objects/Controls'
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
const timedPowers = ['armor', 'immunity', 'slow']

function display(g) {
  const { phase, condition } = skyState(g.weather)
  return {
    phase,
    condition,
    state: g.state,
    score: g.score,
    hearts: g.hearts,
    dashes: g.dashes,
    flight: Math.ceil(g.flight * 10) / 10,
    flying: !!g.move?.flying,
    armor: Math.ceil(g.armor * 10) / 10,
    slow: Math.ceil(g.slow * 10) / 10,
    notice: g.noticeTime > 0 ? g.notice : null,
    row: Math.floor(g.y * 10) / 10,
    finish: g.finish,
    environment: g.environment,
    immunity: Math.ceil(g.immunity * 10) / 10,
    delay: Math.ceil(g.wait * 10) / 10,
    hit: g.hit > 0,
  }
}

export default function Scene({
  world,
  options,
  quit,
  music,
  ambience,
  effectsVolume,
  openSettings,
  muted,
  toggle,
  onRecord,
  lastEnvironment,
}) {
  const game = useRef(null)
  if (!game.current) game.current = newGame(0, lives, Math.random, { environment: lastEnvironment })
  const [hud, setHud] = useState(() => display(game.current))
  const [fps, setFps] = useState(null)
  const [backgrounded, setBackgrounded] = useState(document.hidden)
  const latest = useRef(hud)
  const sound = useRef({})
  const effectLevel = useRef(effectsVolume)
  useEffect(() => {
    effectLevel.current = effectsVolume
    for (const effect of Object.values(sound.current)) effect.volume = effectsVolume
  }, [effectsVolume])
  const record = useRef(onRecord)
  record.current = onRecord

  const update = useCallback(() => {
    const next = display(game.current)
    if (Object.keys(next).some((key) => next[key] !== latest.current[key])) {
      latest.current = next
      setHud(next)
    }
  }, [])

  const resume = useCallback(() => {
    const g = game.current
    if (g.state === 'clear') {
      sound.current.clear?.pause()
      game.current = newGame(g.score, g.hearts, Math.random, g)
    } else if (g.state === 'over') {
      sound.current.hit?.pause()
      game.current = newGame(0, lives, Math.random, { environment: g.environment })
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
    function resize() {
      dirty = true
    }
    function playPop() {
      if (!audio.muted && !document.hidden) ambience.current?.pop(effectLevel.current)
    }
    function tick(now) {
      const delta = Math.max(0, Math.min(0.1, (now - last) / 1000))
      last = now
      const g = game.current
      if (g.state === 'running') {
        elapsed += delta
        while (elapsed >= fixedStep) {
          elapsed -= fixedStep
          const event = step(g, fixedStep, playPop)
          if (event) {
            if (event === 'clear') record.current(g.score)
            const enabled = event !== 'clear' || options.winnerSounds
            if (enabled && !audio.muted && effectLevel.current > 0) {
              const effect = (sound.current[event] ??= new Audio(
                event === 'hit' ? '/splat.mp3' : '/levelup.mp3',
              ))
              effect.currentTime = event === 'hit' ? 0 : 1
              effect.volume = effectLevel.current
              effect.play().catch(() => {})
            }
          }
        }
        // Simulation and input keep their own timing even when a draw is skipped.
        if (g.state !== 'running' || frameDue(now)) {
          update()
          dirty = true
        }
      }
      // Keep bird calls and crickets scheduled even while the result is shown.
      if (g.state !== 'paused' && !audio.muted && !document.hidden) {
        ambience.current?.update(g, options.weather)
      }
      if (g.state !== 'running') countFrame = null
      if (dirty) {
        world.draw(g, now, options)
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
  }, [stop, resume, update, music, ambience, world, options])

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
  const condition = options.weather ? hud.condition : 'clear'
  const reward = notices[hud.notice]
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
          <span>LV {hud.state === 'clear' ? hud.score : hud.score + 1}</span>
          <div className="lives" role="img" aria-label={hud.hearts + ' lives'}>
            {Array.from({ length: lives }, (_, i) => (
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
          </span>
          <div
            className="progress"
            aria-label="Level progress"
            role="progressbar"
            aria-valuemax={hud.finish}
            aria-valuenow={hud.row}
          >
            <div style={{ width: (hud.row / hud.finish) * 100 + '%' }} />
          </div>
        </div>
        {activePowers.length > 0 && (
          <div className="powers pixel">
            {activePowers.map((type) => {
              const { icon, color, duration, label } = powers[type]
              const name = type === 'slow' ? 'Slow' : label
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
          {reward.label}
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
              {hud.score} {hud.score === 1 ? 'crossing' : 'crossings'} complete
            </p>
            <button autoFocus className="pixel primary" onClick={resume}>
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
}
