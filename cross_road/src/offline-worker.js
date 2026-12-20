const prefix = 'slime-on-road-'
const cacheName = prefix + self.build.version
// Match the browser's encoded request paths, including spaces in voice filenames.
const files = new Set(self.build.files.map(path => new URL(path, self.location.origin).pathname))

async function downloadGame() {
  // The tab that requested installation isn't controlled by this worker yet.
  const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const controller = new AbortController()
  const cache = await caches.open(cacheName)
  const progress = { loaded: 0, total: files.size, loadedBytes: 0, totalBytes: self.build.totalBytes }

  function report() {
    for (const tab of tabs) tab.postMessage({ type: 'offline-progress', progress })
  }
  async function save(path) {
    const response = await fetch(path, { cache: 'no-store', signal: controller.signal })
    if (!response.ok || !response.body) throw new Error('Could not download ' + path)
    // Count the same response that goes into storage, including chunked audio.
    const reader = response.clone().body.getReader()
    async function measure() {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) return
        progress.loadedBytes += value.byteLength
        report()
      }
    }
    await Promise.all([cache.put(path, response), measure()])
    progress.loaded++
    report()
  }

  report()
  try {
    // The start page doubles as the completion marker used by the settings panel.
    await Promise.all(self.build.files.filter((path) => path !== '/index.html').map(save))
    await save('/index.html')
  } catch (error) {
    controller.abort()
    await caches.delete(cacheName)
    throw error
  }
}

self.addEventListener('install', (event) => {
  // Install only complete builds. A failed update leaves the previous game playable.
  event.waitUntil(downloadGame())
})

// Re-registering in an open tab can reuse the worker without another install event.
self.addEventListener('message', (event) => {
  if (event.data !== 'ensure-offline-copy' || !event.ports[0]) return
  event.waitUntil(
    (async () => {
      try {
        if (!(await caches.match('/index.html', { cacheName }))) await downloadGame()
        event.ports[0].postMessage(true)
      } catch {
        event.ports[0].postMessage(false)
      }
    })(),
  )
})

self.addEventListener('activate', (event) => {
  // Let existing tabs finish their games before replacing their assets.
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name)
      }
      await self.clients.claim()
    })(),
  )
})

// Audio elements request byte ranges when starting or seeking in a track.
async function audioRange(response, range) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range)
  if (!match || (!match[1] && !match[2])) return response
  const data = await response.blob()
  const start = match[1] ? Number(match[1]) : Math.max(0, data.size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(Number(match[2]), data.size - 1) : data.size - 1
  if (start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + data.size } })
  }
  return new Response(data.slice(start, end + 1, data.type), {
    status: 206,
    headers: {
      'Accept-Ranges': 'bytes',
      'Content-Length': String(end - start + 1),
      'Content-Range': `bytes ${start}-${end}/${data.size}`,
    },
  })
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  const route = ['/', '/about-game', '/about-game/'].includes(url.pathname)
  const path = route && request.mode === 'navigate' ? '/index.html' : url.pathname
  if (!files.has(path)) return
  event.respondWith(
    caches.match(path, { cacheName }).then((response) => {
      if (!response) return fetch(request)
      const range = request.headers.get('Range')
      return range && /\.(mp3|ogg)$/.test(path) ? audioRange(response, range) : response
    }),
  )
})
