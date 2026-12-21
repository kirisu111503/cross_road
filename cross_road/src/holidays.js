// Holiday events follow the player's local calendar, including offline.
export const snowVillage = 'Snow Village'
export const hauntedHill = 'Haunted Hill'

export function isChristmas(date = new Date()) {
  return date.getMonth() === 11 && date.getDate() === 25
}

export function seasonalMap(date = new Date()) {
  if (date.getMonth() === 9) return hauntedHill
  if (date.getMonth() === 11) return snowVillage
  return null
}

export function isMapHoliday(date) {
  return isChristmas(date) || (date.getMonth() === 9 && date.getDate() === 31)
}
