import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { Group, PerspectiveCamera, Scene } from 'three'
import { ambientMix, skinSounds, syncRoundAudio } from './ambience.js'
import { createAliceVoice, createGreetingPicker, createTalkPicker } from './aliceVoice.js'
import { mouthFps, mouthTracks } from './aliceMouthTracks.js'
import { maxDashes, placeBubbles, powers } from './powers.js'
import { createFramePacer, createFpsMeter } from './frameTiming.js'
import { defaults, gainFor, parseVolumes } from './volumes.js'
import { defaultGraphics, parsePreferences, pixelRatio, presets } from './preferences.js'
import { bound, carPresent, hitDuration, lives, moveSpeed, moveStick, newGame, newRun, pause, press, roads, step } from './game.js'
import { defaultTouch, relativePosition, touchLayout } from './touchLayout.js'
import { maxLevel, parseProgress, purchase, statsFor, upgradeCost, upgradeNames } from './upgrades.js'
import { buySkin, equipSkin, skins } from './skins.js'
import { sealProgress, verifyProgress } from './progressSave.js'
import { claimReward, findReward } from './redeem.js'
import { createSkinEffects } from './skinEffects.js'
import { createWardrobe } from './slimeSkins.js'
import { deathProgress } from './deathEffects.js'
import { advanceWeather, dayLength, newWeather, skyState, transition } from './weather.js'
import { trackAssets } from './gameAssets.js'

test('parallel downloads count cumulative bytes once and report decoding separately', async () => {
  let latest
  const track = trackAssets([800, 200], (progress) => { latest = progress })
  assert.deepEqual(latest, { loaded: 0, total: 2, loadedBytes: 0, totalBytes: 1000 })
  let report, finish
  const large = track(0, (progress) => {
    report = progress
    return new Promise((resolve) => { finish = resolve })
  })
  report({ loaded: 100 })
  await track(1, async () => 'cached')
  report({ loaded: 500 })
  report({ loaded: 500 })
  assert.equal(latest.loadedBytes, 700)
  report({ loaded: 800 })
  assert.equal(latest.loadedBytes, 1000)
  assert.equal(latest.loaded, 1)
  finish('ready')
  assert.equal(await large, 'ready')
  assert.deepEqual(latest, { loaded: 2, total: 2, loadedBytes: 1000, totalBytes: 1000 })
})

const dt = 1 / 120

function advance(g, seconds) {
  for (let i = 0; i < Math.round(seconds / dt); i++) step(g, dt)
}

function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}

function emptyRoad() {
  const g = newGame()
  g.lanes = []
  g.bubbles = []
  g.coins = []
  return g
}

function pickup(g, type) {
  const bubble = { type, x: g.x, y: g.y, collectedAt: null }
  g.bubbles.push(bubble)
  step(g, dt)
  return bubble
}

test('protected progress verifies the whole save and recovers only from a matching backup', async () => {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  const meta = { key, revision: 4 }
  const progress = parseProgress(JSON.stringify({
    coins: 57, levels: { life: 4 }, ownedSkins: ['prism'], equippedSkin: 'prism', redeemed: [1, 3],
  }))
  const saved = await sealProgress(progress, key, meta.revision)
  const backup = structuredClone(saved)
  assert.deepEqual(await verifyProgress(meta, saved), progress)
  new Uint8Array(saved.ciphertext)[0] ^= 1
  assert.deepEqual(await verifyProgress(meta, saved, backup), progress)
  await assert.rejects(verifyProgress(meta, saved, { coins: 999 }))
  await assert.rejects(verifyProgress({ ...meta, revision: 5 }, backup))
  await assert.rejects(verifyProgress(meta, null, null))
})

test('shop prices cannot be reassigned through the catalog', () => {
  assert.throws(() => { skins.sprout.price = 0 }, TypeError)
  assert.throws(() => { skins.sprout = { price: 0 } }, TypeError)
})

test('upgrades preserve old coins, charge once per level, and stop at level ten', () => {
  let progress = parseProgress(null, '4000')
  assert.equal(progress.coins, 4000)
  assert.equal(progress.levels.health, 5)
  assert.equal(purchase(progress, 'unknown'), null)
  for (const type of Object.keys(upgradeNames)) {
    assert.equal(progress.levels[type], type === 'health' ? 5 : 1)
    while (progress.levels[type] < maxLevel) {
      const before = progress
      const level = before.levels[type]
      const cost = upgradeCost(type, level)
      assert.equal(purchase({ ...before, coins: cost - 1 }, type), null)
      assert.equal(purchase({ ...before, coins: cost }, type).coins, 0)
      progress = purchase(before, type)
      assert.equal(progress.coins, before.coins - cost)
      assert.equal(progress.levels[type], level + 1)
      assert.notDeepEqual(statsFor(progress.levels), statsFor(before.levels))
    }
    assert.equal(purchase(progress, type), null)
  }
  assert.equal(progress.coins, 928)
  assert.deepEqual(parseProgress(JSON.stringify(progress), '1000'), progress)
  assert.equal(parseProgress('{"coins":0}', '1000').coins, 0)
})

test('invalid saves cannot raise a power or health above ten or create negative balances', () => {
  const invalid = parseProgress('{"coins":-5,"levels":{"health":12,"life":99,"stop":-3,"dash":1.5}}')
  assert.equal(invalid.coins, 0)
  assert.equal(invalid.levels.health, 10)
  assert.equal(invalid.levels.life, 10)
  assert.equal(invalid.levels.stop, 1)
  assert.equal(invalid.levels.dash, 1)
  assert.deepEqual(parseProgress('broken', 'bad'), parseProgress(null))
})

test('older saves keep their balance and upgrades and start with the free classic skin', () => {
  const old = parseProgress('{"coins":17,"levels":{"armor":4}}')
  assert.equal(old.coins, 17)
  assert.equal(old.levels.armor, 4)
  assert.deepEqual(old.ownedSkins, ['classic'])
  assert.equal(old.equippedSkin, 'classic')
  assert.equal(buySkin(old, 'classic'), null)
  assert.equal(buySkin(old, 'unknown'), null)
  assert.equal(buySkin(old, 'royal'), null)
  assert.equal(equipSkin(old, 'sprout'), null)
  assert.equal(old.coins, 17)
})

test('invalid codes and malformed claim history do not grant rewards', async () => {
  const initial = parseProgress('{"coins":12,"redeemed":"bad"}')
  assert.deepEqual(initial.redeemed, [])
  assert.deepEqual(parseProgress('{"redeemed":[3,3,null,"1"]}').redeemed, [3])
  for (const code of ['   ', 'unrecognized test input']) {
    const id = await findReward(code)
    assert.equal(id, null)
    assert.ok(claimReward(initial, id).error)
  }
  assert.deepEqual(initial, parseProgress(null, 12))
})

test('coin rewards add to existing balances once and survive spending and reloads', () => {
  let progress = parseProgress(null, 17)
  for (const [id, amount] of [[1, 50], [3, 9999], [4, 111503]]) {
    const { next } = claimReward(progress, id)
    assert.equal(next.coins, progress.coins + amount)
    progress = parseProgress(JSON.stringify(next))
    assert.ok(claimReward(progress, id).error)
  }
  const spent = purchase(buySkin(progress, 'frost'), 'life')
  assert.deepEqual(parseProgress(JSON.stringify(spent)).redeemed, [1, 3, 4])
  assert.ok(claimReward(parseProgress(null, Number.MAX_SAFE_INTEGER), 1).error)
})

test('the exclusive skin is code-only and max upgrades preserve the equipped skin and balance', () => {
  const initial = purchase(buySkin(parseProgress(null, skins.royal.price + 40), 'royal'), 'armor')
  assert.equal(buySkin(initial, 'exclusive'), null)
  assert.equal(equipSkin(initial, 'exclusive'), null)
  const unlocked = claimReward(initial, 2).next
  assert.equal(unlocked.equippedSkin, 'classic')
  const equipped = equipSkin(unlocked, 'exclusive')
  const maxed = claimReward(equipped, 5).next
  const restored = parseProgress(JSON.stringify(maxed))
  assert.equal(restored.coins, initial.coins)
  assert.equal(restored.equippedSkin, 'exclusive')
  assert.ok(restored.ownedSkins.includes('royal'))
  for (const type of Object.keys(upgradeNames)) assert.equal(restored.levels[type], maxLevel)
  assert.ok(claimReward(restored, 2).error)
  assert.ok(claimReward(restored, 5).error)
})

test('every Alice recording has mouth animation with speech and silence', () => {
  const clips = readdirSync(new URL('../public/audio/alice-audio/', import.meta.url))
    .filter(name => name.endsWith('.ogg')).map(name => name.slice(0, -4))
  assert.deepEqual(Object.keys(mouthTracks).sort(), clips.sort())
  for (const track of Object.values(mouthTracks)) {
    assert.match(track, /^\d+$/)
    assert.match(track, /[6-9]/)
    assert.match(track, /0/)
  }
})

test('Alice follows the audio clock, closes her mouth when silent and resets between lines', () => {
  const audio = {
    currentTime: 0, ended: false,
    async play() { this.paused = false },
    pause() { this.paused = true },
  }
  const voice = createAliceVoice(audio)
  voice.sync(0.5, false, false)
  assert.equal(voice.mouthOpen(), 0)
  voice.say('intro')
  const track = mouthTracks['alice-intro']
  audio.currentTime = track.indexOf('9') / mouthFps
  assert.equal(voice.mouthOpen(), 1)
  voice.sync(0.5, false, true)
  assert.equal(voice.mouthOpen(), 0)
  voice.sync(0.5, false, false)
  assert.equal(voice.mouthOpen(), 1)
  audio.currentTime = (track.indexOf('0000', 10) + 1) / mouthFps
  assert.equal(voice.mouthOpen(), 0)
  voice.say('Alice_Cafe_Act_4-random-talk')
  const talk = mouthTracks['Alice_Cafe_Act_4-random-talk']
  const i = talk.indexOf('9')
  audio.currentTime = (i - 0.5) / mouthFps
  assert.ok(Math.abs(voice.mouthOpen() - (9 + Number(talk[i - 1])) / 18) < 0.0001)
  audio.ended = true
  assert.equal(voice.mouthOpen(), 0)
  audio.ended = false
  voice.sync(0.5, true, false)
  assert.equal(voice.mouthOpen(), 0)
  voice.sync(0.5, false, false)
  assert.equal(voice.mouthOpen(), 0)
})

test('Alice uses the power bubble recording and its mouth track separately from flight', () => {
  const audio = {
    currentTime: 0, ended: false,
    async play() { this.paused = false },
    pause() { this.paused = true },
  }
  const voice = createAliceVoice(audio)
  voice.sync(0.5, false, false)
  voice.say('intro')
  voice.say('get-power')
  assert.equal(audio.src, '/audio/alice-audio/alice - get power.ogg')
  audio.currentTime = mouthTracks['alice - get power'].indexOf('9') / mouthFps
  assert.equal(voice.mouthOpen(), 1)
  voice.say('using-skill')
  assert.equal(audio.src, '/audio/alice-audio/alice - get power.ogg')
  audio.ended = true
  voice.say('using-skill')
  assert.equal(audio.src, '/audio/alice-audio/alice-using-skill.ogg')
})

test('Alice rotates four distinct lobby lines without repeats at the cycle boundary', () => {
  const next = createTalkPicker(seeded(22))
  const lines = Array.from({ length: 12 }, next)
  for (let i = 0; i < lines.length; i += 4) {
    assert.equal(new Set(lines.slice(i, i + 4)).size, 4)
    assert.notEqual(lines[i], lines[i - 1])
  }
  const audio = { async play() {}, pause() {} }
  const voice = createAliceVoice(audio)
  voice.sync(1, false, false)
  voice.say(lines[0])
  assert.equal(audio.src, '/audio/alice-audio/' + lines[0] + '.ogg')
})

test('Alice gives holiday greetings only on the local holiday and uses the intro for retries', () => {
  const greeting = createGreetingPicker()
  assert.equal(greeting(new Date(2026, 11, 24, 23, 59)), 'intro')
  assert.equal(greeting(new Date(2026, 11, 25, 0, 1)), 'xmas-only-audio')
  assert.equal(greeting(new Date(2026, 11, 25, 14)), 'intro')
  assert.equal(greeting(new Date(2026, 11, 31, 23, 59)), 'intro')
  assert.equal(greeting(new Date(2027, 0, 1, 0, 1)), 'new-year-only-audio')
  assert.equal(greeting(new Date(2027, 0, 1, 20)), 'intro')
  assert.equal(greeting(new Date(2027, 0, 2)), 'intro')
})

test('Alice voice lines interrupt one another, pause with play and respect volume and mute', () => {
  const played = []
  const audio = {
    paused: true,
    pause() { this.paused = true },
    async play() {
      this.paused = false
      played.push(this.src)
    },
  }
  const voice = createAliceVoice(audio)
  voice.sync(0.3, false, false)
  assert.equal(audio.volume, 0.3)
  voice.say('intro')
  voice.say('battle')
  voice.say('battle')
  assert.equal(played.length, 2)
  voice.sync(0.3, false, true)
  assert.ok(audio.paused)
  voice.sync(0.3, false, false)
  assert.equal(played.at(-1), '/audio/alice-audio/alice-battle.ogg')
  assert.equal(played.length, 3)
  voice.say('defeated')
  assert.equal(played.at(-1), '/audio/alice-audio/alice-defeated.ogg')
  voice.sync(0, false, false)
  voice.say('intro')
  voice.sync(0.5, true, false)
  voice.say('battle')
  assert.ok(audio.paused)
  voice.sync(0.5, false, false)
  assert.equal(played.length, 4)
  voice.say('win')
  voice.say('level-up')
  assert.equal(played.length, 5)
  audio.ended = true
  voice.say('level-up')
  assert.equal(played.length, 6)
  voice.stop()
  assert.ok(audio.paused)
})

test('victory waits for playback, including slow and suspended audio, and releases on failure', async () => {
  const audio = { currentTime: 0, async play() {}, pause() {} }
  const voice = createAliceVoice(audio)
  voice.sync(0.5, false, false)
  voice.say('win')
  for (let i = 0; i < 10; i++) {
    audio.currentTime += 0.1
    assert.ok(voice.waitingFor('win', 1))
  }
  voice.sync(0.5, false, true)
  assert.ok(voice.waitingFor('win', 10))
  voice.sync(0.5, false, false)
  audio.ended = true
  assert.equal(voice.waitingFor('win'), false)
  audio.ended = false
  voice.sync(0.5, true, false)
  assert.equal(voice.waitingFor('win'), false)
  voice.sync(0.5, false, false)
  audio.play = async () => { throw new Error('playback denied') }
  voice.say('win')
  await Promise.resolve()
  assert.equal(voice.waitingFor('win'), false)
})

test('Alice waits for the defeat line after the halo shatters, then gets full respawn protection', () => {
  const audio = { currentTime: 0, ended: false, async play() {}, pause() {} }
  const voice = createAliceVoice(audio)
  voice.sync(0.4, false, false)
  const g = emptyRoad()
  g.y = 1
  g.hearts = 2
  g.lanes = [{ row: 1, model: 5, spacing: 6, speed: 0, offset: 0 }]
  assert.equal(step(g, dt), 'hit')
  voice.say('defeated')
  const tick = () => step(g, dt, undefined, voice.waitingFor('defeated', dt))
  // Slow playback must still be in progress after the usual clip duration.
  for (let i = 0; i < 720; i++) {
    audio.currentTime += dt / 3
    tick()
  }
  assert.equal(deathProgress(g, 'exclusive'), 1)
  assert.equal(g.waitingToRespawn, true)
  assert.equal(g.hearts, 1)
  assert.equal(g.immunity, 0)
  press(g, 'q', 'dash')
  assert.equal(g.queued, null)
  pause(g)
  voice.sync(0.4, false, true)
  tick()
  assert.equal(g.y, 1)
  g.state = 'running'
  voice.sync(0.4, false, false)
  audio.ended = true
  tick()
  assert.equal(g.waitingToRespawn, false)
  assert.equal(g.y, 0)
  assert.equal(g.immunity, 3)
  assert.equal(deathProgress(g, 'exclusive'), null)
})

test('muted, failed, interrupted or stalled defeat audio cannot block a respawn', async () => {
  const audio = { currentTime: 0, async play() {}, pause() {} }
  const voice = createAliceVoice(audio)
  voice.sync(0.5, true, false)
  voice.say('defeated')
  assert.equal(voice.waitingFor('defeated', dt), false)
  voice.sync(0.5, false, false)
  voice.say('defeated')
  assert.equal(voice.waitingFor('defeated', dt), true)
  voice.sync(0, false, false)
  assert.equal(voice.waitingFor('defeated', dt), false)
  voice.sync(0.5, false, false)
  voice.say('defeated')
  audio.error = new Error('missing clip')
  assert.equal(voice.waitingFor('defeated', dt), false)
  audio.error = null
  voice.say('intro')
  assert.equal(voice.waitingFor('defeated', dt), false)
  voice.say('defeated')
  assert.equal(voice.waitingFor('defeated', 6), false)
  audio.play = async () => { throw new Error('playback denied') }
  voice.say('defeated')
  await Promise.resolve()
  assert.equal(voice.waitingFor('defeated', dt), false)
})

test('the last heart still leads to game over without a respawn', () => {
  const g = emptyRoad()
  g.hearts = 0
  g.hit = dt
  step(g, dt, undefined, true)
  assert.equal(g.state, 'over')
  assert.equal(g.waitingToRespawn, false)
})

test('existing exclusive saves wear Alice and can still switch back to Classic', () => {
  const saved = parseProgress('{"ownedSkins":["classic","exclusive"],"equippedSkin":"exclusive","redeemed":[2]}')
  const player = new Group()
  const classic = new Group()
  player.add(classic)
  const wardrobe = createWardrobe(player, classic)
  wardrobe.setSkin(saved.equippedSkin)
  const halo = player.getObjectByName('mint-halo')
  const gun = player.getObjectByName('railgun')
  const mouth = player.getObjectByName('alice-mouth')
  wardrobe.animate(0.1, null, null, 0.75)
  assert.equal(mouth.morphTargetInfluences[0], 0.75)
  assert.equal(skins.exclusive.name, 'Alice')
  assert.equal(gun.parent, halo.parent)
  assert.ok(gun.geometry.attributes.position.array.every(Number.isFinite))
  assert.equal(classic.visible, false)
  assert.equal(halo.parent.visible, true)
  const camera = new PerspectiveCamera()
  player.rotation.y = Math.PI / 2
  wardrobe.animate(0, camera)
  assert.equal(mouth.morphTargetInfluences[0], 0)
  const height = halo.position.y
  wardrobe.animate(0.4, camera)
  assert.notEqual(halo.position.y, height)
  const facing = halo.quaternion.clone().premultiply(player.quaternion)
  assert.ok(facing.angleTo(camera.quaternion) < 0.15)
  wardrobe.animate(0.5, camera, { move: { action: 'dash' } })
  assert.equal(gun.rotation.y, Math.PI / 2)
  wardrobe.animate(0.7, camera, { hit: 0.6 })
  assert.equal(halo.visible, false)
  wardrobe.animate(1.5, camera)
  assert.equal(gun.rotation.y, 0)
  assert.equal(halo.visible, true)
  wardrobe.setSkin('classic')
  assert.equal(halo.parent.visible, false)
  assert.equal(classic.visible, true)
  assert.ok(claimReward(saved, 2).error)
})

test('skins cost coins only once, equip for free, and survive power purchases and reloads', () => {
  const stopCost = upgradeCost('stop', 1)
  for (const [id, { price }] of Object.entries(skins)) {
    if (!price) continue
    assert.equal(buySkin(parseProgress(null, price - 1), id), null)
    assert.equal(buySkin(parseProgress(null, price), id).coins, 0)
    const initial = parseProgress(null, price + stopCost)
    const bought = buySkin(initial, id)
    assert.equal(bought.coins, stopCost)
    assert.equal(bought.equippedSkin, 'classic')
    assert.deepEqual(bought.ownedSkins, ['classic', id])
    assert.equal(buySkin({ ...bought, coins: 999 }, id), null)
    const equipped = equipSkin(bought, id)
    assert.equal(equipped.coins, stopCost)
    const upgraded = purchase(equipped, 'stop')
    const restored = parseProgress(JSON.stringify(upgraded))
    assert.equal(restored.coins, 0)
    assert.equal(restored.levels.stop, 2)
    assert.equal(restored.equippedSkin, id)
    const classic = equipSkin(restored, 'classic')
    assert.equal(classic.equippedSkin, 'classic')
    assert.deepEqual(equipSkin(classic, id), restored)
  }
})

test('unknown and unowned skins fall back to classic without losing valid purchases', () => {
  const saved = parseProgress('{"ownedSkins":["frost","gone","frost"],"equippedSkin":"royal"}')
  assert.deepEqual(saved.ownedSkins, ['classic', 'frost'])
  assert.equal(saved.equippedSkin, 'classic')
  assert.equal(parseProgress('{"ownedSkins":"honey","equippedSkin":"honey"}').equippedSkin, 'classic')
})

test('death effects follow actual heart loss, freeze on pause and finish before game over', () => {
  const special = Object.keys(skins).filter((id) => skins[id].death)
  assert.deepEqual(special.sort(), ['blossom', 'ember', 'exclusive', 'frost', 'orbit', 'prism', 'royal'])
  for (const id of special) {
    const g = emptyRoad()
    g.hearts = 2
    g.y = 1
    g.lanes = [{ row: 1, model: 5, spacing: 6, speed: 0, offset: 0 }]
    g.armor = 1
    step(g, dt)
    assert.equal(g.armor, 0)
    assert.equal(deathProgress(g, id), null)
    advance(g, 3)
    assert.equal(g.hearts, 1)
    assert.equal(deathProgress(g, id), 0)
    assert.equal(deathProgress(g, 'classic'), null)
    advance(g, 0.3)
    const frame = deathProgress(g, id)
    assert.ok(frame > 0 && frame < 1)
    pause(g)
    advance(g, 2)
    assert.equal(deathProgress(g, id), frame)
    g.state = 'running'
    advance(g, 0.35)
    assert.equal(deathProgress(g, id), null)
    g.y = 1
    step(g, dt)
    assert.equal(g.hearts, 1)
    assert.equal(deathProgress(g, id), null)
    advance(g, g.immunity)
    assert.equal(g.hearts, 0)
    assert.equal(deathProgress(g, id), 0)
    advance(g, 0.65)
    assert.equal(g.state, 'over')
    assert.equal(deathProgress(g, id), 1)
    assert.equal(deathProgress(null, id), null)
    assert.equal(deathProgress(newGame(), id), null)
  }
})

test('effect skins trail movement, burst on jumps, streak on dashes and reset across runs', () => {
  const scene = new Scene()
  const camera = new PerspectiveCamera()
  const draw = createSkinEffects(scene)
  const group = scene.children[0]
  const count = () => group.children.reduce((total, mesh) => total + (mesh.count ?? Number(mesh.visible)), 0)
  for (const id of ['blossom', 'ember', 'orbit', 'prism', 'exclusive']) {
    const g = emptyRoad()
    draw(g, id, camera)
    assert.equal(group.visible, false)
    press(g, 'left', 'left')
    advance(g, 0.1)
    draw(g, id, camera)
    assert.ok(group.visible && count() > 0)
    g.held.clear()
    advance(g, 0.4)
    draw(g, id, camera)
    advance(g, 0.7)
    draw(g, id, camera)
    assert.equal(count(), 0)
    press(g, 'jump', 'jump')
    advance(g, dt)
    draw(g, id, camera)
    assert.ok(count() >= 14)
    g.held.clear()
    advance(g, 0.5)
    draw(g, id, camera)
    assert.ok(count() >= 10)
    press(g, 'dash', 'dash')
    advance(g, 0.1)
    draw(g, id, camera)
    if (id === 'exclusive') assert.ok(group.getObjectByName('railgun-shot').visible)
    else assert.ok(group.children[0].count > 0)
    const frozen = count()
    pause(g)
    advance(g, 1)
    draw(g, id, camera)
    assert.equal(count(), frozen)
    draw(g, 'panda', camera)
    assert.equal(count(), 0)
    assert.equal(group.visible, false)
    draw(g, id, camera)
    draw(emptyRoad(), id, camera)
    assert.equal(count(), 0)
  }
})

test('Alice pulses twice per jump, fires a railgun and clears the entire shot on hit', () => {
  const scene = new Scene()
  const camera = new PerspectiveCamera()
  const draw = createSkinEffects(scene)
  const g = emptyRoad()
  const render = () => draw(g, 'exclusive', camera)
  render()
  press(g, 'jump', 'jump')
  advance(g, 0.1)
  render()
  const [rails, squares, rings] = scene.children[0].children
  assert.equal(rings.count, 2)
  assert.equal(squares.geometry.type, 'PlaneGeometry')
  assert.equal(rails.count, 0)
  g.held.clear()
  advance(g, 0.3)
  render()
  assert.equal(rings.count, 0)
  advance(g, 0.1)
  render()
  assert.equal(rings.count, 2)
  assert.ok(rings.position.z < 0)
  press(g, 'dash', 'dash')
  advance(g, 0.1)
  render()
  const shot = scene.getObjectByName('railgun-shot')
  assert.ok(shot.visible)
  assert.equal(rails.count, 0)
  assert.ok(shot.children[0].scale.y > 10)
  assert.equal(shot.children[2].count, 4)
  assert.ok(shot.children[3].instanceMatrix.array.every(Number.isFinite))
  g.hit = 0.5
  render()
  assert.equal(rails.count + squares.count + rings.count, 0)
  assert.equal(shot.visible, false)
})

test('railgun appears on a first-frame dash, fades after landing and resets on a skin change', () => {
  const scene = new Scene()
  const camera = new PerspectiveCamera()
  const draw = createSkinEffects(scene)
  const g = emptyRoad()
  press(g, 'dash', 'dash')
  advance(g, 0.08)
  draw(g, 'exclusive', camera)
  const shot = scene.getObjectByName('railgun-shot')
  assert.ok(shot.visible)
  advance(g, 0.18)
  draw(g, 'exclusive', camera)
  assert.ok(shot.visible)
  advance(g, 0.25)
  draw(g, 'exclusive', camera)
  assert.equal(shot.visible, false)
  draw(g, 'classic', camera)
  assert.equal(shot.parent.visible, false)
})

test('trails sample by distance and clear before respawn at every frame rate', () => {
  for (const fps of [30, 60, 120]) {
    const scene = new Scene()
    const camera = new PerspectiveCamera()
    const draw = createSkinEffects(scene)
    const g = emptyRoad()
    draw(g, 'prism', camera)
    press(g, 'forward', 'up')
    for (let i = 0; i < fps; i++) {
      advance(g, 1 / fps)
      draw(g, 'prism', camera)
    }
    const [trail, stars] = scene.children[0].children
    assert.ok(stars.count >= 17 && stars.count <= 20)
    assert.ok(trail.count > 0 && trail.count <= trail.instanceMatrix.count)
    assert.ok(trail.instanceMatrix.array.every(Number.isFinite))
    g.hit = 0.64
    draw(g, 'prism', camera)
    assert.equal(stars.count + trail.count, 0)
    advance(g, 0.7)
    draw(g, 'prism', camera)
    assert.equal(stars.count + trail.count, 0)
    draw(null, 'prism', camera)
    assert.equal(scene.children[0].visible, false)
  }
})

test('health, healing, dash charges and cooldown use purchased levels across crossings', () => {
  const g = newRun({ health: 10, life: 10, dash: 10 })
  assert.equal(g.hearts, 10)
  assert.equal(g.stats.lifeChance, 28)
  const rolls = () => 0.2
  assert.ok(placeBubbles(g.streets, rolls, g.stats).some((b) => b.type === 'life'))
  assert.ok(!placeBubbles(g.streets, rolls).some((b) => b.type === 'life'))
  g.hearts = 4
  pickup(g, 'life')
  assert.equal(g.hearts, 8)
  pickup(g, 'life')
  assert.equal(g.hearts, 10)
  assert.equal(g.gained, 2)
  assert.equal(pickup(g, 'life').collectedAt, null)
  g.dashes = 0
  pickup(g, 'dash')
  assert.equal(g.dashes, 4)
  pickup(g, 'dash')
  assert.equal(g.dashes, 5)
  press(g, 'q', 'dash')
  step(g, dt)
  assert.equal(g.wait, 2.1)
  const next = newGame(1, 7, seeded(15), g)
  assert.equal(next.hearts, 7)
  assert.equal(next.stats.health, 10)
  assert.equal(next.dashes, 4)
  assert.equal(next.stats.cooldown, 2.1)
})

test('level ten upgrades extend timed pickups, road clearing, and flight without altering respawn immunity', () => {
  const g = newRun({ armor: 10, immunity: 10, slow: 10, stop: 10, flight: 10 })
  assert.equal(g.flight, 4.8)
  g.lanes = []
  g.bubbles = []
  g.finish = 60
  press(g, 1, 'jump')
  advance(g, 3.5)
  assert.ok(g.move.flying)
  pickup(g, 'flight')
  assert.equal(g.flight, 4.8)
  advance(g, 2)
  assert.equal(g.move, null)
  g.lanes = [{ row: g.y, speed: 0, spacing: 7, offset: 0, model: 0 }]
  g.immunity = 1
  pickup(g, 'armor')
  assert.equal(g.armor, 19)
  pickup(g, 'immunity')
  assert.equal(g.immunity, 4.8)
  advance(g, 4.8)
  assert.equal(g.lanes[0].clearTime, 4.8)
  pickup(g, 'slow')
  assert.equal(g.slow, 9.5)
  const before = g.trafficTime
  advance(g, 1)
  assert.ok(Math.abs(g.trafficTime - before - 0.52) < 1e-8)
  advance(g, 4.5)
  assert.ok(g.immunity > 2.8 && g.immunity <= 3)
  pickup(g, 'stop')
  assert.equal(g.stop, 19)
  advance(g, 10)
  assert.ok(Math.abs(g.stop - 9) < 1e-8)
})

test('five dashes per run, charged only on launch, with no free refill on death or level change', () => {
  const g = emptyRoad()
  assert.equal(g.dashes, 5)
  g.finish = 40
  press(g, 'q', 'dash')
  pause(g)
  assert.equal(g.dashes, 5)
  g.state = 'running'
  for (let i = 0; i < maxDashes; i++) {
    press(g, 'q', 'dash')
    step(g, dt)
    assert.equal(g.dashes, maxDashes - i - 1)
    press(g, 'q', 'dash')
    advance(g, 3)
    assert.equal(g.y, 3 * (i + 1))
  }
  press(g, 1, 'dash')
  advance(g, 4)
  assert.equal(g.y, 15)
  assert.equal(g.dashes, 0)
  g.lanes = [{ row: 15, spacing: 7, offset: 0, speed: 0, model: 0 }]
  assert.equal(step(g, dt), 'hit')
  advance(g, 0.7)
  assert.equal(g.y, 0)
  assert.equal(g.dashes, 0)
  g.y = g.finish
  assert.equal(step(g, dt), 'clear')
  assert.equal(newGame(g.score, g.hearts, seeded(7), g).dashes, 0)
  assert.equal(newGame(0, lives, seeded(7), { environment: g.environment }).dashes, 5)
})

test('empty dash attempts refresh a warning without moving or queuing a dash', () => {
  const g = emptyRoad()
  g.dashes = 1
  press(g, 'KeyQ', 'dash')
  step(g, dt)
  assert.equal(g.dashes, 0)
  assert.equal(g.notice, null)
  press(g, 'KeyQ', 'dash')
  assert.equal(g.notice, 'noDashes')
  advance(g, 1)
  assert.ok(g.noticeTime > 0)
  const remaining = g.noticeTime
  press(g, 42, 'dash')
  assert.ok(g.noticeTime > remaining)
  advance(g, 2)
  assert.equal(g.noticeTime, 0)
  assert.equal(g.y, 3)
  pickup(g, 'life')
  press(g, 42, 'dash')
  step(g, dt)
  assert.equal(g.notice, 'noDashes')
  assert.equal(g.queued, null)
  assert.equal(g.move, null)
  pickup(g, 'dash')
  assert.equal(g.notice, 'dash')
  assert.equal(g.dashes, 1)
  press(g, 'KeyQ', 'dash')
  advance(g, 0.2)
  assert.equal(g.y, 6)
})

test('even when all other rolls miss, dash and slow cover every level', () => {
  const streets = newGame(0, lives, seeded(42)).streets
  for (const [roll, expected] of [
    [0, ['dash']],
    [0.4, ['dash', 'slow']],
    [0.8, ['slow']],
    [0.999, ['slow']],
  ]) {
    const rolls = [roll]
    const bubbles = placeBubbles(streets, () => rolls.shift() ?? 0.999)
    assert.deepEqual(bubbles.map((b) => b.type), expected)
  }
})

test('every level has pickups, with life and immunity each appearing on 10% of levels', () => {
  const random = seeded(123)
  const levels = 10000
  const counts = { life: 0, immunity: 0, armor: 0, slow: 0, dash: 0, flight: 0, stop: 0 }
  for (let n = 0; n < levels; n++) {
    const { bubbles } = newGame(0, lives, random)
    assert.ok(bubbles.length >= 1)
    for (const bubble of bubbles) counts[bubble.type]++
  }
  const expected = { life: 0.1, immunity: 0.1, armor: 0.4, slow: 0.6, dash: 0.8, flight: 0.3, stop: 0.2 }
  for (const [type, chance] of Object.entries(expected)) {
    assert.ok(Math.abs(counts[type] / levels - chance) < 0.02, type)
  }
})

test('each pickup appears at most once in an active lane on a separate road', () => {
  const random = seeded(99)
  for (let n = 0; n < 100; n++) {
    const g = newGame(0, lives, random)
    assert.equal(new Set(g.bubbles.map((b) => b.type)).size, g.bubbles.length)
    const occupiedRoads = new Set()
    for (const b of g.bubbles) {
      assert.ok(Math.abs(b.x) >= 1 && Math.abs(b.x) <= bound && b.y > 0 && b.y < g.finish)
      assert.ok(g.lanes.some((lane) => lane.row === b.y && lane.speed !== 0))
      occupiedRoads.add(g.streets.find((s) => b.y >= s.start && b.y < s.start + s.count))
    }
    assert.equal(occupiedRoads.size, g.bubbles.length)
  }
})

test('a heart can be collected in a traffic gap, but the next car still hits', () => {
  const g = newGame(0, lives - 1, seeded(42))
  const lane = g.lanes[0]
  const heart = { type: 'life', x: 1, y: lane.row, collectedAt: null }
  g.bubbles = [heart]
  g.x = heart.x
  g.y = heart.y
  lane.offset = heart.x - lane.spacing / 2
  step(g, dt)
  assert.equal(g.hearts, lives)
  assert.equal(heart.collectedAt, g.time)
  lane.offset = g.x
  assert.equal(step(g, dt), 'hit')
  assert.equal(g.hearts, lives - 1)
})

test('hearts cap at five and wait for damage before popping once', () => {
  const g = emptyRoad()
  assert.equal(g.hearts, 5)
  assert.equal(newGame(1, 6).hearts, 5)
  const heart = pickup(g, 'life')
  const pops = []
  const listen = (type) => pops.push(type)
  step(g, dt, listen)
  assert.equal(g.notice, 'heartsFull')
  assert.equal(heart.collectedAt, null)
  assert.equal(g.hearts, 5)
  assert.deepEqual(pops, [])
  g.hearts--
  step(g, dt, listen)
  const collected = g.time
  step(g, dt, listen)
  assert.equal(heart.collectedAt, collected)
  assert.equal(g.hearts, 5)
  assert.deepEqual(pops, ['life'])
})

test('each power emits one pop on collection, even if a car breaks armor on the same step', () => {
  for (const type of Object.keys(powers)) {
    const g = emptyRoad()
    const pops = []
    const listen = (power) => pops.push(power)
    g.hearts--
    g.dashes--
    g.flight--
    g.bubbles.push({ type, x: 0, y: 0, collectedAt: null })
    if (type === 'armor') g.lanes.push({ row: 0, spacing: 7, offset: 0, speed: 0, model: 0 })
    step(g, dt, listen)
    step(g, dt, listen)
    assert.deepEqual(pops, [type])
    if (type === 'armor') assert.equal(g.notice, 'blocked')
  }
})

test('lightning waits for a free slot and a collected heart cannot be farmed on respawn', () => {
  const g = emptyRoad()
  const lightning = pickup(g, 'dash')
  assert.equal(g.notice, 'full')
  assert.equal(lightning.collectedAt, null)
  assert.equal(g.dashes, 5)
  g.dashes = 4
  step(g, dt)
  assert.equal(g.dashes, 5)
  g.dashes = 0
  advance(g, 1)
  assert.equal(g.dashes, 0)
  pickup(g, 'dash')
  assert.equal(g.dashes, 1)
  g.hearts--
  pickup(g, 'life')
  assert.equal(g.hearts, lives)
  g.y = 1
  g.lanes = [{ row: 1, spacing: 7, offset: 0, speed: 0, model: 0 }]
  assert.equal(step(g, dt), 'hit')
  advance(g, 1)
  assert.equal(g.hearts, lives - 1)
  assert.equal(g.dashes, 1)
})

test('immunity protects armor, then breaking it clears just the connected street for three seconds', () => {
  const g = emptyRoad()
  pickup(g, 'armor')
  pickup(g, 'immunity')
  g.streets = [{ start: 1, count: 1 }, { start: 3, count: 3 }, { start: 7, count: 1 }]
  g.lanes = [1, 3, 4, 5, 7].map((row) => ({ row, spacing: 7, offset: 0, speed: 0, model: 0 }))
  g.y = 4
  advance(g, 3 - dt)
  assert.ok(g.armor > 0 && g.immunity > 0)
  step(g, dt)
  assert.equal(g.armor, 0)
  assert.equal(g.notice, 'blocked')
  assert.deepEqual(g.lanes.map((l) => carPresent(g, l, 0)), [true, false, false, false, true])
  g.y = 3
  advance(g, 1)
  pause(g)
  advance(g, 4)
  g.state = 'running'
  g.y = 5
  advance(g, 2 - dt)
  assert.equal(g.hearts, lives)
  assert.equal(step(g, dt), 'hit')
  assert.equal(g.hearts, lives - 1)
})

test('stop sign lets existing cars pass in both directions and blocks replacement cars for ten seconds', () => {
  const g = emptyRoad()
  g.lanes = [3, -3].map((speed, i) => ({ speed, row: i + 1, spacing: 7, offset: 0, model: 0 }))
  pickup(g, 'stop')
  assert.equal(g.stop, 10)
  advance(g, 1)
  for (const lane of g.lanes) {
    assert.ok(carPresent(g, lane, lane.offset))
    assert.ok(!carPresent(g, lane, -9 * Math.sign(lane.speed)))
  }
  pause(g)
  advance(g, 12)
  g.state = 'running'
  advance(g, 6)
  g.y = 1
  advance(g, 3 - dt)
  assert.ok(g.stop > 0)
  assert.equal(g.hearts, lives)
  step(g, dt)
  assert.equal(g.stop, 0)
  advance(g, 0.5)
  for (const lane of g.lanes) {
    assert.ok(carPresent(g, lane, -9 * Math.sign(lane.speed)))
    assert.ok(!carPresent(g, lane, 0))
  }
  advance(g, 4)
  assert.equal(g.hearts, lives - 1)
})

test('cars removed by armor stay gone when the stop sign outlasts the clear', () => {
  const g = emptyRoad()
  pickup(g, 'armor')
  pickup(g, 'stop')
  const lane = { row: 1, speed: 1.9, spacing: 7, offset: 0, model: 0 }
  g.lanes = [lane]
  g.y = 1
  step(g, dt)
  assert.equal(g.armor, 0)
  advance(g, 3)
  assert.equal(lane.clearTime, 0)
  assert.equal(carPresent(g, lane, lane.offset), false)
  assert.equal(carPresent(g, lane, lane.offset - lane.spacing), false)
})

test('stop sign leaves existing cars dangerous, even in slow traffic, and carries into an empty next level', () => {
  const g = emptyRoad()
  pickup(g, 'slow')
  pickup(g, 'stop')
  g.lanes = [{ row: 1, speed: -2, spacing: 7, offset: 2, model: 0 }]
  g.y = 1
  advance(g, 1)
  assert.equal(g.hearts, lives - 1)
  const next = newGame(1, g.hearts, seeded(42), g)
  assert.equal(next.stop, g.stop)
  assert.ok(next.lanes.every((lane) => !carPresent(next, lane, lane.offset)))
  advance(next, 9)
  assert.equal(next.stop, 0)
  assert.ok(next.lanes.every((lane) => !carPresent(next, lane, 0)))
})

test('each street has a reachable coin that can be picked up just once, including across respawns', () => {
  const g = newGame(0, lives, seeded(123))
  assert.equal(g.coins.length, roads)
  const collected = []
  const visit = () => {
    for (const [index, coin] of g.coins.entries()) {
      const { start, count } = g.streets[index]
      assert.ok(coin.y >= start && coin.y < start + count && Math.abs(coin.x) <= bound)
      assert.ok(g.bubbles.every((b) => Math.hypot(coin.x - b.x, coin.y - b.y) >= 1))
      g.x = coin.x
      g.y = coin.y
      step(g, dt, (type) => collected.push(type))
    }
  }
  g.immunity = 1
  visit()
  g.hit = 0.64
  advance(g, 0.65)
  visit()
  assert.deepEqual(collected, Array(roads).fill('coin'))
  assert.ok(newGame(1, g.hearts, seeded(123), g).coins.every((c) => c.collectedAt === null))
})

test('armor expires after ten seconds and timed rewards freeze on pause', () => {
  const g = emptyRoad()
  pickup(g, 'armor')
  advance(g, 1)
  pickup(g, 'slow')
  pause(g)
  const before = structuredClone(g)
  advance(g, 12)
  assert.deepEqual(g, before)
  g.state = 'running'
  advance(g, 9 - 2 * dt)
  assert.ok(g.armor > 0)
  g.lanes = [{ row: 0, spacing: 7, offset: 0, speed: 0, model: 0 }]
  assert.equal(step(g, dt), 'hit')
  assert.equal(g.armor, 0)
})

test('slow time moves cars at 70 percent for five seconds and leaves player speed unchanged', () => {
  const slow = emptyRoad(),
    normal = emptyRoad()
  pickup(slow, 'slow')
  step(normal, dt)
  for (const g of [slow, normal]) {
    g.finish = 50
    g.lanes = [{ row: 35, spacing: 50, offset: 0, speed: 2, model: 0 }]
    press(g, 'w', 'up')
    advance(g, 5)
  }
  assert.equal(slow.slow, 0)
  assert.equal(slow.y, normal.y)
  assert.ok(Math.abs(slow.lanes[0].offset - 7) < 1e-8)
  advance(slow, 1)
  assert.ok(Math.abs(slow.lanes[0].offset - 9) < 1e-8)
})

test('graphics and winner sound preferences restore independently, including disabled options', () => {
  const original = { ...defaultGraphics, winnerSounds: false, touch: defaultTouch }
  assert.deepEqual(parsePreferences(null), original)
  assert.deepEqual(parsePreferences('broken'), original)
  const saved = {
    quality: 'Low',
    touch: defaultTouch,
    shadows: false,
    weather: false,
    winnerSounds: true,
    showFps: true,
    fpsLimit: 60,
  }
  assert.deepEqual(parsePreferences(JSON.stringify(saved)), saved)
  assert.deepEqual(parsePreferences('{"quality":"constructor","weather":"false","shadows":false}'), {
    ...original,
    shadows: false,
  })
  assert.deepEqual({ ...saved, ...defaultGraphics }, { ...original, winnerSounds: true })
})

test('mobile controls restore each orientation independently and reject invalid coordinates', () => {
  const touch = {
    style: 'joystick',
    portrait: { move: { x: 0.17, y: 0.6 }, dash: { x: 1, y: 1 } },
    landscape: { jump: { x: 0, y: 0.1 } },
  }
  assert.deepEqual(parsePreferences(JSON.stringify({ touch })).touch, touch)
  assert.deepEqual(parsePreferences('{}').touch, defaultTouch)
  assert.deepEqual(parsePreferences(JSON.stringify({ touch: {
    style: 'invalid', portrait: { move: { x: -1, y: 0 }, jump: { x: 2, y: 0 }, dash: { x: '1', y: null } },
  } })).touch, defaultTouch)
})

test('floating joystick keeps the saved pad but reserves space only for Jump and Dash', () => {
  const portrait = { move: { x: 1, y: 1, size: 120, opacity: 55 } }
  const touch = { style: 'floating', portrait, landscape: {} }
  assert.deepEqual(parsePreferences(JSON.stringify({ touch })).touch, touch)
  const area = { width: 366, height: 664 }
  const floating = touchLayout(area, 'floating', portrait)
  const fixed = touchLayout(area, 'joystick', portrait)
  assert.equal(floating.overlap, false)
  assert.equal(fixed.overlap, true)
  assert.equal(floating.sizes.move, fixed.sizes.move)
  assert.equal(touchLayout(area, 'floating', { dash: { x: 1, y: 1 } }).overlap, true)
})

test('control sizes and opacity restore even without a custom position and reject invalid values independently', () => {
  const touch = {
    style: 'arrows',
    portrait: { move: { size: 140, opacity: 20 }, dash: { x: 0.5, y: 1, opacity: 65 } },
    landscape: { move: { size: 75, opacity: 100 }, jump: { size: 120 } },
  }
  assert.deepEqual(parsePreferences(JSON.stringify({ touch })).touch, touch)
  const invalid = {
    move: { x: 0, y: 0.3, size: 141, opacity: 0 },
    dash: { x: -1, y: 1, size: 70, opacity: 40 },
    jump: { size: '100', opacity: 101 },
  }
  assert.deepEqual(parsePreferences(JSON.stringify({ touch: { portrait: invalid } })).touch.portrait,
    { move: { x: 0, y: 0.3 }, dash: { opacity: 40 } })
})

test('resizing a control changes its hit area and can create an overlap without losing its scale on fallback', () => {
  const area = { width: 400, height: 600 }
  const positions = { move: { x: 0.25, y: 1 } }
  const before = touchLayout(area, 'arrows', positions)
  assert.equal(before.overlap, false)
  positions.move.size = 140
  const larger = touchLayout(area, 'arrows', positions)
  assert.equal(larger.overlap, true)
  assert.ok(larger.boxes.move.width > before.boxes.move.width)
  assert.deepEqual(larger.boxes.jump, before.boxes.jump)
  const fallback = touchLayout(area, 'arrows', positions, true)
  assert.equal(fallback.overlap, false)
  assert.deepEqual(fallback.sizes, larger.sizes)
})

test('touch controls stay inside the available region and detect overlapping placements', () => {
  for (const [width, height] of [[296, 440], [340, 600], [680, 190], [810, 275], [1000, 720]]) {
    const area = { width, height }
    for (const style of ['arrows', 'joystick']) {
      for (const size of [75, 100, 140]) {
        const controls = { move: { size }, jump: { size }, dash: { size } }
        const { boxes, overlap } = touchLayout(area, style, controls)
        assert.equal(overlap, false)
        for (const box of Object.values(boxes)) {
          assert.ok(box.left >= 0 && box.top >= 0)
          assert.ok(box.left + box.width <= width && box.top + box.height <= height)
          assert.deepEqual(relativePosition(-50, height + 10, box, area), { x: 0, y: 1 })
        }
      }
      assert.equal(touchLayout(area, style, { move: { x: 1, y: 1 } }).overlap, true)
    }
  }
})

test('joystick handles small pushes, diagonal speed, flight and release without sticking on pause or hit', () => {
  const g = emptyRoad()
  moveStick(g, 0.08, 0)
  advance(g, 0.2)
  assert.equal(g.x, 0)
  moveStick(g, 0, 0.57)
  advance(g, 0.5)
  assert.ok(Math.abs(g.vy - moveSpeed / 2) < 0.001)
  moveStick(g, 2, 2)
  advance(g, 0.5)
  assert.ok(Math.abs(Math.hypot(g.vx, g.vy) - moveSpeed) < 0.001)
  assert.ok(Math.abs(g.vx - g.vy) < 0.001)
  press(g, 'finger', 'jump')
  advance(g, 0.32)
  assert.ok(g.move.flying && g.vx > 0)
  moveStick(g, 0, 0)
  assert.equal(g.stick, null)
  assert.ok(g.held.has('finger'))
  moveStick(g, -1, 0)
  pause(g)
  assert.equal(g.stick, null)
  moveStick(g, 1, 0)
  assert.equal(g.stick, null)
  const hit = emptyRoad()
  hit.lanes = [{ row: 1, speed: 0, spacing: 7, offset: 0, model: 0 }]
  hit.y = 1
  moveStick(hit, 0, 1)
  assert.equal(step(hit, dt), 'hit')
  assert.equal(hit.stick, null)
})

test('frame settings accept the four limits and safely upgrade older saved preferences', () => {
  for (const fpsLimit of [30, 60, 120, 0]) {
    const saved = parsePreferences(JSON.stringify({ showFps: true, fpsLimit }))
    assert.equal(saved.fpsLimit, fpsLimit)
    assert.equal(saved.showFps, true)
  }
  const older = parsePreferences('{"quality":"Medium","shadows":false}')
  assert.equal(older.fpsLimit, 0)
  assert.equal(older.showFps, false)
  assert.equal(older.shadows, false)
  assert.deepEqual(parsePreferences('{"fpsLimit":90,"showFps":"false"}'), parsePreferences(null))
})

test('frame pacing holds the target across different refresh rates and never invents frames', () => {
  for (const hz of [60, 90, 120, 144, 165, 240]) {
    for (const limit of [30, 60, 120, 0]) {
      const due = createFramePacer(limit)
      let renders = 0
      for (let i = 0; i < hz * 10; i++) if (due((i * 1000) / hz)) renders++
      assert.equal(renders, 10 * Math.min(limit || hz, hz), limit + ' FPS on ' + hz + ' Hz')
    }
  }
})

test('counter samples actual rendered frames and pacing avoids catch-up bursts after stalls', () => {
  const samples = []
  const count = createFpsMeter((fps) => samples.push(fps))
  const due = createFramePacer(30)
  for (let i = 0; i <= 120; i++) {
    const now = (i * 1000) / 120
    if (due(now)) count(now)
  }
  assert.deepEqual(samples, [30, 30])
  assert.equal(due(6000), true)
  assert.equal(due(6008), false)
  const slower = createFpsMeter((fps) => samples.push(fps))
  for (let i = 0; i <= 10; i++) slower(i * 50)
  assert.equal(samples.at(-1), 20)
})

test('lower quality presets reduce render resolution, distance and particle counts', () => {
  const { Low, Medium, High } = presets
  for (const screen of [
    [960, 600, 1],
    [390, 844, 3],
    [3840, 2160, 2],
  ]) {
    const ratios = [Low, Medium, High].map((preset) => pixelRatio(preset, ...screen))
    assert.ok(ratios[0] > 0 && ratios[0] < ratios[1] && ratios[1] < ratios[2])
    assert.ok(ratios[0] ** 2 * screen[0] * screen[1] <= Low.pixels + 1)
  }
  for (const key of ['far', 'lanes', 'drops', 'ripples', 'fireflies']) {
    assert.ok(Low[key] < Medium[key] && Medium[key] < High[key])
  }
})

test('weather off clears rain and fog without resetting daylight or changing the forecast', () => {
  const sky = { ...newWeather(7), from: 'rain', to: 'fog', elapsed: transition / 2 }
  const forecast = skyState(sky)
  const clear = skyState(sky, false)
  assert.deepEqual(clear, { ...forecast, condition: 'clear', rain: 0, fog: 0 })
  assert.equal(ambientMix('City', clear).rain, 0)
  assert.deepEqual(skyState(sky, true), forecast)
})

test('each Effects skin has distinct action sounds and its death sound fits the animation', () => {
  const heard = new Set()
  for (const [id, skin] of Object.entries(skins)) {
    if (!skin.effect && !skin.death) {
      assert.equal(skinSounds[id], undefined)
      continue
    }
    for (const action of ['dash', 'fly', 'bubble', 'death']) {
      const notes = skinSounds[id][action]
      assert.ok(notes.length > 0)
      for (const [from, to, duration, gain, delay = 0] of notes) {
        assert.ok(from > 0 && to > 0 && gain > 0)
        const limit = action === 'death' ? hitDuration : 0.5
        assert.ok(duration > 0 && delay >= 0 && duration + delay <= limit)
      }
      const sound = JSON.stringify([skinSounds[id].wave, notes])
      assert.ok(!heard.has(sound), id + ' ' + action)
      heard.add(sound)
    }
  }
})

test('volume settings preserve zero, reject invalid values and fall back per channel', () => {
  assert.deepEqual(parseVolumes(null), defaults)
  assert.deepEqual(parseVolumes('corrupt'), defaults)
  const saved = { music: 0, ambience: 100, effects: 27 }
  assert.deepEqual(parseVolumes(JSON.stringify(saved)), saved)
  assert.deepEqual(parseVolumes('{"music":-1,"effects":101,"ambience":25}'), { ...defaults, ambience: 25 })
  assert.deepEqual(parseVolumes('{"effects":"50","music":null}'), defaults)
})

test('each slider can silence its source and defaults preserve the original balance', () => {
  for (const [channel, gain] of Object.entries({ music: 0.105, ambience: 1, effects: 0.45 })) {
    assert.equal(gainFor(channel, 0), 0)
    assert.equal(gainFor(channel, defaults[channel]), gain)
    assert.ok(gainFor(channel, 100) > gain)
    if (channel !== 'ambience') assert.ok(gainFor(channel, 100) <= 1)
  }
})

test('wins and final losses keep audio running through the next round without restarting music', () => {
  for (const outcome of ['clear', 'over']) {
    const calls = []
    const music = {
      paused: false,
      muted: false,
      play: async () => calls.push('restart'),
      pause: () => calls.push('stop music'),
    }
    const ambience = { play: (env) => calls.push(env), pause: () => calls.push('stop ambience') }
    const g = newGame(0, 1, seeded(18))
    if (outcome === 'clear') g.y = g.finish
    else {
      g.y = 1
      g.lanes = [{ row: 1, model: 0, spacing: 6, speed: 0, offset: 0 }]
    }
    advance(g, 1)
    assert.equal(g.state, outcome)
    syncRoundAudio(music, ambience, g, false)
    const next = newGame(g.score, lives, seeded(23), g)
    syncRoundAudio(music, ambience, next, false)
    assert.deepEqual(calls, [g.environment, next.environment])
  }
})

test('pause, mute and backgrounding still suspend audio and an interrupted track can resume', () => {
  const calls = []
  const music = {
    paused: true,
    muted: false,
    play: async () => calls.push('music'),
    pause: () => calls.push('pause'),
  }
  const ambience = { play: (env) => calls.push(env), pause: () => calls.push('suspend') }
  const game = { state: 'paused', environment: 'Forest' }
  syncRoundAudio(music, ambience, game, false)
  game.state = 'clear'
  syncRoundAudio(music, ambience, game, true)
  music.muted = true
  syncRoundAudio(music, ambience, game, false)
  music.muted = false
  game.state = 'running'
  syncRoundAudio(music, ambience, game, false)
  assert.deepEqual(calls, ['pause', 'suspend', 'pause', 'suspend', 'pause', 'suspend', 'music', 'Forest'])
})

test('each environment has a distinct mix by day and night', () => {
  const day = { daylight: 1, twilight: 0, rain: 0, fog: 0 }
  const night = { ...day, daylight: 0 }
  const city = ambientMix('City', day)
  const forest = ambientMix('Forest', day)
  const farm = ambientMix('Countryside', day)
  assert.ok(city.traffic > ambientMix('City', night).traffic)
  assert.equal(city.birds + city.crickets, 0)
  assert.equal(farm.traffic + forest.traffic, 0)
  assert.ok(forest.birds > farm.birds && farm.birds > 0)
  assert.ok(farm.wind > forest.wind)
  for (const env of ['Forest', 'Countryside']) {
    assert.equal(ambientMix(env, night).birds, 0)
    assert.equal(ambientMix(env, day).crickets, 0)
    assert.ok(ambientMix(env, night).crickets > 0)
  }
})

test('rain follows the visual fade and fog softens distant sounds', () => {
  const sky = { ...newWeather(88), time: dayLength / 4, from: 'clear', to: 'rain', elapsed: 0 }
  const mix = () => ambientMix('Forest', skyState(sky))
  const dry = mix()
  assert.equal(dry.rain, 0)
  advanceWeather(sky, transition / 2)
  const shower = mix()
  advanceWeather(sky, transition / 2)
  const wet = mix()
  assert.ok(shower.rain > 0 && shower.rain < wet.rain)
  assert.ok(dry.birds > shower.birds && shower.birds > wet.birds)
  sky.time = dayLength * 0.75
  assert.ok(mix().rain > wet.rain)
  sky.to = 'fog'
  assert.equal(mix().rain, 0)
  assert.ok(mix().cutoff < dry.cutoff)
})

test('a full day passes through dawn, daylight, dusk and night', () => {
  const sky = newWeather(312)
  sky.time = 0
  for (const phase of ['Dawn', 'Day', 'Dusk', 'Night', 'Dawn']) {
    const state = skyState(sky)
    assert.equal(state.phase, phase)
    if (phase === 'Day') assert.equal(state.daylight, 1)
    if (phase === 'Night') assert.equal(state.daylight, 0)
    advanceWeather(sky, dayLength / 4)
  }
})

test('each weather shuffle visits all three conditions with smooth transitions and no repeats', () => {
  const sky = newWeather(504)
  const weights = () => {
    const { rain, fog } = skyState(sky)
    return { rain, fog, clear: 1 - rain - fog }
  }
  for (let batch = 0; batch < 10; batch++) {
    const seen = new Set()
    for (let i = 0; i < 3; i++) {
      const old = sky.to
      seen.add(old)
      assert.ok(sky.duration >= 16 && sky.duration <= 26)
      advanceWeather(sky, sky.duration - sky.elapsed)
      assert.notEqual(sky.to, old)
      assert.equal(weights()[old], 1)
      advanceWeather(sky, transition / 2)
      assert.equal(weights()[old], 0.5)
      assert.equal(weights()[sky.to], 0.5)
      advanceWeather(sky, transition / 2)
      assert.equal(weights()[sky.to], 1)
    }
    assert.deepEqual(seen, new Set(['clear', 'rain', 'fog']))
  }
})

test('weather continues after a collision and into the next environment, freezing during pause', () => {
  const g = newGame(0, lives, seeded(12))
  const start = g.weather.time
  g.lanes = [{ row: 1, model: 0, spacing: 6, speed: 0, offset: 0 }]
  g.y = 1
  advance(g, 1)
  assert.ok(g.immunity > 0)
  assert.ok(Math.abs(g.weather.time - start - 1) < 1e-8)
  pause(g)
  const frozen = structuredClone(g.weather)
  advance(g, 5)
  assert.deepEqual(g.weather, frozen)
  g.state = 'running'
  g.y = g.finish
  assert.equal(step(g, dt), 'clear')
  const next = newGame(g.score, g.hearts, seeded(22), g)
  assert.deepEqual(next.weather, g.weather)
  advance(next, 1)
  assert.ok(next.weather.time > g.weather.time)
})

test('held movement runs at a constant speed across lane boundaries without hopping', () => {
  const g = emptyRoad()
  press(g, 'w', 'up')
  advance(g, 0.5)
  for (let i = 0; i < 240; i++) {
    const before = g.y
    step(g, dt)
    assert.ok(Math.abs(g.y - before - moveSpeed * dt) < 0.00001)
    assert.equal(g.height, 0)
    assert.equal(g.move, null)
  }
  assert.ok(g.stride > 0 && g.motion > 0.99)
})

test('release stops at a fractional position, and even a short tap moves less than a lane', () => {
  const g = emptyRoad()
  press(g, 'd', 'right')
  advance(g, 0.35)
  g.held.clear()
  const released = g.x
  advance(g, 0.4)
  const stopped = g.x
  assert.ok(stopped > released && stopped - released < 0.15)
  assert.ok(stopped > 1.2 && stopped < 1.8)
  advance(g, 0.4)
  assert.equal(g.x, stopped)
  press(g, 'a', 'left')
  g.held.clear()
  advance(g, 0.2)
  assert.ok(g.x < stopped && g.x > stopped - 0.1)
})

test('diagonals are normalized, opposite keys cancel, and direction changes mid-stride', () => {
  const g = emptyRoad()
  press(g, 'w', 'up')
  press(g, 'a', 'left')
  press(g, 'ArrowUp', 'up')
  advance(g, 0.4)
  assert.ok(Math.abs(Math.hypot(g.vx, g.vy) - moveSpeed) < 0.01)
  assert.ok(Math.abs(g.x + g.y) < 1e-6)
  press(g, 's', 'down')
  advance(g, 0.4)
  assert.ok(Math.abs(g.vy) < 0.01)
  g.held.delete('a')
  press(g, 'd', 'right')
  advance(g, 0.06)
  assert.ok(g.vx > 0)
  advance(g, 3)
  assert.equal(g.x, bound)
  assert.equal(g.vx, 0)
})

test('camera trails movement, recenters after dragging and stays level during a jump', () => {
  const g = emptyRoad()
  press(g, 'd', 'right')
  g.look = 1
  advance(g, 0.17)
  assert.ok(g.viewX > 0 && g.viewX < g.x)
  assert.ok(g.orbit > 0 && g.orbit < 1)
  g.look = 0
  g.held.clear()
  advance(g, 1)
  assert.ok(g.orbit < 0.001 && Math.abs(g.viewX - g.x) < 0.01)
  press(g, 'Space', 'jump')
  advance(g, 0.22)
  assert.ok(g.height > 1 && g.view > 0 && g.view < g.y)
})

test('jump clears a car, supports lateral steering and resumes held movement', () => {
  const g = newGame()
  g.bubbles = []
  g.lanes = [{ row: 1, model: 0, spacing: 6, speed: 0, offset: 0 }]
  press(g, 'Space', 'jump')
  advance(g, 0.2)
  g.held.delete('Space')
  press(g, 'd', 'right')
  advance(g, 0.3)
  assert.equal(g.flight, 3)
  assert.ok(g.x > 0.5 && g.y === 2)
  assert.equal(g.hearts, lives)
  assert.equal(g.height, 0)
  assert.ok(g.vx > 4 && g.landing > 0)
})

test('holding jump flies over traffic and releasing saves unused flight time', () => {
  const g = emptyRoad()
  g.lanes = [1, 2, 3, 4, 5].map((row) => ({ row, spacing: 7, offset: 0, speed: 0, model: 0 }))
  press(g, 'Space', 'jump')
  advance(g, 0.225)
  assert.equal(g.flight, 3)
  advance(g, 0.8)
  assert.ok(g.move.flying && g.height > 1)
  press(g, 'd', 'right')
  advance(g, 0.2)
  assert.ok(g.x > 0.5 && g.y > 5)
  g.held.delete('Space')
  advance(g, 0.3)
  assert.equal(g.height, 0)
  assert.equal(g.move, null)
  assert.equal(g.hearts, lives)
  assert.ok(Math.abs(g.flight - 2) < 1e-8)
  const saved = g.flight
  g.lanes = []
  g.held.clear()
  advance(g, 5)
  assert.equal(g.flight, saved)
  g.lanes = [{ row: g.y, spacing: 7, offset: g.x, speed: 0, model: 0 }]
  assert.equal(step(g, dt), 'hit')
  advance(g, 1)
  assert.equal(g.flight, saved)
  assert.equal(newGame(1, g.hearts, seeded(12), g).flight, saved)
})

test('flight runs out after three seconds and only Fly Boost restores it', () => {
  const g = emptyRoad()
  assert.equal(pickup(g, 'flight').collectedAt, null)
  assert.equal(g.notice, 'flightFull')
  g.bubbles = []
  press(g, 1, 'jump')
  advance(g, 0.225 + 3)
  assert.equal(g.flight, 0)
  advance(g, 1)
  assert.equal(g.move, null)
  assert.equal(g.height, 0)
  assert.ok(Math.abs(g.y - (2 + 3 * moveSpeed)) < 1e-8)
  const next = newGame(1, g.hearts, seeded(12), g)
  assert.equal(next.flight, 0)
  next.lanes = []
  next.bubbles = []
  press(next, 3, 'jump')
  advance(next, 0.6)
  assert.equal(next.notice, 'noFlight')
  assert.equal(next.y, 2)
  assert.equal(next.height, 0)
  pickup(next, 'dash')
  assert.equal(next.flight, 0)
  pickup(next, 'flight')
  assert.equal(next.flight, 3)
  assert.equal(next.notice, 'flight')
})

test('a midair refill cannot extend one continuous flight beyond three seconds', () => {
  const g = emptyRoad()
  press(g, 'Space', 'jump')
  advance(g, 1.225 - dt)
  pickup(g, 'flight')
  assert.equal(g.flight, 3)
  advance(g, 2.3)
  assert.equal(g.move, null)
  assert.ok(Math.abs(g.flight - 1) < 1e-8)
})

test('pausing stops flight consumption and clears the held control', () => {
  const g = emptyRoad()
  press(g, 1, 'jump')
  advance(g, 0.75)
  const left = g.flight
  pause(g)
  advance(g, 5)
  assert.equal(g.flight, left)
  g.state = 'running'
  advance(g, 0.5)
  assert.equal(g.height, 0)
  assert.equal(g.flight, left)
})

test('early dash attempts show the remaining cooldown without resetting it or queuing a dash', () => {
  const g = emptyRoad()
  press(g, 'KeyQ', 'dash')
  advance(g, 0.5)
  press(g, 1, 'dash')
  assert.equal(g.notice, 'dashCooldown')
  assert.equal(g.noticeTime, g.wait)
  advance(g, 1)
  assert.equal(g.noticeTime, g.wait)
  const left = g.wait
  press(g, 'KeyQ', 'dash')
  assert.equal(g.wait, left)
  assert.equal(g.queued, null)
  pause(g)
  advance(g, 2)
  assert.equal(g.noticeTime, left)
  g.state = 'running'
  advance(g, 1.6)
  assert.equal(g.noticeTime, 0)
  assert.equal(g.dashes, 4)
  assert.equal(g.y, 3)
})

test('Alice destroys only vehicles along her dash, including the landing spot, without spending armor', () => {
  const g = newRun({}, 'City', 'exclusive')
  g.bubbles = []
  g.coins = []
  g.armor = 5
  g.x = 1
  g.lanes = [1, 2, 3, 4].map(row => ({ row, model: 0, spacing: 7, speed: 0, offset: 1 }))
  press(g, 'q', 'dash')
  advance(g, 0.05)
  assert.deepEqual(g.lanes.map(lane => carPresent(g, lane, 1)), [false, true, true, true])
  advance(g, 0.15)
  assert.deepEqual(g.lanes.map(lane => carPresent(g, lane, 1)), [false, false, false, true])
  assert.ok(g.lanes.every(lane => carPresent(g, lane, -6) && carPresent(g, lane, 8)))
  assert.deepEqual([g.y, g.hearts, g.dashes], [3, lives, 4])
  assert.ok(g.armor > 0)
  const next = newGame(1, g.hearts, seeded(7), g)
  assert.equal(next.equippedSkin, 'exclusive')
  assert.ok(next.lanes.every(lane => carPresent(next, lane, lane.offset)))
})

test('Alice uses the vehicle hitboxes and leaves cars beside her dash alone', () => {
  const g = emptyRoad()
  g.equippedSkin = 'exclusive'
  g.lanes = [0, 5].map((model, i) => ({ row: i + 1, model, spacing: 7, speed: 0, offset: 1.2 }))
  press(g, 'q', 'dash')
  step(g, 0.15)
  assert.deepEqual(g.lanes.map(lane => carPresent(g, lane, 1.2)), [true, false])
})

test('destroyed cars stay gone through traffic wrapping and slow motion while following cars still arrive', () => {
  const g = emptyRoad()
  g.equippedSkin = 'exclusive'
  g.lanes = [1, -1].map((dir, i) => ({ row: i + 1, model: 0, spacing: 7, speed: 2 * dir, offset: 6.75 * dir }))
  press(g, 'q', 'dash')
  advance(g, 0.2)
  g.slow = 1
  advance(g, 1)
  for (const lane of g.lanes) {
    assert.equal(carPresent(g, lane, lane.offset), false)
    assert.equal(carPresent(g, lane, lane.offset - Math.sign(lane.speed) * lane.spacing), true)
  }
  advance(g, 5)
  assert.ok(g.lanes.every(lane => carPresent(g, lane, lane.offset)))
})

test('dash skips traffic, has a cooldown, and pause clears controls and stops the clock', () => {
  const g = emptyRoad()
  g.lanes = [{ row: 1, model: 5, spacing: 6, speed: 1, offset: 0 }]
  press(g, 'q', 'dash')
  advance(g, 0.3)
  assert.equal(g.y, 3)
  assert.equal(carPresent(g, g.lanes[0], g.lanes[0].offset), true)
  press(g, 'q', 'dash')
  advance(g, 0.4)
  assert.equal(g.y, 3)
  press(g, 'w', 'up')
  pause(g)
  const frozen = structuredClone(g)
  press(g, 'a', 'left')
  advance(g, 5)
  assert.deepEqual(g, frozen)
  g.state = 'running'
  advance(g, 2.5)
  assert.equal(g.y, 3)
  press(g, 'q', 'dash')
  advance(g, 0.2)
  assert.equal(g.y, 6)
})

test('a collision takes one heart, stops movement and preserves the level layout', () => {
  const g = newGame(2, 2)
  const streets = g.streets
  const environment = g.environment
  g.lanes = [{ row: 1, model: 0, spacing: 6, speed: 0, offset: 0 }]
  press(g, 1, 'up')
  advance(g, 1.2)
  assert.deepEqual([g.hearts, g.score, g.x, g.y, g.height, g.held.size, g.vy], [1, 2, 0, 0, 0, 0, 0])
  assert.equal(g.streets, streets)
  assert.equal(g.environment, environment)
  advance(g, 3)
  press(g, 1, 'up')
  advance(g, 1.2)
  assert.equal(g.state, 'over')
  assert.equal(g.hearts, 0)
  assert.equal(g.score, 2)
  assert.equal(g.immunity, 0)
})

test('respawn immunity lasts three seconds of play, excluding the splat and pause', () => {
  const g = newGame()
  g.lanes = [{ row: 1, model: 5, spacing: 6, speed: 0, offset: 0 }]
  assert.equal(g.immunity, 0)
  g.y = 1
  assert.equal(step(g, dt), 'hit')
  assert.equal(g.immunity, 0)
  advance(g, 0.65)
  // 77 fixed steps complete the 0.64 s splat, leaving one protected step.
  assert.ok(Math.abs(g.immunity - (3 - dt)) < 1e-8)
  assert.equal(g.y, 0)
  press(g, 'w', 'up')
  advance(g, 0.22)
  g.held.clear()
  assert.ok(g.y > 0.6)
  pause(g)
  const left = g.immunity
  advance(g, 4)
  assert.equal(g.immunity, left)
  g.state = 'running'
  advance(g, left - dt)
  assert.equal(g.hearts, lives - 1)
  assert.ok(g.immunity > 0)
  assert.equal(step(g, dt), 'hit')
  assert.equal(g.hearts, lives - 2)
  assert.equal(g.immunity, 0)
  advance(g, 0.65)
  assert.ok(g.immunity > 2.98)
})

test('a shield does not block scoring or transfer into the next level', () => {
  const g = newGame()
  g.immunity = 1
  g.y = g.finish
  assert.equal(step(g, dt), 'clear')
  const next = newGame(g.score, g.hearts, Math.random, g)
  assert.equal(next.immunity, 0)
  assert.notEqual(g.environment, next.environment)
})

for (const [month, map] of [[9, 'Haunted Hill'], [11, 'Snow Village']]) {
  test(`${map} opens both modes on the first day of its season without repeating on retry`, (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date(2028, month, 1) })
    for (const mode of ['classic', 'unlimited']) {
      const first = newRun({}, null, 'classic', mode, () => 0)
      assert.equal(first.environment, map)
      assert.equal(first.remaining.filter(name => name === map).length, 1)
      const retry = newRun({}, first.environment, 'classic', mode, () => 0.99)
      assert.notEqual(retry.environment, map)
    }
    t.mock.timers.setTime(new Date(2028, month, 2).getTime())
    assert.equal(newGame(0, lives, () => 0).environment, 'City')
  })

  test(`${map} has twice the share of every other map in both modes`, (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, month, 12, 12) })
    const random = seeded(221)
    for (const mode of ['classic', 'unlimited']) {
      let g = newRun({}, null, 'classic', mode, random)
      for (let cycle = 0; cycle < 100; cycle++) {
        const seen = []
        for (let i = 0; i < 5; i++) {
          const name = g.environment
          seen.push(name)
          if (mode === 'classic') {
            g.y = g.finish
            assert.equal(step(g, dt), 'clear')
            g = newGame(g.score, g.hearts, random, g)
          } else {
            const section = g.sections.find(section => section.end > g.y)
            assert.equal(section.streets.length, 8)
            g.y = section.end
            assert.equal(step(g, dt), undefined)
            assert.equal(g.state, 'running')
          }
          assert.notEqual(g.environment, name)
        }
        assert.deepEqual(seen.sort(), ['City', 'Countryside', 'Forest', map, map].sort())
      }
    }
  })
}

test('Haunted Hill opens on October 1 and Halloween and stays in rotation through November', (t) => {
  const clock = t.mock.timers
  clock.enable({ apis: ['Date'], now: new Date(2028, 8, 30, 23, 59, 59) })
  const g = newGame()
  assert.ok(![g.environment, ...g.remaining].includes('Haunted Hill'))
  clock.tick(1000)
  const october = newGame(1, lives, () => 0, g)
  assert.equal(october.environment, 'Haunted Hill')
  clock.setTime(new Date(2028, 9, 31, 23, 59, 59).getTime())
  for (const mode of ['classic', 'unlimited']) {
    const first = newRun({}, null, 'classic', mode, () => 0)
    assert.equal(first.environment, 'Haunted Hill')
    assert.notEqual(newRun({}, first.environment, 'classic', mode, () => 0.99).environment, first.environment)
  }
  clock.tick(1000)
  const november = newGame(2, lives, () => 0.99, october)
  assert.deepEqual([november.environment, ...november.remaining].sort(), october.remaining.slice().sort())
  assert.ok(november.remaining.includes('Haunted Hill'))
  assert.equal(newGame(0, lives, () => 0).environment, 'City')
})

test('December opening maps are weighted, with a guaranteed Snow Village start on Christmas', (t) => {
  const clock = t.mock.timers
  clock.enable({ apis: ['Date'], now: new Date(2028, 11, 24, 23, 59, 59) })
  const rolls = [0.1, 0.3, 0.5, 0.7, 0.9]
  const start = roll => newRun({}, null, 'classic', 'classic', () => roll).environment
  assert.deepEqual(rolls.map(start).sort(), ['City', 'Countryside', 'Forest', 'Snow Village', 'Snow Village'])
  clock.tick(1000)
  for (const mode of ['classic', 'unlimited']) {
    const g = newRun({}, null, 'classic', mode, () => 0)
    assert.equal(g.environment, 'Snow Village')
    assert.equal(g.remaining.filter(name => name === 'Snow Village').length, 1)
    const retry = newRun({}, g.environment, 'classic', mode, () => 0.99)
    assert.notEqual(retry.environment, 'Snow Village')
  }
  clock.setTime(new Date(2028, 11, 26).getTime())
  assert.deepEqual(rolls.map(start).sort(), ['City', 'Countryside', 'Forest', 'Snow Village', 'Snow Village'])
  const mix = ambientMix('Snow Village', { daylight: 0, rain: 1, fog: 0, twilight: 0 })
  assert.equal(mix.rain + mix.birds + mix.crickets, 0)
  assert.ok(mix.wind > 0)
})

test('Snow Village replaces Haunted Hill on December 1 and leaves on January 1 at local midnight', (t) => {
  const clock = t.mock.timers
  clock.enable({ apis: ['Date'], now: new Date(2028, 10, 30, 23, 59, 59) })
  const random = seeded(843)
  let g = newGame(0, lives, random)
  assert.equal(g.seasonal, 'Haunted Hill')
  assert.ok(![g.environment, ...g.remaining].includes('Snow Village'))
  clock.tick(1000)
  g = newGame(1, lives, () => 0, g)
  assert.equal(g.environment, 'Snow Village')
  assert.ok(!g.remaining.includes('Haunted Hill'))
  clock.setTime(new Date(2028, 11, 31, 23, 59, 59).getTime())
  g = newGame(2, lives, random, g)
  assert.notEqual(g.environment, 'Snow Village')
  assert.ok(g.remaining.includes('Snow Village'))
  clock.tick(1000)
  g = newGame(3, lives, random, g)
  assert.deepEqual([g.environment, ...g.remaining].sort(), ['City', 'Countryside', 'Forest'])
  const unlimited = newRun({}, null, 'classic', 'unlimited', random)
  for (let i = 0; i < 15; i++) {
    assert.ok(unlimited.sections.every(s => s.environment !== 'Snow Village'))
    unlimited.y = unlimited.sections.find(s => s.end > unlimited.y).end
    step(unlimited, dt)
  }
})

test('every trio visits all three environments and adjacent levels always differ', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 8, 24, 12) })
  const random = seeded(98)
  let previous = null
  for (let batch = 0; batch < 30; batch++) {
    const seen = new Set()
    for (let i = 0; i < 3; i++) {
      const game = newGame(batch * 3 + i, lives, random, previous)
      assert.notEqual(previous?.environment, game.environment)
      seen.add(game.environment)
      previous = game
    }
    assert.deepEqual(seen, new Set(['City', 'Countryside', 'Forest']))
  }
})

test('Unlimited Road follows the Classic shuffle every eight roads, including after old sections retire', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2027, 0, 26, 12) })
  const g = newRun({}, 'Forest', 'classic', 'unlimited', seeded(155))
  assert.notEqual(g.environment, 'Forest')
  g.immunity = 60
  let current = g.sections[0]
  const seen = new Set()
  for (let i = 0; i < 30; i++) {
    assert.equal(current.streets.length, 8)
    seen.add(current.environment)
    if (i % 3 === 2) {
      assert.deepEqual(seen, new Set(['City', 'Countryside', 'Forest']))
      seen.clear()
    }
    const eighth = current.streets.at(-1)
    g.y = eighth.start + eighth.count - 0.1
    step(g, dt)
    assert.equal(g.environment, current.environment)
    const next = g.sections.find(section => section.origin === current.end)
    assert.notEqual(next.environment, current.environment)
    g.y = current.end
    assert.equal(step(g, dt), undefined)
    assert.equal(g.environment, next.environment)
    assert.equal(g.state, 'running')
    assert.equal(g.score, current.end)
    current = next
  }
})

test('dashing across a setting boundary keeps the run live and backtracking reuses the same scenery', () => {
  const g = newRun({}, null, 'classic', 'unlimited', seeded(99))
  const first = g.sections[0]
  g.y = g.view = first.end - 1.5
  g.immunity = 3
  g.hearts = 2
  g.flight = 1.25
  const sky = g.weather
  const initialTime = sky.time
  press(g, 'w', 'up')
  press(g, 'q', 'dash')
  advance(g, 10 * dt)
  const second = g.sections[1]
  assert.equal(g.environment, second.environment)
  assert.equal(g.move.action, 'dash')
  assert.equal(g.state, 'running')
  assert.ok(g.held.has('w'))
  assert.equal(g.dashes, maxDashes - 1)
  assert.equal(g.hearts, 2)
  assert.equal(g.flight, 1.25)
  assert.ok(g.immunity > 2.9 && g.immunity < 3)
  assert.equal(g.weather, sky)
  assert.ok(Math.abs(sky.time - initialTime - 10 * dt) < 1e-9)
  advance(g, 0.1)
  const farthest = g.score
  g.held.clear()
  press(g, 's', 'down')
  advance(g, 0.6)
  assert.equal(g.environment, first.environment)
  assert.equal(g.score, farthest)
  g.held.clear()
  press(g, 'w', 'up')
  advance(g, 0.45)
  assert.equal(g.environment, second.environment)
  assert.equal(g.sections[1], second)
})

test('Unlimited Road uses base stats on every attempt and leaves Classic purchases intact', () => {
  const levels = Object.freeze(Object.fromEntries(Object.keys(upgradeNames).map(type => [type, maxLevel])))
  const g = newRun(levels, 'City', 'exclusive', 'unlimited')
  assert.equal(g.equippedSkin, 'exclusive')
  assert.deepEqual(g.stats, statsFor())
  assert.equal(g.hearts, lives)
  assert.equal(g.flight, 3)
  press(g, 'q', 'dash')
  step(g, dt)
  assert.equal(g.wait, 3)
  const retry = newRun(levels, g.environment, g.equippedSkin, g.mode)
  assert.equal(retry.score, 0)
  assert.equal(retry.hearts, 5)
  assert.equal(retry.dashes, maxDashes)
  assert.deepEqual(retry.stats, statsFor())
  const classic = newRun(levels)
  assert.equal(classic.mode, 'classic')
  assert.equal(classic.hearts, 10)
  assert.deepEqual(classic.stats, statsFor(levels))
})

test('Unlimited Road keeps half the peak Classic traffic pace and normal player speed', () => {
  const peak = newGame(99, lives, seeded(412))
  const g = newRun({}, null, 'classic', 'unlimited', seeded(412))
  // The opening road has its own beginner-friendly period in both modes.
  const second = peak.streets[1].start
  for (const [i, lane] of peak.lanes.entries()) {
    if (lane.row >= second) assert.equal(g.lanes[i].speed, lane.speed / 2)
  }
  g.immunity = 300
  press(g, 'w', 'up')
  advance(g, 120)
  assert.ok(Math.abs(g.y - 120 * moveSpeed) < 0.3)
  assert.equal(g.score, Math.floor(g.y))
  assert.equal(g.state, 'running')
  for (const lane of g.lanes) {
    const period = lane.spacing / Math.abs(lane.speed)
    assert.ok(period >= 2.3 / 1.1 && period <= 3.25 / 1.1)
  }
})

test('endless sections stay connected and bounded with live pickups, even on the shortest layout', () => {
  const g = newRun({}, null, 'classic', 'unlimited', () => 0)
  const first = g.sections[0]
  g.immunity = 1000
  for (let i = 0; i < 200; i++) {
    const boundary = g.sections.find(s => s.end > g.y).end
    g.y = boundary
    assert.equal(step(g, dt), undefined)
    assert.equal(g.state, 'running')
    assert.equal(g.score, boundary)
    assert.ok(g.sections.length <= 5)
    assert.ok(g.sections.at(-1).end >= g.y + 32)
    assert.ok(g.minY <= g.y && !g.lanes.some(lane => lane.row === g.minY))
    assert.equal(g.coins.length, g.streets.length)
    assert.equal(g.bubbles.length, g.sections.length * first.bubbles.length)
    for (const [index, street] of g.streets.entries()) {
      const previous = g.streets[index - 1]
      if (previous) assert.equal(street.start, previous.start + previous.count + previous.rest)
      assert.equal(g.coins[index].y, street.start)
      assert.equal(g.lanes[index].row, street.start)
    }
  }
  assert.ok(!g.sections.includes(first))
  assert.ok(!g.lanes.includes(first.lanes[0]))
  assert.ok(!g.coins.includes(first.coins[0]))
  assert.ok(!g.bubbles.includes(first.bubbles[0]))
})

test('distance survives retreat and respawn, and only the final hit ends Unlimited Road', () => {
  const g = newRun({}, null, 'classic', 'unlimited', seeded(104))
  g.y = 110
  g.immunity = 1
  step(g, dt)
  assert.equal(g.score, 110)
  press(g, 's', 'down')
  advance(g, 0.7)
  assert.ok(g.y < 108)
  assert.equal(g.score, 110)
  g.held.clear()
  g.vy = g.immunity = 0
  const street = g.streets.find(s => s.start > 110)
  const lane = g.lanes.find(l => l.row === street.start + street.count - 1)
  const collide = () => {
    g.y = lane.row
    lane.offset = 0
    assert.equal(step(g, dt), 'hit')
    advance(g, hitDuration + dt)
  }
  collide()
  assert.equal(g.hearts, 4)
  assert.equal(g.y, street.start - 1)
  assert.equal(g.view, g.y)
  assert.equal(g.score, lane.row)
  assert.ok(g.immunity > 2.9)
  g.immunity = 0
  g.hearts = 1
  collide()
  assert.equal(g.state, 'over')
  assert.equal(g.score, lane.row)
})

test('generated layouts vary in road width, median depth and distance, with safe starts and finishes', () => {
  const layouts = new Set(),
    lengths = new Set(),
    widths = new Set(),
    depths = new Set()
  const random = seeded(803)
  for (let i = 0; i < 200; i++) {
    const g = newGame(0, lives, random)
    layouts.add(g.streets.map((s) => [s.count, s.rest].join('/')).join(','))
    lengths.add(g.finish)
    assert.equal(g.streets.length, roads)
    let start = 1
    const rows = []
    for (const s of g.streets) {
      assert.equal(s.start, start)
      widths.add(s.count)
      depths.add(s.rest)
      for (let j = 0; j < s.count; j++) rows.push(start + j)
      start += s.count + s.rest
    }
    assert.deepEqual(
      g.lanes.map((l) => l.row),
      rows,
    )
    assert.equal(g.finish, start - 1)
    assert.equal(rows.at(-1), g.finish - 1)
    assert.ok(g.lanes.every((l) => l.spacing >= 6.5 && l.model >= 0 && l.model < 6))
  }
  assert.ok(layouts.size > 195 && lengths.size >= 8)
  assert.deepEqual([...widths].sort(), [1, 2, 3])
  assert.deepEqual([...depths].sort(), [1, 2, 3])
})

test('the opening is safe for players starting immediately or after a short delay', () => {
  const random = seeded(67)
  for (let i = 0; i < 60; i++) {
    const g = newGame(0, lives, random)
    advance(g, [0, 0.4, 0.8][i % 3])
    press(g, 'w', 'up')
    advance(g, g.streets[0].count / moveSpeed + 0.24)
    assert.equal(g.hearts, lives)
    assert.ok(g.y > g.streets[0].count + 0.61)
  }
})

test('every road has a repeatable gap for a straight crossing, even at top speed', () => {
  const random = seeded(268)
  for (let i = 0; i < 100; i++) {
    const g = newGame(i % 13, lives, random)
    for (const street of g.streets) {
      g.y = street.start - 1
      g.vy = 0
      const first = g.lanes.find((l) => l.row === street.start)
      const period = first.spacing / Math.abs(first.speed)
      const gap = (first.spacing / 2 - first.offset) / first.speed
      const delay = gap - 0.05 - 1 / moveSpeed
      advance(g, ((delay % period) + period) % period)
      press(g, 'w', 'up')
      advance(g, (street.count + 1) / moveSpeed + 0.05)
      g.held.clear()
      assert.equal(g.hearts, lives)
      assert.ok(g.y > street.start + street.count - 0.2)
    }
    assert.equal(g.state, 'clear')
    advance(g, 2)
    assert.equal(g.score, (i % 13) + 1)
  }
})
