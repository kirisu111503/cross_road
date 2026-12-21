import { parseProgress } from './upgrades.js'

const encoder = new TextEncoder()

// The revision binds both copies to the same purchase, including across tabs.
function parameters(iv, revision) {
  return { name: 'AES-GCM', iv, additionalData: encoder.encode('slime.progress.v1:' + revision) }
}

export async function sealProgress(progress, key, revision) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = encoder.encode(JSON.stringify(progress))
  const ciphertext = await crypto.subtle.encrypt(parameters(iv, revision), key, data)
  return { iv, ciphertext }
}

export async function verifyProgress({ key, revision }, primary, backup) {
  for (const copy of [primary, backup]) {
    if (!copy) continue
    try {
      const bytes = await crypto.subtle.decrypt(parameters(copy.iv, revision), key, copy.ciphertext)
      return parseProgress(new TextDecoder().decode(bytes))
    } catch {
      // Never parse a rejected copy or import an unsigned save as recovery.
    }
  }
  throw new Error('Could not verify progress')
}
