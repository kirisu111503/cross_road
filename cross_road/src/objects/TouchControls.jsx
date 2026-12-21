import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import PropTypes from 'prop-types'
import { moveStick, press } from '../game'
import { maxDashes } from '../powers'
import { controlNames, controlRanges, relativePosition, touchLayout } from '../touchLayout'
import { Icon } from './Controls'
import './TouchControls.css'

function Joystick({ game, canvas }) {
  const base = useRef(null)
  const thumb = useRef(null)
  useLayoutEffect(() => {
    if (!game) return
    const run = game.current
    const pad = base.current
    const knob = thumb.current
    const target = canvas ?? pad
    let pointer = null
    let centerX, centerY, radius

    function steer(event) {
      if (pointer !== event.pointerId) return
      const x = event.clientX - centerX
      const y = event.clientY - centerY
      const scale = radius / Math.max(radius, Math.hypot(x, y))
      knob.style.transform = `translate(${x * scale}px, ${y * scale}px)`
      moveStick(run, x / radius, -y / radius)
    }
    function start(event) {
      if (pointer !== null || event.button !== 0 || run.hit || run.waitingToRespawn) return
      if (canvas && event.pointerType === 'mouse') return
      // Claim only the steering finger before the camera handles other drags.
      event.preventDefault()
      pointer = event.pointerId
      target.setPointerCapture(pointer)
      if (canvas) {
        pad.style.left = event.clientX + 'px'
        pad.style.top = event.clientY + 'px'
        pad.hidden = false
      }
      const box = pad.getBoundingClientRect()
      centerX = canvas ? event.clientX : box.left + box.width / 2
      centerY = canvas ? event.clientY : box.top + box.height / 2
      radius = box.width * 0.31
      steer(event)
    }
    function release(event) {
      if (event.pointerId != null && pointer !== event.pointerId) return
      pointer = null
      run.stick = null
      knob.style.transform = ''
      if (canvas) pad.hidden = true
    }
    target.addEventListener('pointerdown', start, true)
    target.addEventListener('pointermove', steer)
    target.addEventListener('lostpointercapture', release)
    target.addEventListener('pointercancel', release)
    window.addEventListener('resize', release)
    return () => {
      run.stick = null
      target.removeEventListener('pointerdown', start, true)
      target.removeEventListener('pointermove', steer)
      target.removeEventListener('lostpointercapture', release)
      target.removeEventListener('pointercancel', release)
      window.removeEventListener('resize', release)
    }
  }, [game, canvas])
  return (
    <div
      ref={base}
      hidden={!!canvas}
      className="joystick"
      role="group"
      aria-label="Movement joystick"
    >
      {[0, 90, 180, 270].map(angle => (
        <span key={angle} style={{ transform: `rotate(${angle}deg)` }}><Icon name="up" /></span>
      ))}
      <i ref={thumb} />
    </div>
  )
}
Joystick.propTypes = { game: PropTypes.object, canvas: PropTypes.object }

const names = { move: 'pad', dash: 'Dash', jump: 'Jump' }
const nudges = { ArrowUp: [0, -5], ArrowDown: [0, 5], ArrowLeft: [-5, 0], ArrowRight: [5, 0] }

// The editor and the game share the same placement code and button sizes.
export default function TouchControls({ touch, game, hud, canvas, flightMeter, save, cancel }) {
  const editing = !!save
  const surface = useRef(null)
  const drag = useRef(null)
  const [draft, setDraft] = useState(touch)
  const [selected, setSelected] = useState('move')
  const [preview, setPreview] = useState(null)
  const [areas, setAreas] = useState({})
  useLayoutEffect(() => {
    const element = surface.current
    function measure() {
      const width = element.clientWidth
      const height = element.clientHeight
      const orientation = window.matchMedia('(orientation: portrait)').matches ? 'portrait' : 'landscape'
      drag.current = null
      setPreview(null)
      const bounds = width && height ? { width, height } : null
      setAreas(current => ({ ...current, orientation, [orientation]: bounds }))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const { orientation } = areas
  const area = areas[orientation]
  const style = touch.style
  const floating = style === 'floating'
  const positions = (editing ? draft : touch)[orientation]
  const layout = useMemo(() => {
    if (!area) return null
    const controls = floating && editing && preview
      ? { ...positions, move: { ...positions.move, ...preview } } : positions
    const next = touchLayout(area, style, controls)
    // A smaller window or a different pad shape can make previous placements collide.
    return !editing && next.overlap ? touchLayout(area, style, positions, true) : next
  }, [area, style, positions, editing, floating, preview])
  // Rotation can leave an unfinished drag in the other layout. Validate both
  // before committing edits so turning the phone cannot bypass the warning.
  const other = orientation === 'portrait' ? 'landscape' : 'portrait'
  const otherOverlap = editing && areas[other] && draft[other] !== touch[other]
    && touchLayout(areas[other], style, draft[other]).overlap
  const warning = layout?.overlap ? 'Separate controls.'
    : otherOverlap ? `Fix ${other} overlap.` : ''
  const empty = hud?.dashes === 0
  const cooling = !empty && hud?.delay > 0

  function update(name, change) {
    setDraft(current => {
      const controls = current[orientation]
      return { ...current, [orientation]: { ...controls, [name]: { ...controls[name], ...change } } }
    })
  }

  function place(name, left, top) {
    const box = layout.boxes[name]
    const point = relativePosition(left, top, box, area)
    if (floating && name === 'move') {
      // A floating preview must never overwrite the fixed joystick's saved position.
      setPreview(point)
    } else update(name, point)
  }

  function previewStick(event) {
    if (event.target !== event.currentTarget || !layout || drag.current) return
    const rect = surface.current.getBoundingClientRect()
    const box = layout.boxes.move
    setSelected('move')
    place('move', event.clientX - rect.left - box.width / 2, event.clientY - rect.top - box.height / 2)
  }

  function slider(key, label) {
    const { min, max } = controlRanges[key]
    const value = positions?.[selected]?.[key] ?? 100
    return (
      <label>
        {label} <span>{value}%</span>
        <input
          className="pixel-slider"
          type="range"
          aria-label={label}
          aria-valuetext={value + '%'}
          min={min}
          max={max}
          step={5}
          value={value}
          style={{ '--level': (value - min) / (max - min) * 100 + '%' }}
          onChange={event => update(selected, { [key]: event.target.valueAsNumber })}
        />
      </label>
    )
  }

  function draggable(name, box) {
    return {
      role: 'button',
      tabIndex: 0,
      'aria-label': 'Move ' + names[name],
      'aria-pressed': selected === name,
      onClick: () => setSelected(name),
      onPointerDown(event) {
        if (event.button !== 0 || drag.current) return
        event.preventDefault()
        setSelected(name)
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { id: event.pointerId, x: event.clientX - box.left, y: event.clientY - box.top }
      },
      onPointerMove(event) {
        const start = drag.current
        if (start?.id === event.pointerId) place(name, event.clientX - start.x, event.clientY - start.y)
      },
      onLostPointerCapture(event) {
        if (drag.current?.id === event.pointerId) drag.current = null
      },
      onKeyDown(event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          setSelected(name)
          return
        }
        const delta = nudges[event.key]
        if (!delta) return
        event.preventDefault()
        setSelected(name)
        place(name, box.left + delta[0], box.top + delta[1])
      },
    }
  }

  function button(action, content, extra = '') {
    const className = 'pixel ' + action + extra
    if (editing) return <span className={className} key={action}>{content}</span>
    return (
      <button
        key={action}
        className={className}
        aria-label={names[action] ?? action}
        onPointerDown={event => {
          event.preventDefault()
          event.currentTarget.setPointerCapture(event.pointerId)
          press(game.current, event.pointerId, action)
        }}
        onLostPointerCapture={event => game.current.held.delete(event.pointerId)}
        onClick={event => {
          if (!event.detail) {
            press(game.current, 'keyboard', action)
            game.current.held.delete('keyboard')
          }
        }}
      >
        {content}
      </button>
    )
  }

  function content(name) {
    if (name === 'move') {
      if (style !== 'arrows') {
        return <Joystick game={game} canvas={floating ? canvas : null} key={hud?.hit ? 'hit' : 'ready'} />
      }
      return <div className="pad">{['up', 'left', 'down', 'right'].map(d => button(d, <Icon name="up" />))}</div>
    }
    if (name === 'jump') {
      const meter = flightMeter ?? <strong className="flight-time"><Icon name="wings" />3.0s</strong>
      return button('jump', <>{hud?.flying ? 'Fly' : 'Jump'}{meter}</>)
    }
    return button('dash', <>
      {cooling ? hud.delay.toFixed(1) : <Icon name="dash" />}
      <span>{hud?.dashes ?? maxDashes}/{maxDashes}</span>
    </>, empty ? ' empty' : cooling ? ' cooling' : '')
  }

  return (
    <>
      {editing && (
        <header className="layout-tools">
          <div>
            <h2 id="settings-title">{orientation} · {selected === 'move' ? style : names[selected]}</h2>
            <p role="status" className={warning ? 'overlap' : ''}>
              {warning || (floating ? 'Tap to preview stick.' : 'Tap or drag a control.')}
            </p>
          </div>
          <div className="layout-sliders">
            {slider('size', 'Size')}
            {slider('opacity', 'Opacity')}
          </div>
          <div>
            <button className="pixel" onClick={cancel}>Cancel</button>
            <button className="pixel" onClick={() => setDraft({ ...draft, [orientation]: {} })}>Reset</button>
            <button className="pixel primary" disabled={!layout || !!warning}
              onClick={() => save(draft)}>Save</button>
          </div>
        </header>
      )}
      <div
        className={floating ? 'touch-surface floating' : 'touch-surface'}
        ref={surface}
        onPointerDown={editing && floating ? previewStick : undefined}
        onContextMenu={event => event.preventDefault()}
      >
        {layout && controlNames.map(name => (
          <div
            key={name}
            className={'touch-item ' + (name === 'move' ? 'movement' : 'actions')}
            style={{
              ...layout.boxes[name],
              '--size': layout.sizes[name] + 'px',
              '--control-opacity': (positions[name]?.opacity ?? 100) / 100,
            }}
            {...(editing ? draggable(name, layout.boxes[name]) : {})}
          >
            {content(name)}
          </div>
        ))}
      </div>
    </>
  )
}

TouchControls.propTypes = {
  touch: PropTypes.object.isRequired,
  game: PropTypes.object,
  canvas: PropTypes.object,
  hud: PropTypes.object,
  flightMeter: PropTypes.node,
  save: PropTypes.func,
  cancel: PropTypes.func,
}
