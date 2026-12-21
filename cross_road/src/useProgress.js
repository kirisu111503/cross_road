import { useCallback, useEffect, useRef, useState } from 'react'
import { parseProgress, purchase } from './upgrades.js'
import { buySkin, equipSkin } from './skins.js'
import { claimReward, findReward } from './redeem.js'
import { sealProgress, verifyProgress } from './progressSave.js'

let connection
function database() {
  if (connection) return Promise.resolve(connection)
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('slime-progress', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('saves')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      connection = db
      db.onversionchange = db.onclose = () => {
        db.close()
        connection = null
      }
      resolve(db)
    }
  })
}

function snapshot(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('saves')
    const store = tx.objectStore('saves')
    const meta = store.get('meta')
    const primary = store.get('progress')
    const backup = store.get('backup')
    tx.onabort = () => reject(tx.error)
    tx.oncomplete = () => resolve({ meta: meta.result, primary: primary.result, backup: backup.result })
  })
}

// Web Crypto runs outside the transaction. Compare revisions inside the write
// transaction so two tabs cannot both spend the same balance or claim a code.
function commit(db, revision, key, sealed) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('saves', 'readwrite')
    const store = tx.objectStore('saves')
    const current = store.get('meta')
    let written = false
    current.onsuccess = () => {
      if ((current.result?.revision ?? 0) !== revision) return
      store.put({ revision: revision + 1, key }, 'meta')
      store.put(sealed, 'progress')
      store.put(sealed, 'backup')
      written = true
    }
    tx.onabort = () => reject(tx.error)
    tx.oncomplete = () => resolve(written)
  })
}

async function transact(change, earned) {
  if (!globalThis.crypto?.subtle) throw new Error('Secure storage unavailable')
  const db = await database()
  let migrating = false
  for (;;) {
    const { meta, primary, backup } = await snapshot(db)
    if (meta === undefined) {
      if (primary !== undefined || backup !== undefined) throw new Error('Missing save key')
      // Deleting just the database must not re-enable imports from localStorage.
      if (localStorage.getItem('slime.progressMigrated')) throw new Error('Missing protected save')
      const legacy = parseProgress(localStorage.getItem('slime.progress'), localStorage.getItem('slime.coins'))
      const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
      migrating = await commit(db, 0, key, await sealProgress(legacy, key, 1))
      continue
    }

    if (!Number.isSafeInteger(meta.revision) || meta.revision < 1) throw new Error('Invalid save revision')
    const progress = await verifyProgress(meta, primary, backup)
    if (migrating) {
      // Verify the stored key and data before retiring the original save.
      localStorage.removeItem('slime.progress')
      localStorage.removeItem('slime.coins')
      localStorage.setItem('slime.progressMigrated', '1')
      migrating = false
    }
    if (!Number.isSafeInteger(progress.coins + earned)) throw new Error('Balance overflow')
    progress.coins += earned
    const result = change?.(progress) ?? {}
    const next = result.next ?? progress
    const write = !!result.next || earned > 0
    if (write) {
      const sealed = await sealProgress(next, meta.key, meta.revision + 1)
      if (!await commit(db, meta.revision, meta.key, sealed)) continue
    }
    return { progress: next, write, result }
  }
}

export function useProgress() {
  const [progress, setProgress] = useState(() => parseProgress(null))
  const [ready, setReady] = useState(false)
  const [coinsSaved, setCoinsSaved] = useState(true)
  const pending = useRef(0)
  const queue = useRef(Promise.resolve())
  const channel = useRef(null)

  const run = useCallback((change, earned = 0) => {
    queue.current = queue.current.then(async () => {
      pending.current += earned
      try {
        const { progress, write, result } = await transact(change, pending.current)
        pending.current = 0
        setProgress(progress)
        setCoinsSaved(true)
        if (write) channel.current?.postMessage('refresh')
        return result
      } catch {
        // Keep the last verified balance, including this tab's unsaved pickups.
        if (earned) setProgress(last => ({ ...last, coins: last.coins + earned }))
        setCoinsSaved(false)
        return { error: 'Could not verify or save progress. No coins spent.' }
      } finally {
        setReady(true)
      }
    })
    return queue.current
  }, [])

  useEffect(() => {
    const refresh = () => run()
    if (globalThis.BroadcastChannel) {
      channel.current = new BroadcastChannel('slime-progress')
      channel.current.onmessage = refresh
    }
    window.addEventListener('focus', refresh)
    refresh()
    return () => {
      window.removeEventListener('focus', refresh)
      channel.current?.close()
      channel.current = null
    }
  }, [run])

  const collectCoin = useCallback(() => run(null, 1), [run])

  async function redeem(code) {
    if (!globalThis.crypto?.subtle) return { error: 'Open the game over HTTPS or localhost to redeem codes.' }
    const id = await findReward(code)
    return run(latest => claimReward(latest, id))
  }

  async function changeProgress(action, type) {
    const result = await run(latest => {
      if (action === purchase && latest.levels[type] !== progress.levels[type]) {
        return { error: 'Level changed. Check the new price.' }
      }
      const next = action(latest, type)
      if (next) return { next }
      return { error: action === purchase ? 'Upgrade unavailable.' : 'Skin unavailable. Check your balance and collection.' }
    })
    return result.error
  }

  return {
    ...progress, ready, coinsSaved, collectCoin, redeem,
    buy: type => changeProgress(purchase, type),
    unlock: id => changeProgress(buySkin, id),
    equip: id => changeProgress(equipSkin, id),
  }
}
