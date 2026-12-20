import { maxLevel, upgradeNames } from './upgrades.js'
import { skins } from './skins.js'

// Only the stable numeric IDs go into the save. Never reuse an ID for a new offer.
const rewards = [
  { id: 1, hash: 'f168c8ee09f8000f4d7026efd9e707a783caa7359f308738d30ac2958eb697d9', coins: 50 },
  { id: 2, hash: '4bf96a7f2d18dfdaffa746861c8d28378079ab893291c871af65fe9f87a78dc6', skin: 'exclusive' },
  { id: 3, hash: 'c7ec8ed752ac63680a840abb8678330429d218e67774dada8f73d2573b481a64', coins: 9999 },
  { id: 4, hash: 'c65d6acace0689101adf01a390899924c5bd77d2f8544271a2eea65f2903a32a', coins: 111503 },
  { id: 5, hash: 'c9847956538eb855ca539b014f95a5fc86490613acb3b62f97ec21832d6166c8', maxUpgrades: true },
]

export async function findReward(code) {
  const normalized = code.trim().replace(/\s+/g, ' ').toLowerCase()
  if (!normalized) return null
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(normalized), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2',
    hash: 'SHA-256',
    salt: encoder.encode('1f3a276ea2f3def6d8f6114229a0e97a'),
    iterations: 600000,
  }, key, 256)
  const hash = Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, '0')).join('')
  return rewards.find(reward => reward.hash === hash)?.id ?? null
}

export function claimReward(progress, id) {
  const reward = rewards.find(entry => entry.id === id)
  if (!reward) return { error: 'Invalid code. Check the spelling and try again.' }
  if (progress.redeemed.includes(id)) return { error: 'Already claimed on this save.' }

  const next = { ...progress, redeemed: [...progress.redeemed, id] }
  if (reward.coins) {
    next.coins += reward.coins
    if (!Number.isSafeInteger(next.coins)) return { error: 'Spend some coins before claiming this reward.' }
    return { next, message: `Added ${reward.coins.toLocaleString('en-US')} coins!` }
  }
  if (reward.skin) {
    next.ownedSkins = [...new Set([...progress.ownedSkins, reward.skin])]
    return { next, message: `${skins[reward.skin].name} unlocked! Equip your exclusive skin in Shop under Owned.` }
  }
  if (reward.maxUpgrades) {
    next.levels = Object.fromEntries(Object.keys(upgradeNames).map(type => [type, maxLevel]))
    return { next, message: `Health and all power-ups are now level ${maxLevel}!` }
  }
}
