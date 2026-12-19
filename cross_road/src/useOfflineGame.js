import { useEffect, useState } from 'react'

const workerPath = '/sw.js'
const gameCaches = async () => (await caches.keys()).filter((name) => name.startsWith('slime-on-road-'))

// Count only this game's cached files, including older builds and partial copies.
export async function offlineFileSize() {
  let bytes = 0
  for (const name of await gameCaches()) {
    const cache = await caches.open(name)
    const responses = await cache.matchAll()
    const sizes = await Promise.all(responses.map(async (response) => {
      const length = response.headers.get('Content-Length')
      if (length && !response.headers.has('Content-Encoding')) return Number(length)
      return (await response.blob()).size
    }))
    bytes += sizes.reduce((sum, size) => sum + size, 0)
  }
  if (bytes < 1e6) return Math.ceil(bytes / 1000) + ' KB'
  return Math.round(bytes / 1e6) + ' MB'
}

async function gameRegistration() {
  const registration = await navigator.serviceWorker.getRegistration('/')
  if (!registration) return
  const worker = registration.active || registration.waiting || registration.installing
  if (!worker || new URL(worker.scriptURL).pathname !== workerPath) {
    throw new Error('Another service worker owns this scope')
  }
  return registration
}

function waitForActivation(worker) {
  return new Promise((resolve, reject) => {
    function check() {
      if (worker.state === 'activated' || worker.state === 'redundant') {
        worker.removeEventListener('statechange', check)
        if (worker.state === 'activated') resolve()
        else reject(new Error('Offline installation failed'))
      }
    }
    worker.addEventListener('statechange', check)
    check()
  })
}

async function installOfflineGame() {
  const registration = await navigator.serviceWorker.register(workerPath)
  const worker = registration.active || registration.waiting || registration.installing
  await waitForActivation(worker)
  // An unregistered worker can still control this tab after its cache was deleted.
  const { port1, port2 } = new MessageChannel()
  try {
    await new Promise((resolve, reject) => {
      port1.onmessage = ({ data }) => data ? resolve() : reject(new Error('Offline download failed'))
      worker.postMessage('ensure-offline-copy', [port2])
    })
  } finally {
    port1.close()
  }
}

// The installed worker and cache are the preference. Never register on page load.
async function inspectOfflineGame() {
  const registration = await gameRegistration()
  const worker = registration?.active || registration?.waiting || registration?.installing
  if (worker) await waitForActivation(worker)
  const names = await gameCaches()
  if (!worker && !names.length) return 'off'
  if (worker) {
    for (const cacheName of names) {
      if (await caches.match('/index.html', { cacheName })) return 'ready'
    }
  }
  return 'incomplete'
}

async function removeOfflineGame() {
  const registration = await gameRegistration()
  await registration?.unregister()
  for (const name of await gameCaches()) await caches.delete(name)
  if ((await gameRegistration()) || (await gameCaches()).length) {
    throw new Error('Offline data remains')
  }
}

export function useOfflineGame() {
  const [status, setStatus] = useState(import.meta.env.PROD ? 'checking' : 'development')
  const [progress, setProgress] = useState(null)

  useEffect(() => {
    if (!import.meta.env.PROD) return
    // Refresh after another game tab changes the installed copy.
    function refresh() {
      if (document.hidden) return
      setStatus((current) => (current === 'saving' || current === 'removing' ? current : 'checking'))
    }
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [])

  useEffect(() => {
    if (status !== 'checking') return
    let active = true
    inspectOfflineGame().then(
      (result) => active && setStatus(result),
      () => active && setStatus('unavailable'),
    )
    return () => {
      active = false
    }
  }, [status])

  async function change(enable) {
    if (enable) {
      function receive(event) {
        if (event.data?.type !== 'offline-progress' || !event.source?.scriptURL) return
        if (new URL(event.source.scriptURL).pathname === workerPath) setProgress(event.data.progress)
      }
      setProgress({ loaded: 0, total: 0, loadedBytes: 0, totalBytes: 0 })
      setStatus('saving')
      navigator.serviceWorker.addEventListener('message', receive)
      try {
        await installOfflineGame()
        setStatus('ready')
        return
      } catch {
        // Remove any partial download before offering a retry.
      } finally {
        navigator.serviceWorker.removeEventListener('message', receive)
        setProgress(null)
      }
    }
    setStatus('removing')
    try {
      await removeOfflineGame()
      setStatus(enable ? 'failed' : 'removed')
    } catch {
      setStatus('removeFailed')
    }
  }

  return { status, change, progress }
}
