import { useEffect, useRef, useState } from 'react'
import PropTypes from 'prop-types'
import { powers } from '../powers'
import { maxLevel, statsFor, upgradeCost, upgradeNames } from '../upgrades'
import { Icon } from './Controls'
import './Upgrades.css'

function preview(type, current, next) {
  const change = (a, b) => a === b ? a : <>{a} → <strong>{b}</strong></>
  const seconds = (key) => <>{change(current.duration[key], next.duration[key])}s</>
  switch (type) {
    case 'health':
      return <>{change(current.health, next.health)} hearts per run</>
    case 'life':
      return <>Heal {change(current.heal, next.heal)} · {change(current.lifeChance, next.lifeChance)}% spawn rate</>
    case 'armor':
      return <>{seconds('armor')} armor · {seconds('blocked')} clear</>
    case 'immunity':
      return <>{seconds(type)} invincible</>
    case 'dash':
      return <>Refill {change(current.dashRefill, next.dashRefill)} · {change(current.cooldown, next.cooldown)}s cooldown</>
    case 'flight':
      return <>{seconds(type)} flight time</>
    case 'slow':
      return <>{change(current.slowPercent, next.slowPercent)}% slower for {seconds(type)}</>
    case 'stop':
      return <>{seconds(type)} without new cars</>
  }
}

export default function Upgrades({ levels, coins, buy, close }) {
  const dialog = useRef(null)
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const current = statsFor(levels)
  useEffect(() => {
    const panel = dialog.current
    panel.showModal()
    return () => panel.close()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="pixel upgrades"
      aria-labelledby="upgrades-title"
      onCancel={close}
    >
      <header>
        <h2 id="upgrades-title">Upgrades</h2>
        <span className="shop-balance" aria-label={coins + ' coins'}><Icon name="coin" />{coins}</span>
      </header>
      <p>Upgrades apply from your next Classic run.</p>
      <ul>
        {Object.entries(upgradeNames).map(([type, name]) => {
          const level = levels[type]
          const cost = upgradeCost(type, level)
          const maxed = cost === null
          const next = maxed ? current : statsFor({ ...levels, [type]: level + 1 })
          const { icon, color } = powers[type] ?? powers.life
          return (
            <li key={type} style={{ '--accent': color }}>
              <div className="upgrade-icon"><Icon name={icon} /></div>
              <div className="upgrade-detail">
                <h3>{name} <span>Lv {level}/{maxLevel}</span></h3>
                <div className="upgrade-meter" aria-hidden="true">
                  {Array.from({ length: maxLevel }, (_, i) => (
                    <i key={i} className={i < level ? 'filled' : ''} />
                  ))}
                </div>
                <p>{preview(type, current, next)}</p>
              </div>
              <button
                className={maxed || cost > coins ? 'pixel' : 'pixel primary'}
                disabled={saving || maxed || cost > coins}
                aria-label={maxed ? name + ' maxed' : `Upgrade ${name} for ${cost} coins`}
                onClick={async () => {
                  setSaving(true)
                  const error = await buy(type)
                  setSaving(false)
                  setMessage(error || `${name} upgraded to level ${level + 1}!`)
                }}
              >
                {maxed ? 'Max' : <><Icon name="coin" />{cost}</>}
              </button>
            </li>
          )
        })}
      </ul>
      <footer>
        <p role="status">{message || 'Select a price to upgrade.'}</p>
        <button className="pixel" onClick={close} autoFocus>Done</button>
      </footer>
    </dialog>
  )
}

Upgrades.propTypes = {
  levels: PropTypes.object.isRequired,
  coins: PropTypes.number.isRequired,
  buy: PropTypes.func.isRequired,
  close: PropTypes.func.isRequired,
}
