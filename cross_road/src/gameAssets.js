// The scene consumes these in order. Vite reads the same list to measure the files.
export const startupFiles = [
  '/slime.glb',
  '/lowpoly_road.glb',
  '/tunnel.glb',
  '/asia_building.glb',
  '/car-taxi.glb',
  '/car-police.glb',
  '/car-ambulance-pickup.glb',
  '/car-baywatch.glb',
  '/car-tow-truck.glb',
  '/car-truck-dump.glb',
  '/blue-sky.png',
]

// Three.js reports cumulative bytes per request. Decoding can finish later,
// and a cached file may finish without reporting any intermediate progress.
export function trackAssets(sizes, report) {
  const totalBytes = sizes.reduce((sum, size) => sum + size, 0)
  const received = sizes.map(() => 0)
  let loaded = 0
  let loadedBytes = 0
  function update(index, bytes) {
    const next = Math.min(bytes, sizes[index])
    if (next <= received[index]) return
    loadedBytes += next - received[index]
    received[index] = next
  }
  function publish() {
    report({ loaded, total: sizes.length, loadedBytes, totalBytes })
  }
  publish()
  return async (index, load) => {
    const asset = await load((event) => {
      update(index, event.loaded)
      publish()
    })
    update(index, sizes[index])
    loaded++
    publish()
    return asset
  }
}
