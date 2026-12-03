import { describe, expect, it } from 'vitest'
import { ICON_GRID, ICON_PATHS, ICON_VIEWBOX, iconSvg } from './platform-icons'

/** The box (min and max of every point, control points too) a path draws in. */
function extent(d: string): { minX: number; minY: number; maxX: number; maxY: number } {
  const arity: Record<string, number> = {
    m: 2,
    l: 2,
    h: 1,
    v: 1,
    c: 6,
    s: 4,
    q: 4,
    t: 2,
    a: 7,
    z: 0,
  }
  const NUM = /^[\s,]*(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/
  let at = 0
  // An arc's two flags are single digits that may touch the next number ("00-4.88").
  const num = (flag: boolean): number => {
    if (flag) {
      const m = /^[\s,]*([01])/.exec(d.slice(at))
      if (!m) throw new Error(`flag expected at ${at}`)
      at += m[0].length
      return Number(m[1])
    }
    const m = NUM.exec(d.slice(at))
    if (!m) throw new Error(`number expected at ${at}: ${d.slice(at, at + 12)}`)
    at += m[0].length
    return Number(m[1])
  }
  let x = 0
  let y = 0
  let sx = 0
  let sy = 0
  let cmd = ''
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  const see = (px: number, py: number) => {
    box.minX = Math.min(box.minX, px)
    box.maxX = Math.max(box.maxX, px)
    box.minY = Math.min(box.minY, py)
    box.maxY = Math.max(box.maxY, py)
  }
  for (;;) {
    const rest = d.slice(at)
    const letter = /^[\s,]*([a-zA-Z])/.exec(rest)
    if (letter) {
      cmd = letter[1]!
      at += letter[0].length
      if (cmd === 'z' || cmd === 'Z') {
        x = sx
        y = sy
        continue
      }
    } else if (!/\S/.test(rest)) {
      break
    }
    const kind = cmd.toLowerCase()
    const a: number[] = []
    for (let k = 0; k < arity[kind]!; k += 1) a.push(num(kind === 'a' && (k === 3 || k === 4)))
    const rel = cmd === kind
    const ox = rel ? x : 0
    const oy = rel ? y : 0
    if (kind === 'h') x = a[0]! + ox
    else if (kind === 'v') y = a[0]! + oy
    else if (kind === 'a') {
      x = a[5]! + ox
      y = a[6]! + oy
    } else {
      for (let k = 0; k + 1 < a.length; k += 2) see(a[k]! + ox, a[k + 1]! + oy)
      x = a[a.length - 2]! + ox
      y = a[a.length - 1]! + oy
    }
    see(x, y)
    if (kind === 'm') {
      sx = x
      sy = y
      cmd = rel ? 'l' : 'L'
    }
  }
  return box
}

describe('the brand icons draw on the grid their viewBox says', () => {
  it('the viewBox is the grid the paths were cut for', () => {
    expect(ICON_GRID).toBe(24)
    expect(ICON_VIEWBOX).toBe(`0 0 ${ICON_GRID} ${ICON_GRID}`)
    expect(iconSvg('twitch')).toContain(`viewBox="${ICON_VIEWBOX}"`)
  })

  for (const [name, d] of Object.entries(ICON_PATHS)) {
    it(`${name} fits the grid and fills most of it`, () => {
      const b = extent(d)
      // Inside the viewBox (a hair over for curves' control points), and not a speck in one corner.
      expect(b.minX).toBeGreaterThanOrEqual(-0.5)
      expect(b.minY).toBeGreaterThanOrEqual(-0.5)
      expect(b.maxX).toBeLessThanOrEqual(ICON_GRID + 0.5)
      expect(b.maxY).toBeLessThanOrEqual(ICON_GRID + 0.5)
      expect(b.maxX - b.minX).toBeGreaterThan(ICON_GRID * 0.7)
      expect(b.maxY - b.minY).toBeGreaterThan(ICON_GRID * 0.6)
    })
  }
})
