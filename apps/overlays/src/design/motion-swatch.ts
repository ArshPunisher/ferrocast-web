// The designer's live option tiles: a tiny alert card in the look's own colours that loops
// one entrance, text effect, exit, idle loop, particle type or recipe through the very same
// engine the overlay uses. Swatches never make a sound and stay still with reduced motion.
// The card is drawn with Sparky, the Ferrocast bot (owner, 6 Dec), not a generic coloured square.

import type {
  AlertLook,
  Motion,
  MotionIdle,
  MotionIn,
  MotionOut,
  MotionParticles,
  MotionRecipe,
  TextAnim,
  TextLoop,
} from '@ferrocast/api/types'
import {
  EXIT_MS,
  RECIPES,
  entranceTiming,
  isMotionIn,
  motionOf,
  springOf,
} from '@ferrocast/api/motion'
import {
  Clock,
  Ctx,
  runEntrance,
  runExit,
  runIdle,
  runText,
  type MotionHost,
  type MotionView,
} from './motion-engine'
import { isTextLoop, runTextLoop } from './text-motion'
import { Particles } from './motion-fx'
import { buildGraphic, graphicStyles } from './graphics'

export type SwatchKind = 'in' | 'text' | 'loop' | 'out' | 'idle' | 'parts' | 'recipe'
export type SwatchPriority = 'high' | 'normal'

/**
 * How many swatches may play at once. The designer lists up to a dozen live tiles; each is a
 * small alert with Sparky, animations, shards and a canvas, and all of them playing at the same
 * time kept the page's main thread busy (a pick lagged: 8 Dec trace, frames over 100 ms with
 * them, none without). Tiles now take turns; a tile that is not playing rests on its finished
 * card, with Sparky still. With this many or fewer on screen nothing changes.
 */
export const MAX_LIVE_SWATCHES = 4
interface TurnEntry {
  priority: SwatchPriority
  go: () => void
}
interface PlayingEntry {
  priority: SwatchPriority
  preempt: () => void
}
const activePlaying: PlayingEntry[] = []
const turn: TurnEntry[] = []
function enqueue(entry: TurnEntry): void {
  if (entry.priority === 'high') {
    const firstNormal = turn.findIndex((t) => t.priority === 'normal')
    if (firstNormal >= 0) turn.splice(firstNormal, 0, entry)
    else turn.push(entry)
    return
  }
  turn.push(entry)
}
function takeTurn(entry: TurnEntry): void {
  if (activePlaying.length < MAX_LIVE_SWATCHES) {
    entry.go()
    return
  }
  if (entry.priority === 'high') {
    const victimIdx = activePlaying.findIndex((p) => p.priority === 'normal')
    if (victimIdx >= 0) {
      const [victim] = activePlaying.splice(victimIdx, 1)
      entry.go()
      victim!.preempt()
      return
    }
  }
  enqueue(entry)
}
function giveTurn(entry: PlayingEntry): void {
  const idx = activePlaying.indexOf(entry)
  if (idx >= 0) activePlaying.splice(idx, 1)
  while (activePlaying.length < MAX_LIVE_SWATCHES && turn.length > 0) {
    const next = turn.shift()!
    next.go()
  }
}
function leaveQueue(entry: TurnEntry): void {
  const i = turn.indexOf(entry)
  if (i >= 0) turn.splice(i, 1)
}
/** For tests: how many swatches are playing, and how many wait. */
export function swatchTurns(): { playing: number; waiting: number } {
  return { playing: activePlaying.length, waiting: turn.length }
}

export interface MotionSwatch {
  start(): void
  stop(): void
  destroy(): void
}

const CSS = `
:host{all:initial;display:block;position:absolute;inset:0}
*{box-sizing:border-box}
.st{position:absolute;inset:0;overflow:hidden;isolation:isolate;border-radius:inherit;
  background:radial-gradient(55% 75% at 78% 18%,rgb(64 86 130/.55) 0,transparent 62%),radial-gradient(45% 60% at 12% 96%,rgb(150 70 16/.45) 0,transparent 70%),linear-gradient(180deg,#151a24 0%,#0b0d12 100%)}
.p,.s{position:absolute;inset:0}
.pos{position:absolute;inset:0;display:grid;place-items:center}
.w{position:relative}
.c{position:relative;display:flex;align-items:center;gap:4px;padding:4px 8px 4px 4px;border-radius:5px;white-space:nowrap;
  background:var(--plate);color:var(--tx);border:1px solid rgb(255 255 255/.14);box-shadow:0 6px 12px -6px rgb(0 0 0/.85);will-change:transform,opacity}
.c.bot{flex-direction:column;gap:1px;padding:2px 4px;background:none;border:0;box-shadow:none;border-radius:0}
.c.bot .t{justify-items:center;text-align:center}
.bg{width:26px;flex:none}
.t{display:grid;gap:1px;font-family:"Bricolage Grotesque Variable","Bricolage Grotesque",system-ui,sans-serif}
.n{font-size:9px;font-weight:800;line-height:1;color:var(--ac)}
.n .ch{display:inline-block;white-space:pre}
.a{font-size:6px;font-weight:600;line-height:1;opacity:.8}
.a b{color:var(--hl)}
.clip{position:absolute;inset:0;border-radius:inherit;overflow:hidden;pointer-events:none}
canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.fl,.vg{position:absolute;inset:0;opacity:0;pointer-events:none}
.fl{background:#fff;mix-blend-mode:screen}
.vg{background:radial-gradient(75% 75% at 50% 50%,transparent 45%,rgb(0 0 0/.75) 100%)}
.fa-tmp{position:absolute;inset:0;pointer-events:none}
.c.fa-tmp{margin:0}
.fa-ghost{mix-blend-mode:screen}
.fa-ghost,.fa-ghost *{background:transparent!important;box-shadow:none!important;color:var(--gc)!important;border-color:var(--gc)!important}
.fa-ring{inset:auto;left:50%;top:50%;border-radius:50%;border:1px solid color-mix(in srgb,var(--ring,#33d4ff) 55%,#fff);box-shadow:0 0 6px var(--ring,#33d4ff)}
.fa-pour{border-radius:5px;background:linear-gradient(180deg,#fff1c2 0%,#ffc04d 18%,#ff9a1a 55%,#d95f00 100%)}
.ch.fa-halo{position:relative}.ch.fa-halo::after{content:attr(data-halo);content:attr(data-halo) / '';position:absolute;inset:0;color:transparent;text-shadow:0 0 .28em var(--fa-halo),0 0 .7em var(--fa-halo);opacity:.15}
.fa-caret{display:inline-block;width:.09em;height:.95em;margin-left:.06em;vertical-align:-.1em;background:var(--hl)}
`

const hex = (v: unknown, d: string) =>
  typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : d

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

/** Mounts a swatch in `box` (sized by the page; the swatch fills it). */
export function mountMotionSwatch(
  box: HTMLElement,
  kind: SwatchKind,
  id: string,
  look: AlertLook,
  opts: { name?: string; amount?: string; priority?: SwatchPriority } = {},
): MotionSwatch {
  const host = el('div', 'fc-swatch')
  host.style.cssText = 'position:absolute;inset:0;border-radius:inherit;overflow:hidden'
  const root: ShadowRoot | HTMLElement =
    typeof host.attachShadow === 'function' ? host.attachShadow({ mode: 'open' }) : host
  const style = document.createElement('style')
  style.textContent = CSS
  root.appendChild(style)
  const st = el('div', 'st')
  const punch = el('div', 'p')
  const shk = el('div', 's')
  const pos = el('div', 'pos')
  const wrap = el('div', 'w')
  const card = el('div', 'c')
  const c = look.colors
  card.style.setProperty('--plate', hex(c?.plate, '#101216'))
  card.style.setProperty('--tx', hex(c?.text, '#eef0f4'))
  card.style.setProperty('--hl', hex(c?.highlight, '#ffa424'))
  card.style.setProperty('--ac', hex(c?.accent, '#33d4ff'))
  const name = el('b', 'n')
  // One span per word, like the real headline, so word_rise lifts each word on its own.
  const words = (opts.name ?? 'noor').split(/(\s+)/).filter((w) => w !== '')
  for (const w of words) {
    if (/^\s+$/.test(w)) {
      name.appendChild(document.createTextNode(w))
      continue
    }
    const word = el('span', 'sw')
    for (const ch of Array.from(w)) word.appendChild(el('span', 'ch', ch))
    name.appendChild(word)
  }
  const amount = el('small', 'a')
  amount.appendChild(el('b', '', opts.amount ?? '₹500'))
  const t = el('span', 't')
  t.append(name, amount)
  const clip = el('span', 'clip')
  // Sparky, awake (`.on`), above the name. Its own styles come with it: the tile is a shadow root.
  const bot = el('span', 'bg')
  const sparky = buildGraphic('sparky-peeks', 'tip')
  bot.appendChild(sparky)
  card.classList.add('bot')
  const botStyle = document.createElement('style')
  botStyle.textContent = graphicStyles('sparky-peeks')
  root.appendChild(botStyle)
  card.append(bot, t, clip)
  wrap.appendChild(card)
  pos.appendChild(wrap)
  const cv = el('canvas', '')
  shk.append(pos, cv)
  punch.appendChild(shk)
  const flash = el('div', 'fl')
  const vig = el('div', 'vg')
  st.append(punch, vig, flash)
  root.appendChild(st)
  box.appendChild(host)

  const W = Math.max(1, box.clientWidth || 92)
  const H = Math.max(1, box.clientHeight || 58)
  const fx = new Particles(cv, W, H)
  fx.fit(globalThis.devicePixelRatio || 1)
  const view: MotionView = {
    W,
    H,
    stage: st,
    punch,
    shk,
    wrap,
    card,
    flash,
    vig,
    fx,
    mini: true,
    colors: {
      accent: hex(c?.accent, '#33d4ff'),
      highlight: hex(c?.highlight, '#ffa424'),
      text: hex(c?.text, '#eef0f4'),
    },
    chars: () => Array.from(name.querySelectorAll<HTMLElement>('.ch')),
    clone(cls) {
      const k = card.cloneNode(true) as HTMLElement
      k.classList.add('fa-tmp', cls)
      k.setAttribute('aria-hidden', 'true')
      wrap.appendChild(k)
      return k
    },
  }

  let anims: Animation[] = []
  let clock = new Clock()
  let alive = false
  const reduced = () =>
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  const tidy: (() => void)[] = []
  const reset = () => {
    // Put back what a cut-short effect changed (Decode's letters, shards, the cursor).
    for (const fn of tidy.splice(0)) {
      try {
        fn()
      } catch {
        /* already gone */
      }
    }
    for (const a of anims) a.cancel()
    anims = []
    clock.kill()
    clock = new Clock()
    fx.clear()
    for (const e of Array.from(wrap.querySelectorAll('.fa-tmp'))) e.remove()
    card.removeAttribute('style')
    card.style.setProperty('--plate', hex(c?.plate, '#101216'))
    card.style.setProperty('--tx', hex(c?.text, '#eef0f4'))
    card.style.setProperty('--hl', hex(c?.highlight, '#ffa424'))
    card.style.setProperty('--ac', hex(c?.accent, '#33d4ff'))
    for (const e of view.chars()) e.removeAttribute('style')
  }

  const ctxFor = (m: Motion) => {
    const h: MotionHost = {
      clock,
      track: (a) => (anims.push(a), a),
      sound: false,
      ownSound: false,
      volume: 0,
      onEnd: (fn) => void tidy.push(fn),
    }
    return new Ctx(view, m, h, 1)
  }

  const loop = () => {
    if (!alive) return
    reset()
    sparky.classList.add('on')
    let m = motionOf(look)
    let next = 1500
    const speed = Math.min(1.6, Math.max(0.6, m.speed / 100))
    if (kind === 'in' || kind === 'recipe') {
      const r = kind === 'recipe' ? RECIPES[id as MotionRecipe]?.set : null
      if (r) m = { ...m, ...r.motion }
      const enter = (r ? r.in : id) as MotionIn
      const ctx = ctxFor(m)
      ctx.forceParts = r ? r.motion.particles : 'auto'
      // A look can be saved with a plain 1.0 entrance (fade, pop) that has no motion-designer
      // timing: its tile fades the card in rather than throwing.
      let T = 500 / speed
      if (isMotionIn(enter)) {
        T = entranceTiming(enter, springOf(m.bounce).dur).T / speed
        runEntrance(enter, ctx)
      } else {
        anims.push(card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, fill: 'both' }))
      }
      clock.at(T + 650, () => {
        if (r) {
          const x = ctxFor(m)
          runExit(r.out, x)
        } else {
          const a = card.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: 160,
            fill: 'forwards',
          })
          anims.push(a)
        }
      })
      next = T + 650 + (r ? EXIT_MS[r.out] / speed + 300 : 260)
    } else if (kind === 'text') {
      const ctx = ctxFor(m)
      const T = runText(id as TextAnim, ctx, 0)
      next = T / speed + 900
    } else if (kind === 'loop') {
      if (isTextLoop(id)) runTextLoop(id as TextLoop, ctxFor(m), 0)
      next = 3600
    } else if (kind === 'out') {
      clock.at(450, () => runExit(id as MotionOut, ctxFor(m)))
      next = 450 + EXIT_MS[id as MotionOut] / speed + 350
    } else if (kind === 'idle') {
      runIdle(id as MotionIdle, ctxFor(m))
      next = 3400
    } else if (kind === 'parts') {
      if (id !== 'none') {
        const ctx = ctxFor(m)
        ctx.forceParts = id === 'auto' ? 'sparks' : (id as MotionParticles)
        ctx.impact({ burst: 'sparks' })
      }
      next = 1700
    }
    const g = clock
    g.at(Math.max(400, next), () => {
      if (g !== clock) return
      // This round is over: rest on the finished card and let the next tile play.
      reset()
      sparky.classList.remove('on')
      if (priority === 'high' && alive && turn[0]?.priority !== 'high') {
        loop()
        return
      }
      giveBack()
      request()
    })
  }

  // The turn this tile holds (it plays one round), or is queued for.
  const priority: SwatchPriority = opts.priority ?? 'normal'
  let holding = false
  let queued: TurnEntry | null = null
  let startTimer: ReturnType<typeof setTimeout> | null = null
  const playingEntry: PlayingEntry = {
    priority,
    preempt() {
      holding = false
      reset()
      sparky.classList.remove('on')
      request()
    },
  }
  function request() {
    if (!alive || holding || queued) return
    const entry: TurnEntry = {
      priority,
      go: () => {
        queued = null
        if (!alive) return
        holding = true
        activePlaying.push(playingEntry)
        loop()
      },
    }
    queued = entry
    takeTurn(entry)
  }
  function giveBack() {
    if (queued) {
      leaveQueue(queued)
      queued = null
    }
    if (holding) {
      holding = false
      giveTurn(playingEntry)
    }
  }

  return {
    start() {
      if (alive || reduced()) return
      alive = true
      if (priority === 'high') {
        request()
        return
      }
      // A small random start, so a column of swatches doesn't move in lockstep.
      startTimer = setTimeout(() => {
        startTimer = null
        request()
      }, Math.random() * 400)
    },
    stop() {
      if (startTimer !== null) {
        clearTimeout(startTimer)
        startTimer = null
      }
      alive = false
      giveBack()
      reset()
      sparky.classList.remove('on')
    },
    destroy() {
      if (startTimer !== null) {
        clearTimeout(startTimer)
        startTimer = null
      }
      alive = false
      giveBack()
      reset()
      clock.kill()
      fx.destroy()
      host.remove()
    },
  }
}
