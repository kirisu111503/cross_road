import { useEffect, useRef, useState } from 'react'
import PropTypes from 'prop-types'
import { skins } from '../skins'
import { drawDeathFrame } from '../deathEffects'
import { hitDuration } from '../game'
import { playSkinSound } from '../ambience'
import { Icon } from './Controls'
import './SkinShop.css'

function SkinPortrait({ id, preview, playDeath }) {
  const canvas = useRef(null)
  const frame = useRef(null)
  const { name, death } = skins[id]
  useEffect(() => {
    preview(id, canvas.current)
    return () => cancelAnimationFrame(frame.current)
  }, [id, preview])

  function replay() {
    cancelAnimationFrame(frame.current)
    playDeath(id)
    const surface = canvas.current
    const ctx = surface.getContext('2d')
    // The regular WebGL thumbnail is flipped in CSS. Canvas frames are upright.
    surface.style.transform = 'none'
    const start = performance.now()
    function animate(now) {
      const t = Math.max(0, now - start) / (hitDuration * 1000)
      if (t < 1) {
        drawDeathFrame(ctx, id, t)
        frame.current = requestAnimationFrame(animate)
      } else {
        surface.style.transform = ''
        preview(id, surface)
      }
    }
    frame.current = requestAnimationFrame(animate)
  }

  const image = (
    <span className="skin-model">
      <canvas ref={canvas} width="256" height="192" data-skin={id} aria-hidden="true" />
    </span>
  )
  if (!death) return image
  return (
    <button className="death-preview" onClick={replay} aria-label={`Preview ${name} death effect, ${death}`}>
      {image}
      <Icon name="play" />
    </button>
  )
}
SkinPortrait.propTypes = {
  id: PropTypes.string.isRequired,
  preview: PropTypes.func.isRequired,
  playDeath: PropTypes.func.isRequired,
}

export default function SkinShop({ coins, owned, equipped, unlock, equip, preview, effectsVolume, close }) {
  const dialog = useRef(null)
  const audio = useRef(null)
  function playDeath(id) {
    if (!effectsVolume || !window.AudioContext) return
    try {
      const ctx = audio.current ??= new AudioContext()
      if (ctx.state === 'suspended') ctx.resume().catch(() => {})
      playSkinSound(ctx, id, 'death', effectsVolume)
    } catch {
      // The animation still works if the browser blocks audio.
    }
  }
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [filter, setFilter] = useState('All')
  const catalog = Object.entries(skins).filter(([id, skin]) => skin.price !== null || owned.includes(id))
  useEffect(() => {
    const panel = dialog.current
    panel.showModal()
    return () => {
      panel.close()
      audio.current?.close().catch(() => {})
      audio.current = null
    }
  }, [])
  return (
    <dialog className="pixel skin-shop" ref={dialog} onCancel={close} aria-labelledby="skin-shop-title">
      <header>
        <h2 id="skin-shop-title">Skin shop</h2>
        <span className="shop-balance" aria-label={coins + ' coins'}><Icon name="coin" />{coins}</span>
      </header>
      <div className="skin-filters" role="group" aria-label="Show skins">
        {['All', 'Effects', 'Owned'].map((name) => (
          <button
            key={name}
            className="pixel"
            aria-pressed={filter === name}
            onClick={() => {
              setFilter(name)
              setMessage('')
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <ul key={filter}>
        {catalog.map(([id, { name, price, color, effect, death }]) => {
          const active = id === equipped
          const unlocked = owned.includes(id)
          if (filter === 'Effects' && !effect && !death) return null
          if (filter === 'Owned' && !unlocked) return null
          const action = active ? 'Equipped' : unlocked ? 'Equip' : 'Buy'
          const label = unlocked ? `${name} equipped` : `Buy ${name} for ${price} coins`
          return (
            <li key={id} className={active ? 'wearing' : ''} style={{ '--skin': color }}>
              <SkinPortrait id={id} preview={preview} playDeath={playDeath} />
              <h3>{name}</h3>
              {price === null && <p className="skin-exclusive">Exclusive</p>}
              {effect && <p className="skin-effect">{effect}</p>}
              {death && <p className="death-label">{death}</p>}
              <button
                className={unlocked || coins < price ? 'pixel skin-action' : 'pixel skin-action primary'}
                aria-label={unlocked && !active ? `Equip ${name}` : label}
                disabled={saving || active || (!unlocked && coins < price)}
                onClick={async () => {
                  setSaving(true)
                  const error = await (unlocked ? equip(id) : unlock(id))
                  setSaving(false)
                  setMessage(error || (unlocked ? `${name} equipped!` : `${name} unlocked! Select Equip to wear it.`))
                }}
              >
                {action}
                {!unlocked && <><Icon name="coin" />{price}</>}
              </button>
            </li>
          )
        })}
      </ul>
      <footer>
        <p role="status">{message || (filter === 'Effects'
          ? 'Select a slime to preview its death effect.'
          : `${owned.length} of ${catalog.length} skins owned`)}</p>
        <button className="pixel" autoFocus onClick={close}>Done</button>
      </footer>
    </dialog>
  )
}

SkinShop.propTypes = {
  coins: PropTypes.number.isRequired,
  owned: PropTypes.arrayOf(PropTypes.string).isRequired,
  equipped: PropTypes.string.isRequired,
  unlock: PropTypes.func.isRequired,
  equip: PropTypes.func.isRequired,
  preview: PropTypes.func.isRequired,
  effectsVolume: PropTypes.number.isRequired,
  close: PropTypes.func.isRequired,
}
