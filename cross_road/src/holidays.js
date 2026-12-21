// Holiday events follow the player's local calendar, including offline.
export const snowVillage = 'Snow Village'
export const hauntedHill = 'Haunted Hill'

export function isChristmas(date = new Date()) {
  return date.getMonth() === 11 && date.getDate() === 25
}

export function seasonalMap(date = new Date()) {
  const month = date.getMonth()
  if (month === 9 || month === 10) return hauntedHill
  if (month === 11) return snowVillage
  return null
}

export function isSeasonStart(date) {
  return date.getDate() === 1 && (date.getMonth() === 9 || date.getMonth() === 11)
}

export function isMapHoliday(date) {
  return isChristmas(date) || (date.getMonth() === 9 && date.getDate() === 31)
}
