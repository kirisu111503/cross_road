import { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import { powerIcons } from '../powers'

const icons = {
  ...powerIcons,
  gamepad: 'M2 3h12v2h1v3h1v6h-3v-1h-1v-2H4v2H3v1H0V8h1V5h1zM4 5v2H2v1h2v2h1V8h2V7H5V5zm7 0v2h2V5zm-2 3v2h2V8z',
  snow: 'M7 0h2v3l2-2 1 1-3 3v2h2l3-3 1 1-2 2h3v2h-3l2 2-1 1-3-3H9v2l3 3-1 1-2-2v3H7v-3l-2 2-1-1 3-3V9H5l-3 3-1-1 2-2H0V7h3L1 5l1-1 3 3h2V5L4 2l1-1 2 2z',
  gift: 'M2 1h4v1h1v1h2V2h1V1h4v4h2v3H9V5H7v3H0V5h2zM4 3v2h2V4H5V3zM12 3h-1v1h-1v1h2zM1 9h6v6H1zM9 9h6v6H9z',
  shop: 'M2 1h12v2H2zM2 4h12l2 4v1h-3V8h-1v1H9V8H7v1H4V8H3v1H0V8zM1 10h2v3h4v-3h4v4h2v-4h2v6H1z',
  download: 'M6 1h4v6h3L8 12 3 7h3zM1 11h2v2h10v-2h2v4H1z',
  fps: 'M1 9h3v6H1zm5-4h4v10H6zm6-4h3v14h-3z',
  display: 'M0 1h16v11H9v1h3v2H4v-2h3v-1H0zM2 3v7h12V3z',
  shadow: 'M5 1h6v1h2v2h1v4h-1v2h-2v1H5v-1H3V8H2V4h1V2h2zM5 3v1H4v2h2V5h2V3zM1 12h14v1h1v1h-3v1H3v-1H0v-1h1z',
  settings:
    'M6 0h4v2h2V1h2v1h1v2h-1v2h2v4h-2v2h1v2h-1v1h-2v-1h-2v2H6v-2H4v1H2v-1H1v-2h1v-2H0V6h2V4H1V2h1V1h2v1h2zM6 5h4v1h1v4h-1v1H6v-1H5V6h1z',
  stop: 'M2 2h12v12H2z',
  sun: 'M6 4h4v1h1v1h1v4h-1v1h-1v1H6v-1H5v-1H4V6h1V5h1zM7 0h2v3H7zm0 13h2v3H7zM0 7h3v2H0zm13 0h3v2h-3zM2 2h2v2H2zm10 0h2v2h-2zM2 12h2v2H2zm10 0h2v2h-2z',
  moon: 'M6 1h3v2H7v5h1v2h2v1h4V9h1v3h-2v2h-2v1H5v-1H3v-2H1V5h2V3h3zM12 2h1v2h2v1h-2v2h-1V5h-2V4h2z',
  rain: 'M5 1h5v1h2v2h2v1h2v4H0V5h2V4h2V2h1zM3 10h2v3H3v2H1v-2h2zm5 0h2v3H8v2H6v-2h2zm5 0h2v3h-2v2h-2v-2h2z',
  fog: 'M2 2h9v2H2zm11 0h3v2h-3zM0 5h14v2H0zm1 3h5v2H1zm7 0h8v2H8zM3 11h11v2H3z',
  play: 'M3 1h2v1h2v2h3v2h3v1h2v2h-2v1h-3v2H7v2H5v1H3z',
  pause: 'M2 2h5v12H2zm7 0h5v12H9z',
  sound: 'M0 6h3V5h1V4h1V3h1V2h2v12H6v-1H5v-1H4v-1H3v-1H0zm10-1h2v6h-2zm2-3h2v2h-2zm2 2h2v8h-2zm-2 8h2v2h-2z',
  muted:
    'M0 6h3V5h1V4h1V3h1V2h2v12H6v-1H5v-1H4v-1H3v-1H0zm10-1h2v2h-2zm4 0h2v2h-2zm-2 2h2v2h-2zm-2 2h2v2h-2zm4 0h2v2h-2z',
  full: 'M1 1h6v2H3v4H1zm8 0h6v6h-2V3H9zM1 9h2v4h4v2H1zm12 0h2v6H9v-2h4z',
  exit: 'M5 1h2v6H1V5h4zm4 0h2v4h4v2H9zM1 9h6v6H5v-4H1zm8 0h6v2h-4v4H9z',
  trophy:
    'M3 1h10v1h3v5h-2v2h-3v1H9v2h2v1h2v2H3v-2h2v-1h2v-2H5V9H2V7H0V2h3zm0 3H2v2h1v1h1V5H3zm10 0v1h-1v2h1V6h1V4z',
  book: 'M0 2h6v1h4V2h6v11h-6v1H6v-1H0zm2 2v7h4v1h1V5H6V4zm12 0h-4v1H9v7h1v-1h4z',
  up: 'M7 1h2v2h2v2h2v2h2v2h-5v6H6V9H1V7h2V5h2V3h2z',
}

export function Icon({ name }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16">
      <path fillRule="evenodd" d={icons[name]} />
    </svg>
  )
}
Icon.propTypes = { name: PropTypes.string.isRequired }

export function CoinCount({ coins, saved }) {
  return (
    <span className="coin-count" role="status" aria-label={coins + ' coins'}>
      <Icon name="coin" />
      <span key={coins}>{coins}</span>
      {!saved && <small role="alert">Progress unsaved</small>}
    </span>
  )
}
CoinCount.propTypes = { coins: PropTypes.number.isRequired, saved: PropTypes.bool.isRequired }

export function Tools({ muted, toggle, pause, openSettings, children }) {
  const [full, setFull] = useState(Boolean(document.fullscreenElement))
  useEffect(() => {
    const update = () => setFull(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])
  function fullscreen() {
    const change = full ? document.exitFullscreen() : document.documentElement.requestFullscreen()
    change.catch(() => setFull(Boolean(document.fullscreenElement)))
  }
  return (
    <div className="tools">
      {children}
      {openSettings && (
        <button className="pixel square" onClick={openSettings} aria-label="Settings" title="Settings">
          <Icon name="settings" />
        </button>
      )}
      <button
        className="pixel square"
        onClick={(event) => {
          if (event.detail) event.currentTarget.blur()
          toggle()
        }}
        aria-label={muted ? 'Turn on sound' : 'Mute sound'}
      >
        <Icon name={muted ? 'muted' : 'sound'} />
      </button>
      {pause ? (
        <button className="pixel square" onClick={pause} aria-label="Pause">
          <Icon name="pause" />
        </button>
      ) : (
        document.fullscreenEnabled && (
          <button
            className="pixel square"
            onClick={fullscreen}
            aria-label={full ? 'Exit fullscreen' : 'Fullscreen'}
          >
            <Icon name={full ? 'exit' : 'full'} />
          </button>
        )
      )}
    </div>
  )
}
Tools.propTypes = {
  children: PropTypes.node,
  muted: PropTypes.bool,
  toggle: PropTypes.func,
  pause: PropTypes.func,
  openSettings: PropTypes.func,
}
