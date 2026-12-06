// One rule for every preview player (alert sounds, impact hits, screen sounds): a sound starts
// only on an audio context that is running. WebKit and Chrome leave a context made outside a
// click "suspended"; a source started on it comes out seconds late, or in a burst with the next
// ones. So a suspended context is woken and given a moment, and if it still will not run the
// sound is dropped.

/** True once `a` is running; wakes a suspended one and waits at most `maxMs` for it. */
export function whenRunning(a: AudioContext, maxMs = 600): Promise<boolean> {
  if (a.state === 'running') return Promise.resolve(true)
  const woke = a
    .resume()
    .then(() => a.state === 'running')
    .catch(() => false)
  const gaveUp = new Promise<boolean>((r) => setTimeout(() => r(false), maxMs))
  return Promise.race([woke, gaveUp])
}
