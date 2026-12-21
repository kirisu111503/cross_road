export const skins = Object.freeze({
  classic: { name: 'Classic', price: 0, color: '#e9f6ff' },
  exclusive: {
    name: 'Alice', price: null, color: '#88ffe3',
    effect: 'Railgun dash', death: 'Halo shatter', palette: [0x57ffdb, 0xe0ffff, 0x498aff],
  },
  sprout: { name: 'Sprout', price: 56, color: '#92ef62', shade: '#008966' },
  peach: { name: 'Peach Cat', price: 112, color: '#ffacba', shade: '#d03878' },
  honey: { name: 'Honeybee', price: 175, color: '#ffe753', shade: '#eb710c' },
  frost: { name: 'Frost', price: 280, color: '#69faff', shade: '#224add', death: 'Ice shatter' },
  royal: { name: 'Royal', price: 420, color: '#d590ff', shade: '#5920ba', death: 'Crown toss' },
  panda: { name: 'Panda', price: 84, color: '#fffbed', shade: '#869ac6' },
  bunny: { name: 'Bunny', price: 154, color: '#ffdeb3', shade: '#cb7043' },
  blossom: {
    name: 'Blossom', price: 245, color: '#7fffc4', shade: '#077e96',
    effect: 'Petal drift', death: 'Petal storm', palette: [0xff528f, 0xff8abe, 0xffdfef],
  },
  ember: {
    name: 'Ember', price: 350, color: '#ff953b', shade: '#be0841',
    effect: 'Flame trail', death: 'Fire eruption', palette: [0xff3b20, 0xff8c12, 0xffed65],
  },
  orbit: {
    name: 'Orbit', price: 490, color: '#9684ff', shade: '#20125f',
    effect: 'Stardust', death: 'Black hole', palette: [0xa584ff, 0x7efaff, 0xffec86],
  },
  prism: {
    name: 'Prism', price: 630, color: '#9beeff', shade: '#9072fa',
    effect: 'Rainbow trail', death: 'Spectrum burst',
    palette: [0xff4c78, 0xff9538, 0xffe34c, 0x50ef9e, 0x44cbff, 0xbf79ff],
  },
})

// The shop and checkout share these entries. Keep the prices read-only.
for (const skin of Object.values(skins)) Object.freeze(skin)

export function readSkins(saved) {
  const owned = Array.isArray(saved?.ownedSkins) ? saved.ownedSkins : []
  const ownedSkins = Object.keys(skins).filter((id) => id === 'classic' || owned.includes(id))
  const equippedSkin = ownedSkins.includes(saved?.equippedSkin) ? saved.equippedSkin : 'classic'
  return { ownedSkins, equippedSkin }
}

export function buySkin(progress, id) {
  if (!Object.hasOwn(skins, id) || progress.ownedSkins.includes(id)) return null
  const { price } = skins[id]
  if (price === null || progress.coins < price) return null
  return { ...progress, coins: progress.coins - price, ownedSkins: [...progress.ownedSkins, id] }
}

export function equipSkin(progress, id) {
  if (!progress.ownedSkins.includes(id)) return null
  return { ...progress, equippedSkin: id }
}
