import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { release } from 'node:os'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { startupFiles } from './src/gameAssets.js'

// WSL's Windows mounts can miss file events from Windows editors.
const mountedDrive = /microsoft/i.test(release()) && /^\/mnt\/[a-z]\//i.test(import.meta.dirname)

// Include both Vite's hashed chunks and the public models and audio loaded at runtime.
function offlineGame() {
  return {
    name: 'offline-game',
    apply: 'build',
    writeBundle({ dir }) {
      const worker = readFileSync(new URL('./src/offline-worker.js', import.meta.url), 'utf8')
      const files = readdirSync(dir, { recursive: true })
        .filter((file) => /\.(html|css|js|woff2?|glb|png|jpg|ico|mp3|ogg)$/.test(file) && file !== 'sw.js')
        .map((file) => '/' + file.replaceAll('\\', '/'))
        .sort()
      // Show the size before a player downloads anything for offline use.
      const bytes = files.reduce((sum, file) => sum + statSync(join(dir, file)).size, 0)
      const index = join(dir, 'index.html')
      const size = `<meta name="offline-mb" content="${Math.ceil(bytes / 1e6)}">`
      writeFileSync(index, readFileSync(index, 'utf8').replace('</head>', size + '\n  </head>'))
      const hash = createHash('sha256').update(worker)
      // Include the final HTML, with its injected storage estimate, in the progress total.
      let totalBytes = 0
      for (const file of files) {
        const content = readFileSync(join(dir, file))
        totalBytes += content.length
        hash.update(file).update(content)
      }
      const build = { files, totalBytes, version: hash.digest('hex').slice(0, 16) }
      writeFileSync(join(dir, 'sw.js'), `self.build = ${JSON.stringify(build)};\n${worker}`)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  define: {
    // Known up front, even for compressed, chunked or offline responses.
    'import.meta.env.STARTUP_ASSET_SIZES': JSON.stringify(
      startupFiles.map((file) => statSync(join(import.meta.dirname, 'public', file)).size),
    ),
  },
  plugins: [react(), offlineGame()],
  server: mountedDrive ? { watch: { usePolling: true, interval: 350 } } : {},
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Cache the engine separately from the game and the model loaders.
          if (id.endsWith('/three/build/three.core.js')) return 'three-core'
          if (id.endsWith('/three/build/three.module.js')) return 'three-renderer'
        },
      },
    },
  },
})
