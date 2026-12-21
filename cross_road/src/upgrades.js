import { readSkins } from './skins.js'

export const maxLevel = 10
export const startingHearts = 5
export const upgradeNames = Object.freeze({
  health: 'Max health',
  life: 'Life',
  armor: 'Armor',
  immunity: 'Immunity',
  dash: 'Dash',
  flight: 'Fly Boost',
  slow: 'Slow Traffic',
  stop: 'Stop Sign',
})

function normalizeLevels(saved) {
  const levels = {}
  for (const type of Object.keys(upgradeNames)) {
    const min = type === 'health' ? startingHearts : 1
    const value = saved?.[type]
    levels[type] = Number.isInteger(value) ? Math.max(min, Math.min(value, maxLevel)) : min
  }
  return levels
}

// The original save contained just a coin count. Keep it until the first
// successful write of the combined balance and upgrade levels.
export function parseProgress(json, oldCoins) {
  let saved
  try {
    saved = JSON.parse(json)
  } catch {
    // Ignore invalid data instead of breaking the menu.
  }
  const coins = saved?.coins ?? Number(oldCoins)
  return {
    coins: Number.isSafeInteger(coins) && coins >= 0 ? coins : 0,
    levels: normalizeLevels(saved?.levels),
    redeemed: Array.isArray(saved?.redeemed) ? [...new Set(saved.redeemed.filter(Number.isSafeInteger))] : [],
    ...readSkins(saved),
  }
}

export function upgradeCost(type, level) {
  if (!Object.hasOwn(upgradeNames, type) || level >= maxLevel) return null
  return type === 'health' ? (level - startingHearts + 1) * 20 : 12 + (level - 1) * 8
}

export function purchase(progress, type) {
  const { levels, coins } = progress
  const cost = upgradeCost(type, levels[type])
  if (cost === null || cost > coins) return null
  return { ...progress, coins: coins - cost, levels: { ...levels, [type]: levels[type] + 1 } }
}

// Both the upgrade previews and the simulation use these values. Durations
// are in seconds, and percentages are expressed as whole numbers.
export function statsFor(levels) {
  const { health, life, armor, immunity, dash, flight, slow, stop } = normalizeLevels(levels)
  return {
    health,
    heal: 1 + Math.floor((life - 1) / 3),
    lifeChance: 10 + (life - 1) * 2,
    dashRefill: 1 + Math.floor((dash - 1) / 3),
    cooldown: (30 - (dash - 1)) / 10,
    slowPercent: 30 + (slow - 1) * 2,
    duration: {
      armor: 10 + (armor - 1),
      blocked: (30 + (armor - 1) * 2) / 10,
      immunity: (30 + (immunity - 1) * 2) / 10,
      flight: (30 + (flight - 1) * 2) / 10,
      slow: 5 + (slow - 1) / 2,
      stop: 10 + (stop - 1),
    },
  }
}
