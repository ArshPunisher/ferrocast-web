// The switch for selling Pro in US$ (Paddle). It is OFF unless this build, this browser or the
// demo turns it on, so a build ships India-only (₹, Razorpay, the same words as before) until
// the owner decides. It only gates the buying screens: someone who already pays through Paddle
// can still manage billing, update the card and cancel renewal whatever this says.
//
// On: build with `VITE_FC_INTERNATIONAL=1`; or, to try it on a built page, run
// `localStorage.setItem('fc.international', '1')` in that browser; or open the demo with
// `?international=1`. The relay decides what can really be bought; this only shows or hides it.

let on = import.meta.env.VITE_FC_INTERNATIONAL === '1'

function browserOn(): boolean {
  try {
    return window.localStorage.getItem('fc.international') === '1'
  } catch {
    return false
  }
}

export function internationalOn(): boolean {
  return on || browserOn()
}

/** The demo's `?international=1`, and tests. */
export function setInternational(v: boolean): void {
  on = v
}
