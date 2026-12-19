import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useOutlet } from 'react-router-dom'
import Scene from '../Scene'
import { createAmbience } from '../ambience'
import { gainFor, parseVolumes } from '../volumes'
import { parsePreferences } from '../preferences'
import { createFramePacer } from '../frameTiming'
import { useOfflineGame } from '../useOfflineGame'
import Settings from './Settings'
import LoadingScreen from './LoadingScreen'
import { logo } from '../art/sprites'
import { Icon, Tools } from './Controls'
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
  const guide = useOutlet()
  const showingGuide = !!guide
  const [playing, setPlaying] = useState(false)
  const [options, setOptions] = useState(() => parsePreferences(read('slime.options')))
  const [lastEnvironment, setLastEnvironment] = useState(null)
  const [world, setWorld] = useState(null)
  const [progress, setProgress] = useState({ loaded: 0, total: 0, loadedBytes: 0, totalBytes: 0 })
  const [failed, setFailed] = useState(false)
  const initialOptions = useRef(options)
  const canvas = useRef(null)
  useEffect(() => {
    const controller = new AbortController()
    let current
    async function load() {
      try {
        const { createWorld } = await import('../world')
        if (controller.signal.aborted) return
        current = await createWorld(canvas.current, controller.signal, setProgress)
        if (!current || controller.signal.aborted) return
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
  useEffect(() => {
    if ((playing && !showingGuide) || !world) return
    let frame
    const menuFrameDue = createFramePacer(30)
    function render(now) {
      if (menuFrameDue(now)) world.draw(null, now, options)
      frame = requestAnimationFrame(render)
    }
    frame = requestAnimationFrame(render)
    return () => cancelAnimationFrame(frame)
  }, [world, playing, showingGuide, options])
  const [best, setBest] = useState(() => Number(read('slime.best')) || 0)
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
  function play() {
    if (!world) return
    if (!muted) enableAudio()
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
    if (playing || showingGuide || settingsOpen) return
    function key(event) {
      if (event.code === 'Enter' && event.target === document.body && !event.repeat) play()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function record(score) {
    if (score <= best) return
    setBest(score)
    save('slime.best', score)
  }
  return (
    <main className={showingGuide ? 'game reading' : 'game'}>
      <canvas className="world" ref={canvas} aria-label="Slime on Road 3D" />
      <audio ref={music} src="/slimebgm.mp3" preload="none" muted={muted} loop />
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
            options={options}
            lastEnvironment={lastEnvironment}
            muted={muted}
            toggle={toggle}
            music={music}
            ambience={ambience}
            effectsVolume={gainFor('effects', volumes.effects)}
            openSettings={() => setSettingsOpen('Sound')}
            onRecord={record}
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
            <div className="pixel best">
              <Icon name="trophy" /> BEST <b>{best}</b>
            </div>
            <Tools muted={muted} toggle={toggle} openSettings={() => setSettingsOpen('Sound')} />
            <nav className="menu">
              <button className="pixel primary" onClick={play}>
                <Icon name="play" />
                Play
              </button>
              <Link className="pixel secondary" to="/about-game">
                <Icon name="book" />
                How to play
              </Link>
              {import.meta.env.PROD && (
                <button className="offline-status" onClick={() => setSettingsOpen('Offline')}>
                  {offlineMessages[offline.status] || 'Offline settings'}
                </button>
              )}
            </nav>
          </>
        ))}
    </main>
  )
}
