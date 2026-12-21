import { useEffect, useRef, useState } from 'react'
import PropTypes from 'prop-types'
import { createAmbience } from '../ambience'
import { defaults, gainFor } from '../volumes'
import { defaultGraphics, fpsLimits, presets } from '../preferences'
import { offlineFileSize } from '../useOfflineGame'
import { Icon } from './Controls'
import TouchControls from './TouchControls'
import { defaultTouch } from '../touchLayout'
import './Settings.css'

const channels = {
  music: 'Background music',
  ambience: 'Ambient sounds',
  effects: 'Sound effects',
}

// Preview separately so adjusting the mix never advances the paused soundtrack.
function preview(channel, volume, ended, weatherEnabled) {
  if (channel === 'ambience') {
    const sample = createAmbience(volume)
    if (!sample) return null
    const game = { environment: 'Forest', weather: { time: 20, from: 'clear', to: 'rain', elapsed: 2 } }
    sample.play(game.environment)
    sample.update(game, weatherEnabled)
    const timer = setInterval(() => {
      game.weather.time += 0.1
      sample.update(game, weatherEnabled)
    }, 100)
    return {
      setVolume: sample.setVolume,
      dispose() {
        clearInterval(timer)
        sample.dispose()
      },
    }
  }
  const audio = new Audio(channel === 'music' ? '/slimebgm.mp3' : '/splat.mp3')
  audio.volume = volume
  audio.onended = ended
  audio.play().catch(() => {
    if (audio.onended) ended()
  })
  return {
    setVolume(value) {
      audio.volume = value
    },
    dispose() {
      audio.onended = null
      audio.pause()
    },
  }
}

const descriptions = {
  Low: 'Lower resolution and less distant detail for slower devices.',
  Medium: 'Balanced resolution, traffic distance and rain detail.',
  High: 'Sharpest picture, longest view and full rain detail.',
}

function switchButton(label, icon, enabled, onClick) {
  return (
    <button className="setting-switch" aria-label={label} aria-pressed={enabled} onClick={onClick}>
      <Icon name={icon} /> {label} <span>{enabled ? 'On' : 'Off'}</span>
    </button>
  )
}

const offlineMessages = {
  checking: 'Checking this browser…',
  saving: 'Saving game files. Keep this tab open.',
  ready: 'Ready offline',
  removing: 'Deleting offline files…',
  removed: 'Offline files deleted.',
  incomplete: 'Incomplete download. Delete the files before trying again.',
  failed: 'Download failed. Check your connection and free space, then try again.',
  removeFailed: 'Could not remove all offline data. Try deleting it again.',
  development: 'Offline play is available in the production build. Use npm run build and npm run preview.',
  unavailable: 'Offline storage is unavailable. Use HTTPS or localhost and allow site storage.',
}

function OfflinePanel({ offline }) {
  const { status, change } = offline
  const confirmation = useRef(null)
  const [space, setSpace] = useState(null)
  const size = document.querySelector('meta[name="offline-mb"]')?.content
  const enabled = status === 'ready'
  const cleanup = status === 'removeFailed' || status === 'incomplete'
  const busy = ['checking', 'saving', 'removing', 'unavailable', 'development'].includes(status)

  const installing = !enabled && !cleanup
  const action = cleanup ? 'Delete' : installing ? 'Turn on' : 'Turn off'

  // A change in another tab must never swap the action in an open confirmation.
  useEffect(() => {
    confirmation.current.close()
  }, [status])

  async function confirmChange() {
    confirmation.current.showModal()
    if (installing) return
    setSpace(null)
    try {
      setSpace(await offlineFileSize())
    } catch {
      setSpace(enabled && size ? size + ' MB' : 'unknown')
    }
  }

  return (
    <div className="offline-panel">
      <h3>Offline play</h3>
      <p>
        Save a copy of the game{size && ` (about ${size} MB)`} in this browser to play without internet.
      </p>
      <p>
        Turning it off deletes all offline game files. You’ll need internet to reopen the game.
        Your coins, upgrades, skins, best score and settings stay saved.
      </p>
      {cleanup ? (
        <button className="pixel" onClick={confirmChange}>Delete offline files</button>
      ) : (
        <button
          className="setting-switch"
          aria-label="Offline mode"
          aria-pressed={enabled}
          disabled={busy}
          onClick={confirmChange}
        >
          <Icon name="download" /> Offline mode <span>{busy ? '…' : enabled ? 'On' : 'Off'}</span>
        </button>
      )}
      <p role="status">{offlineMessages[status] || 'Off. No offline copy saved.'}</p>
      <dialog
        ref={confirmation}
        className="pixel offline-confirm"
        aria-labelledby="offline-confirm-title"
        aria-describedby="offline-confirm-space offline-confirm-details"
        onCancel={(event) => event.stopPropagation()}
      >
        <h3 id="offline-confirm-title">{cleanup ? 'Delete offline files?' : `${action} offline mode?`}</h3>
        {installing ? (
          <>
            <p id="offline-confirm-space">
              {size
                ? <>Saving the game in this browser will use about <strong>{size} MB</strong>.</>
                : 'The download size is unavailable.'}
            </p>
            <p id="offline-confirm-details">
              Stay online until you see “Ready offline”. You can turn offline mode off later to free this space.
            </p>
          </>
        ) : (
          <>
            <p id="offline-confirm-space" aria-live="polite">
              {!space ? 'Checking file size…' : space === 'unknown'
                ? 'The browser could not estimate how much space will be freed.'
                : <>Deleting the offline files will free about <strong>{space}</strong>.</>}
            </p>
            <p id="offline-confirm-details">
              You’ll need internet to play again after closing the game. Your coins, upgrades, skins, best score and settings will stay saved.
            </p>
          </>
        )}
        <div className="offline-confirm-actions">
          <button className="pixel" onClick={() => confirmation.current.close()}>Cancel</button>
          <button
            className="pixel primary"
            disabled={busy || (!installing && !space)}
            onClick={() => {
              confirmation.current.close()
              change(installing)
            }}
          >
            {action}
          </button>
        </div>
      </dialog>
    </div>
  )
}
OfflinePanel.propTypes = { offline: PropTypes.object.isRequired }

export default function Settings({
  initialSection,
  offline,
  volumes,
  change,
  muted,
  toggle,
  close,
  saveFailed,
  options,
  changeOptions,
}) {
  const dialog = useRef(null)
  const sample = useRef(null)
  const [active, setActive] = useState(null)
  const [section, setSection] = useState(initialSection)
  const [editing, setEditing] = useState(false)
  const graphics = section === 'Graphics'
  const controls = section === 'Controls'
  const joystick = options.touch.style !== 'arrows'
  const floating = options.touch.style === 'floating'

  useEffect(() => {
    const panel = dialog.current
    panel.showModal()
    return () => {
      sample.current?.dispose()
      panel.close()
    }
  }, [])

  function stop() {
    sample.current?.dispose()
    sample.current = null
    setActive(null)
  }
  function listen(channel) {
    stop()
    if (active === channel) return
    const sound = preview(channel, gainFor(channel, volumes[channel]), stop, options.weather)
    if (!sound) return
    const timeout = setTimeout(stop, 5000)
    sample.current = {
      setVolume: sound.setVolume,
      dispose() {
        clearTimeout(timeout)
        sound.dispose()
      },
    }
    setActive(channel)
  }
  function adjust(next) {
    if (active) sample.current.setVolume(gainFor(active, next[active]))
    change(next)
  }

  return (
    <dialog
      className={editing ? 'layout-editor' : 'settings pixel'}
      ref={dialog}
      aria-labelledby="settings-title"
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault()
        if (editing) setEditing(false)
        else close()
      }}
    >
      {editing ? (
        <TouchControls
          touch={options.touch}
          cancel={() => setEditing(false)}
          save={touch => {
            changeOptions({ touch })
            setEditing(false)
          }}
        />
      ) : (
        <>
          <h2 id="settings-title">
            <Icon name="settings" />
            Settings
          </h2>
          <div className="settings-sections" role="group" aria-label="Settings category">
            {Object.entries({ Sound: 'sound', Graphics: 'display', Controls: 'gamepad', Offline: 'download' }).map(([name, icon]) => (
              <button
                key={name}
                className="pixel"
                aria-pressed={section === name}
                onClick={() => {
                  stop()
                  setSection(name)
                }}
              >
                <Icon name={icon} />
                {name}
              </button>
            ))}
          </div>
          {section === 'Offline' ? (
            <OfflinePanel offline={offline} />
          ) : controls ? (
            <div className="graphics-panel touch-panel">
              <h3>Mobile controls</h3>
              <div className="quality-options" role="group" aria-label="Movement style">
                {['arrows', 'joystick'].map(style => (
                  <button
                    key={style}
                    className="pixel"
                    aria-pressed={style === 'joystick' ? joystick : !joystick}
                    onClick={() => {
                      if (style === 'joystick' && joystick) return
                      changeOptions({ touch: { ...options.touch, style } })
                    }}
                  >
                    {style === 'arrows' ? 'Arrows' : 'Joystick'}
                  </button>
                ))}
              </div>
              {joystick && (
                <div className="quality-options" role="group" aria-label="Joystick position">
                  <button className="pixel" aria-pressed={!floating}
                    onClick={() => changeOptions({ touch: { ...options.touch, style: 'joystick' } })}>
                    Fixed
                  </button>
                  <button className="pixel" aria-pressed={floating}
                    onClick={() => changeOptions({ touch: { ...options.touch, style: 'floating' } })}>
                    Floating
                  </button>
                </div>
              )}
              <p>{!joystick ? 'Hold two arrows to move diagonally.'
                : floating ? 'Touch anywhere on the road to place the joystick. Drag to steer, lift to hide. Drag a second finger to look around.'
                : 'The joystick stays in its saved position. Push farther to move faster.'}</p>
              <button className="pixel" onClick={() => setEditing(true)}><Icon name="gamepad" /> Edit layout</button>
              <p>Tap a control to adjust its size and opacity. {floating ? 'Drag Jump and Dash to move them.' : 'Drag to move it.'} Portrait and landscape save separately.</p>
            </div>
          ) : graphics ? (
            <div className="graphics-panel">
              <h3>Graphics quality</h3>
              <div role="group" aria-label="Graphics quality" className="quality-options">
                {Object.keys(presets).map((quality) => (
                  <button
                    key={quality}
                    className="pixel"
                    aria-pressed={quality === options.quality}
                    onClick={() => changeOptions({ quality })}
                  >
                    {quality}
                  </button>
                ))}
              </div>
              <p>{descriptions[options.quality]}</p>
              <h3>FPS limit</h3>
              <div role="group" aria-label="FPS limit" className="quality-options fps-options">
                {fpsLimits.map((limit) => (
                  <button
                    key={limit}
                    className="pixel"
                    aria-pressed={limit === options.fpsLimit}
                    onClick={() => changeOptions({ fpsLimit: limit })}
                  >
                    {limit || 'Unlimited'}
                  </button>
                ))}
              </div>
              {switchButton('FPS counter', 'fps', options.showFps, () =>
                changeOptions({ showFps: !options.showFps }),
              )}
              {switchButton('Shadows', 'shadow', options.shadows, () =>
                changeOptions({ shadows: !options.shadows }),
              )}
              {switchButton('Weather effects', 'rain', options.weather, () =>
                changeOptions({ weather: !options.weather }),
              )}
              <p>Controls rain, snow, fog and rain sounds. Day and night keep cycling.</p>
            </div>
          ) : (
            <div className="sound-panel">
              {switchButton('Mute all', muted ? 'muted' : 'sound', muted, () => {
                stop()
                toggle()
              })}
              {Object.entries(channels).map(([channel, label]) => (
                <div className="channel" key={channel}>
                  <label htmlFor={channel}>{label}</label>
                  <span>{volumes[channel]}%</span>
                  <button
                    className="pixel listen"
                    aria-label={(active === channel ? 'Stop ' : 'Preview ') + label.toLowerCase()}
                    disabled={muted}
                    onClick={() => listen(channel)}
                  >
                    <Icon name={active === channel ? 'stop' : 'play'} />
                  </button>
                  <input
                    className="pixel-slider"
                    type="range"
                    id={channel}
                    min="0"
                    max="100"
                    value={volumes[channel]}
                    aria-valuetext={volumes[channel] + '%'}
                    style={{ '--level': volumes[channel] + '%' }}
                    onChange={(event) => adjust({ ...volumes, [channel]: event.target.valueAsNumber })}
                  />
                </div>
              ))}
              {switchButton('Winner sounds', 'trophy', options.winnerSounds, () =>
                changeOptions({ winnerSounds: !options.winnerSounds }),
              )}
            </div>
          )}
          {saveFailed && <p role="status">Browser storage unavailable. Changes last until you reload.</p>}
          <div className="settings-buttons">
            {section !== 'Offline' && (
              <button
                className="pixel"
                onClick={() => {
                  if (controls) changeOptions({ touch: defaultTouch })
                  else if (graphics) changeOptions(defaultGraphics)
                  else adjust(defaults)
                }}
              >
                {controls ? 'Reset controls' : graphics ? 'Reset graphics' : 'Reset levels'}
              </button>
            )}
            <button className="pixel primary" onClick={close}>
              Done
            </button>
          </div>
        </>
      )}
    </dialog>
  )
}
Settings.propTypes = {
  initialSection: PropTypes.string.isRequired,
  offline: PropTypes.object.isRequired,
  options: PropTypes.object.isRequired,
  changeOptions: PropTypes.func.isRequired,
  volumes: PropTypes.object.isRequired,
  saveFailed: PropTypes.bool.isRequired,
  change: PropTypes.func.isRequired,
  muted: PropTypes.bool.isRequired,
  toggle: PropTypes.func.isRequired,
  close: PropTypes.func.isRequired,
}
