import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useOutlet } from 'react-router-dom'
import Scene from '../Scene'
import { createAmbience } from '../ambience'
import { gainFor, parseVolumes } from '../volumes'
import { parsePreferences } from '../preferences'
import { createFramePacer } from '../frameTiming'
import { useOfflineGame } from '../useOfflineGame'
import { parseProgress, purchase, statsFor } from '../upgrades'
import { buySkin, equipSkin } from '../skins'
import { claimReward, findReward } from '../redeem'
import RedeemCode from './RedeemCode'
import AliceLobby from './AliceLobby'
import SkinShop from './SkinShop'
import Upgrades from './Upgrades'
import Settings from './Settings'
import LoadingScreen from './LoadingScreen'
import { logo } from '../art/sprites'
import { CoinCount, Icon, Tools } from './Controls'
import './Homepage.css'

const offlineMessages = {
  ready: 'Ready offline',
  saving: 'Saving for offline play…',
  removing: 'Deleting offline files…',
  removeFailed: 'Offline files remain',
  incomplete: 'Offline copy incomplete',
  failed: 'Offline download failed',
}

function read(key) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, String(value))
    return true
  } catch {
    return false
  }
}

const progressKey = 'slime.progress'
const recordKeys = { classic: 'slime.best', unlimited: 'slime.bestRows' }
function readProgress() {
  return parseProgress(read(progressKey), read('slime.coins'))
}

function useProgress() {
  const [progress, setProgress] = useState(readProgress)
  const [coinsSaved, setCoinsSaved] = useState(true)
  const pending = useRef(0)
  const refresh = useCallback(() => {
    const latest = readProgress()
    setProgress({ ...latest, coins: latest.coins + pending.current })
  }, [])
  useEffect(() => {
    function sync(event) {
      if (event.key === progressKey || event.key === null) refresh()
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [refresh])

  const collectCoin = useCallback(() => {
    const latest = readProgress()
    pending.current++
    latest.coins += pending.current
    if (save(progressKey, JSON.stringify(latest))) pending.current = 0
    setCoinsSaved(!pending.current)
    setProgress(latest)
  }, [])

  function persist(next) {
    if (!save(progressKey, JSON.stringify(next))) return false
    pending.current = 0
    setCoinsSaved(true)
    setProgress(next)
    return true
  }

  async function redeem(code) {
    if (!globalThis.crypto?.subtle) return { error: 'Open the game over HTTPS or localhost to redeem codes.' }
    const id = await findReward(code)
    // Read after hashing so a pending claim never overwrites a more recent balance.
    function claim() {
      const latest = readProgress()
      latest.coins += pending.current
      const { next, error, message } = claimReward(latest, id)
      if (error) return { error }
      if (!persist(next)) return { error: 'Could not save. Enable browser storage and try again.' }
      return { message }
    }
    return navigator.locks ? navigator.locks.request('slime.redeem', claim) : claim()
  }

  function changeProgress(action, type) {
    const latest = readProgress()
    latest.coins += pending.current
    if (action === purchase && latest.levels[type] !== progress.levels[type]) {
      refresh()
      return 'Level changed. Check the new price.'
    }
    const next = action(latest, type)
    if (!next) {
      refresh()
      return action === purchase ? 'Upgrade unavailable.' : 'Skin unavailable. Check your balance and collection.'
    }
    return persist(next) ? null : 'Save failed. No coins spent.'
  }
  return {
    ...progress, coinsSaved, collectCoin, redeem,
    buy: (type) => changeProgress(purchase, type),
    unlock: (id) => changeProgress(buySkin, id),
    equip: (id) => changeProgress(equipSkin, id),
  }
}

function TitleArt() {
  const title = useRef(null)
  useLayoutEffect(() => {
    title.current.getContext('2d').drawImage(logo(), 0, 0)
  }, [])
  return (
    <h1 className="logo">
      <canvas ref={title} width="204" height="87" aria-label="Slime on Road" />
    </h1>
  )
}

export default function Homepage() {
  const { coins, levels, coinsSaved, collectCoin, buy, ownedSkins, equippedSkin, unlock, equip, redeem } = useProgress()
  const guide = useOutlet(statsFor(levels))
  const showingGuide = !!guide
  const [playing, setPlaying] = useState(false)
  const [mode, setMode] = useState('classic')
  const modePicker = useRef(null)
  const [options, setOptions] = useState(() => parsePreferences(read('slime.options')))
  const [lastEnvironment, setLastEnvironment] = useState(null)
  const [world, setWorld] = useState(null)
  const [progress, setProgress] = useState({ loaded: 0, total: 0, loadedBytes: 0, totalBytes: 0 })
  const [failed, setFailed] = useState(false)
  const initialOptions = useRef(options)
  const initialSkin = useRef(equippedSkin)
  const canvas = useRef(null)
  const lobbyVoice = useRef(null)
  useEffect(() => {
    const controller = new AbortController()
    let current
    async function load() {
      try {
        const { createWorld } = await import('../world')
        if (controller.signal.aborted) return
        current = await createWorld(canvas.current, controller.signal, setProgress)
        if (!current || controller.signal.aborted) return
        current.setSkin(initialSkin.current)
        current.draw(null, performance.now(), initialOptions.current)
        setWorld(current)
      } catch (error) {
        if (controller.signal.aborted) return
        current?.dispose()
        current = null
        console.error(error)
        setFailed(true)
      }
    }
    load()
    return () => {
      controller.abort()
      current?.dispose()
    }
  }, [])
  useLayoutEffect(() => {
    world?.setSkin(equippedSkin)
  }, [world, equippedSkin])
  useEffect(() => {
    if ((playing && !showingGuide) || !world) return
    let frame
    const menuFrameDue = createFramePacer(30)
    function render(now) {
      if (menuFrameDue(now)) world.draw(null, now, options, lobbyVoice.current?.mouthOpen())
      frame = requestAnimationFrame(render)
    }
    frame = requestAnimationFrame(render)
    return () => cancelAnimationFrame(frame)
  }, [world, playing, showingGuide, options])
  const [best, setBest] = useState(() => ({
    classic: Number(read(recordKeys.classic)) || 0,
    unlimited: Number(read(recordKeys.unlimited)) || 0,
  }))
  const [store, setStore] = useState(null)
  useLayoutEffect(() => {
    if (store === 'modes') modePicker.current.showModal()
  }, [store])
  const [muted, setMuted] = useState(() => read('slime.muted') === '1')
  const [settingsOpen, setSettingsOpen] = useState(null)
  const offline = useOfflineGame()
  const download = useRef(null)
  useLayoutEffect(() => {
    if (offline.status === 'saving') download.current.showModal()
  }, [offline.status])
  const [volumes, setVolumes] = useState(() => parseVolumes(read('slime.volumes')))
  const [saveFailed, setSaveFailed] = useState(false)
  function changeOptions(patch) {
    const next = { ...options, ...patch }
    setOptions(next)
    setSaveFailed(!save('slime.options', JSON.stringify(next)))
  }
  function changeVolumes(next) {
    setVolumes(next)
    setSaveFailed(!save('slime.volumes', JSON.stringify(next)))
  }
  const music = useRef(null)
  const ambience = useRef(null)
  function enableAudio() {
    if (!settingsOpen) music.current.play().catch(() => {})
    try {
      ambience.current ??= createAmbience(gainFor('ambience', volumes.ambience))
    } catch (error) {
      console.warn('Ambient sound unavailable', error)
    }
  }
  useEffect(() => {
    if (!playing) return
    return () => {
      ambience.current?.dispose()
      ambience.current = null
    }
  }, [playing])
  useEffect(() => {
    if (showingGuide) {
      music.current.pause()
      setPlaying(false)
    }
  }, [showingGuide])
  function toggle() {
    setSaveFailed(!save('slime.muted', +!muted))
    setMuted(!muted)
    if (playing && muted) enableAudio()
  }
  function play(selected) {
    if (!world) return
    if (!muted) enableAudio()
    setStore(null)
    setMode(selected)
    setPlaying(true)
  }
  useEffect(() => {
    music.current.volume = gainFor('music', volumes.music)
    ambience.current?.setVolume(gainFor('ambience', volumes.ambience))
  }, [volumes])
  useEffect(() => {
    const audio = music.current
    return () => audio.pause()
  }, [])
  useEffect(() => {
    if (playing || showingGuide || settingsOpen || store) return
    function key(event) {
      if (world && event.code === 'Enter' && event.target === document.body && !event.repeat) {
        event.preventDefault()
        setStore('modes')
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function record(score) {
    if (score <= best[mode]) return
    setBest(current => ({ ...current, [mode]: score }))
    save(recordKeys[mode], score)
  }
  return (
    <main className={showingGuide ? 'game reading' : 'game'}>
      <canvas className="world" ref={canvas} aria-label="Slime on Road 3D" />
      <audio ref={music} src="/slimebgm.mp3" preload="none" muted={muted} loop />
      {store === 'modes' && (
        <dialog
          className="pixel mode-picker"
          ref={modePicker}
          aria-labelledby="mode-title"
          onCancel={() => setStore(null)}
        >
          <h2 id="mode-title">Choose mode</h2>
          <button
            className="pixel primary"
            onClick={() => play('classic')}
            aria-label="Classic"
            aria-describedby="classic-best classic-info"
          >
            <span><Icon name="play" /> Classic</span>
            <span className="mode-best" id="classic-best">
              <Icon name="trophy" /> {best.classic} {best.classic === 1 ? 'round' : 'rounds'}
            </span>
            <small id="classic-info">Cross eight roads per round. Keep your upgrades as traffic gets faster.</small>
          </button>
          <button
            className="pixel unlimited"
            onClick={() => play('unlimited')}
            aria-label="Unlimited Road"
            aria-describedby="unlimited-best unlimited-info"
          >
            <span><Icon name="play" /> Unlimited Road</span>
            <span className="mode-best" id="unlimited-best">
              <Icon name="trophy" /> {best.unlimited} {best.unlimited === 1 ? 'row' : 'rows'}
            </span>
            <small id="unlimited-info">
              Go as far as you can with five hearts and base skills. Traffic runs at 50% of Classic’s top speed.
            </small>
          </button>
          <button className="pixel back" onClick={() => setStore(null)}>Back</button>
        </dialog>
      )}
      {store === 'redeem' && (
        <RedeemCode redeem={redeem} close={() => setStore(null)} />
      )}
      {store === 'upgrades' && (
        <Upgrades levels={levels} coins={coins} buy={buy} close={() => setStore(null)} />
      )}
      {store === 'skins' && (
        <SkinShop
          coins={coins}
          owned={ownedSkins}
          equipped={equippedSkin}
          unlock={unlock}
          equip={equip}
          preview={world.previewSkin}
          effectsVolume={muted ? 0 : gainFor('effects', volumes.effects)}
          close={() => setStore(null)}
        />
      )}
      {settingsOpen && (
        <Settings
          initialSection={settingsOpen}
          offline={offline}
          options={options}
          changeOptions={changeOptions}
          volumes={volumes}
          saveFailed={saveFailed}
          change={changeVolumes}
          muted={muted}
          toggle={toggle}
          close={() => setSettingsOpen(null)}
        />
      )}
      {offline.status === 'saving' && (
        <dialog
          className="offline-download"
          ref={download}
          aria-label="Downloading offline game"
          onKeyDown={(event) => event.stopPropagation()}
        >
          <LoadingScreen {...offline.progress} offline failed={false}>
            <TitleArt />
            <button className="pixel hide-download" onClick={() => download.current.close()}>
              Hide
            </button>
          </LoadingScreen>
        </dialog>
      )}
      {guide ||
        (!world ? (
          <LoadingScreen {...progress} failed={failed}>
            <TitleArt />
            {failed && <Tools muted={muted} toggle={toggle} openSettings={() => setSettingsOpen('Sound')} />}
          </LoadingScreen>
        ) : playing ? (
          <Scene
            world={world}
            mode={mode}
            best={best[mode]}
            equippedSkin={equippedSkin}
            options={options}
            lastEnvironment={lastEnvironment}
            muted={muted}
            toggle={toggle}
            music={music}
            ambience={ambience}
            effectsVolume={gainFor('effects', volumes.effects)}
            openSettings={() => setSettingsOpen('Sound')}
            onRecord={record}
            levels={levels}
            coins={coins}
            coinsSaved={coinsSaved}
            collectCoin={collectCoin}
            quit={(environment) => {
              setLastEnvironment(environment)
              music.current.pause()
              music.current.currentTime = 0
              setPlaying(false)
            }}
          />
        ) : (
          <>
            <TitleArt />
            {equippedSkin === 'exclusive' && !muted && volumes.effects > 0 && !store && !settingsOpen && (
              <AliceLobby volume={gainFor('effects', volumes.effects)} voiceRef={lobbyVoice} />
            )}
            <div className="pixel best">
              <span className="best-score">
                <Icon name="trophy" />
                <span className={mode === 'unlimited' ? 'distance-label' : undefined}>Best</span>
                <b>{best[mode]}{mode === 'unlimited' && (best[mode] === 1 ? ' row' : ' rows')}</b>
              </span>
              <CoinCount coins={coins} saved={coinsSaved} />
            </div>
            <Tools muted={muted} toggle={toggle} openSettings={() => setSettingsOpen('Sound')} />
            <nav className="menu">
              <button className="pixel primary" onClick={() => setStore('modes')} aria-haspopup="dialog">
                <Icon name="play" />
                Play
              </button>
              <div className="menu-links">
                <button className="pixel secondary" onClick={() => setStore('upgrades')}>
                  <Icon name="up" />
                  Upgrades
                </button>
                <button className="pixel secondary shop-link" onClick={() => setStore('skins')}>
                  <Icon name="shop" />
                  Shop
                </button>
                <Link className="pixel secondary" to="/about-game">
                  <Icon name="book" />
                  How to play
                </Link>
              </div>
              <div className="menu-extras">
                <button className="pixel redeem-link" onClick={() => setStore('redeem')}>
                  <Icon name="gift" />
                  Redeem code
                </button>
                {import.meta.env.PROD && (
                  <button className="offline-status" onClick={() => setSettingsOpen('Offline')}>
                    {offlineMessages[offline.status] || 'Offline settings'}
                  </button>
                )}
              </div>
            </nav>
          </>
        ))}
    </main>
  )
}
