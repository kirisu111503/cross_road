// Keep fractional deadlines across refreshes, including displays like 144 Hz
// where the refresh period doesn't divide evenly into the target frame time.
export function createFramePacer(limit) {
  const period = limit ? 1000 / limit : 0
  let next = -Infinity
  return (now) => {
    if (!period) return true
    if (now + 0.5 < next) return false
    // After a stall, start a fresh interval instead of drawing a burst of frames.
    next = (now - next >= period ? now : next) + period
    return true
  }
}

// Count completed game draws. Exclude the first frame from the interval count.
export function createFpsMeter(report) {
  let start,
    frames = 0
  return (now) => {
    if (start === undefined) {
      start = now
      return
    }
    frames++
    const elapsed = now - start
    if (elapsed >= 500) {
      report(Math.round((frames * 1000) / elapsed))
      start = now
      frames = 0
    }
  }
}
