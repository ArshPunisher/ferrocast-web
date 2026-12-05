// Sparky's cheer, hop and wave timelines as plain CSS keyframes. They are the same shape in
// every Sparky alert and differ only in timing, so one generator writes them (a port of the
// approved mockup's, design/default-alert-sparky/index.html). Every loop is seamless (first
// and last frame are the rest pose), and only transform and opacity move. The CSS is made
// once, from constants: no viewer text is ever in it.

type Frame = [at: number, css: string, ease?: string]

const fmt = (n: number) => +n.toFixed(2)

function kf(name: string, input: Frame[]): string {
  let arr = input.map((a) => a.slice() as Frame).sort((a, b) => a[0] - b[0])
  for (let i = 1; i < arr.length; i++)
    if (arr[i]![0] <= arr[i - 1]![0]) arr[i]![0] = arr[i - 1]![0] + 0.01
  arr = arr.filter((a) => a[0] < 100)
  if (arr[0]![0] > 0) arr.unshift([0, arr[0]![1]])
  arr.push([100, arr[0]![1]])
  return `@keyframes ${name}{${arr
    .map((a) => `${fmt(a[0])}%{${a[1]}${a[2] ? ';animation-timing-function:' + a[2] : ''}}`)
    .join('')}}\n`
}

const UP = 'cubic-bezier(.2,.65,.3,1)'
const DN = 'cubic-bezier(.7,0,.85,.4)'
const TR = (v: string) => 'transform:' + v

interface CheerOpts {
  s?: number
  hops?: number[]
  hl?: number
  gap?: number
  pre?: number
  post?: number
  wave?: number
  altWave?: boolean
  wow?: [number] | null
  ex?: Partial<Record<'hop' | 'sq' | 'hd' | 'an' | 'al' | 'ar', Frame[]>>
}

function cheer(n: string, o: CheerOpts = {}): string {
  const {
    s = 14,
    hops = [28, 34],
    hl = 9,
    gap = 2.5,
    pre = 4.5,
    post = 12,
    wave = 0,
    altWave = false,
    wow = null,
    ex = {},
  } = o
  const hop: Frame[] = [[0, TR('translateY(0)')]]
  const sq: Frame[] = [[0, TR('scale(1,1)')]]
  const hd: Frame[] = [[0, TR('translateY(0) rotate(0deg)')]]
  const an: Frame[] = [[0, TR('rotate(0deg)')]]
  const al: Frame[] = [[0, TR('rotate(0deg)')]]
  const ar: Frame[] = [[0, TR('rotate(0deg)')]]
  let t = s + pre
  const first = t
  let last = t
  hops.forEach((h, k) => {
    const tl = t
    const pk = t + hl * 0.46
    const ld = t + hl
    last = ld
    hop.push(
      [tl, TR('translateY(0)'), UP],
      [pk, TR(`translateY(-${h}px)`), DN],
      [ld, TR('translateY(0)')],
    )
    if (k === 0) sq.push([tl - pre * 0.5, TR('scale(1.09,.9)')])
    sq.push(
      [tl + hl * 0.2, TR('scale(.93,1.1)')],
      [pk, TR('scale(.97,1.04)')],
      [ld - 1.2, TR('scale(.95,1.07)')],
      [ld + 0.9, TR('scale(1.11,.89)')],
    )
    hd.push(
      [tl, TR('translateY(4px) rotate(0deg)')],
      [pk - 0.8, TR(`translateY(-5px) rotate(${k % 2 ? 3 : -3}deg)`)],
      [ld + 0.6, TR('translateY(5px) rotate(0deg)')],
    )
    an.push(
      [tl + 1.5, TR('rotate(-13deg)')],
      [pk + 1, TR('rotate(11deg)')],
      [ld + 1, TR('rotate(-9deg)')],
    )
    ar.push(
      [tl + 0.5, TR('rotate(-138deg)')],
      [pk, TR('rotate(-124deg)')],
      [ld + 1, TR('rotate(-118deg)')],
    )
    al.push(
      [tl + 0.5, TR('rotate(138deg)')],
      [pk, TR('rotate(124deg)')],
      [ld + 1, TR('rotate(118deg)')],
    )
    t = ld + gap
  })
  const e = last + post
  sq.push([last + 4, TR('scale(.99,1.012)')], [e, TR('scale(1,1)')])
  hd.push([last + 4, TR('translateY(-2px) rotate(-1.5deg)')], [e, TR('translateY(0) rotate(0deg)')])
  an.push(
    [last + 4, TR('rotate(6deg)')],
    [last + 7.5, TR('rotate(-4deg)')],
    [e, TR('rotate(0deg)')],
  )
  ar.push([last + post * 0.5, TR('rotate(-112deg)')], [e, TR('rotate(0deg)')])
  al.push([last + post * 0.5, TR('rotate(112deg)')], [e, TR('rotate(0deg)')])
  let we = e
  if (wave) {
    const ws = e + 3
    const n2 = Math.max(2, Math.round(wave / 7))
    ar.push([ws, TR('rotate(-104deg)')])
    for (let i = 0; i < n2; i++)
      ar.push([ws + i * 7 + 2, TR('rotate(-138deg)')], [ws + i * 7 + 5.5, TR('rotate(-98deg)')])
    we = ws + n2 * 7 + 3
    ar.push([we, TR('rotate(0deg)')])
    hd.push(
      [ws + 2, TR('translateY(0) rotate(-5deg)')],
      [we - 4, TR('translateY(0) rotate(-5deg)')],
      [we, TR('translateY(0) rotate(0deg)')],
    )
  }
  const altEnd = altWave ? we : e
  const fa = s + pre * 0.4
  const wa = wow ? wow[0] : null
  const OP = (o2: number, sc: number) => `opacity:${o2};transform:scale(${sc})`
  const op: Frame[] =
    wow && wa !== null
      ? [
          [0, OP(1, 1)],
          [wa, OP(1, 1)],
          [wa + 1.5, OP(1, 1.16)],
          [fa, OP(1, 1.16)],
          [fa + 1.2, OP(0, 1)],
          [altEnd + 1.5, OP(0, 1)],
          [altEnd + 3, OP(1, 1)],
        ]
      : [
          [0, OP(1, 1)],
          [fa, OP(1, 1)],
          [fa + 1.2, OP(0, 1)],
          [altEnd + 1.5, OP(0, 1)],
          [altEnd + 3, OP(1, 1)],
        ]
  const alt: Frame[] = [
    [0, 'opacity:0'],
    [fa, 'opacity:0'],
    [fa + 1.2, 'opacity:1'],
    [altEnd, 'opacity:1'],
    [altEnd + 1.5, 'opacity:0'],
  ]
  const msm: Frame[] =
    wow && wa !== null
      ? [
          [0, 'opacity:1'],
          [wa + 0.5, 'opacity:1'],
          [wa + 1.5, 'opacity:0'],
          [altEnd + 1.5, 'opacity:0'],
          [altEnd + 3, 'opacity:1'],
        ]
      : [
          [0, 'opacity:1'],
          [fa, 'opacity:1'],
          [fa + 1.2, 'opacity:0'],
          [altEnd + 1.5, 'opacity:0'],
          [altEnd + 3, 'opacity:1'],
        ]
  const bl: Frame[] = [
    [0, 'opacity:0'],
    [fa, 'opacity:0'],
    [fa + 2, 'opacity:.65'],
    [altEnd, 'opacity:.65'],
    [altEnd + 2, 'opacity:0'],
  ]
  const TW0 = 'opacity:0;transform:scale(.3) rotate(0deg)'
  const tw: Frame[] = [
    [0, TW0],
    [first - 1, TW0],
    [first + 5, 'opacity:1;transform:scale(1.2) rotate(30deg)'],
    [(first + e) / 2, 'opacity:.75;transform:scale(.8) rotate(70deg)'],
    [e - 3, 'opacity:1;transform:scale(1.1) rotate(110deg)'],
    [e + 3, 'opacity:0;transform:scale(.3) rotate(150deg)'],
  ]
  const BS = 'opacity:0;transform:translate(calc(var(--dx) * -.6),calc(var(--dy) * -.6)) scale(.4)'
  const burst: Frame[] = [
    [0, BS],
    [first, BS],
    [
      first + 4,
      'opacity:1;transform:translate(calc(var(--dx) * -.15),calc(var(--dy) * -.15)) scale(.9)',
    ],
    [first + 22, 'opacity:0;transform:translate(0,0) scale(1.15) rotate(45deg)'],
  ]
  let out = ''
  if (wow && wa !== null) {
    const W: Frame[] = [
      [0, 'opacity:0'],
      [wa + 0.5, 'opacity:0'],
      [wa + 1.5, 'opacity:1'],
      [fa, 'opacity:1'],
      [fa + 1.2, 'opacity:0'],
    ]
    out += kf(n + '-mo', W)
    out += kf(n + '-brow', [
      [0, 'opacity:0;transform:translateY(0)'],
      [wa + 0.5, 'opacity:0;transform:translateY(0)'],
      [wa + 1.5, 'opacity:1;transform:translateY(-3px)'],
      [fa, 'opacity:1;transform:translateY(-3px)'],
      [fa + 1.2, 'opacity:0;transform:translateY(0)'],
    ])
  }
  const m = (a: Frame[], b?: Frame[]) => a.concat(b ?? [])
  out +=
    kf(n + '-hop', m(hop, ex.hop)) +
    kf(n + '-sq', m(sq, ex.sq)) +
    kf(n + '-hd', m(hd, ex.hd)) +
    kf(n + '-an', m(an, ex.an)) +
    kf(n + '-al', m(al, ex.al)) +
    kf(n + '-ar', m(ar, ex.ar)) +
    kf(n + '-op', op) +
    kf(n + '-alt', alt) +
    kf(n + '-msm', msm) +
    kf(n + '-bl', bl) +
    kf(n + '-tw', tw) +
    kf(n + '-burst', burst)
  return out
}

const KEYS: Record<string, [sel: string, suf: string]> = {
  hop: ['.sk-hop', 'hop'],
  sq: ['.sk-sq', 'sq'],
  hd: ['.sk-head', 'hd'],
  an: ['.sk-ant', 'an'],
  al: ['.sk-arml', 'al'],
  ar: ['.sk-armr', 'ar'],
  op: ['.f-open', 'op'],
  msm: ['.m-smile', 'msm'],
  alt: ['.m-open', 'alt'],
  bl: ['.blush', 'bl'],
  tw: ['.sp', 'tw'],
  burst: ['.burst path', 'burst'],
  brow: ['.brow', 'brow'],
  mo: ['.m-o', 'mo'],
}

function assign(scope: string, n: string, keys: string[], altEyes: string[] = []): string {
  let css = ''
  const T = 'var(--T)'
  const LD = 'var(--ld)'
  for (const k of keys) {
    const [sel, suf] = KEYS[k]!
    css += `${scope} ${sel}{animation:${n}-${suf} ${T} ${LD} infinite}\n`
  }
  for (const sel of altEyes) css += `${scope} ${sel}{animation:${n}-alt ${T} ${LD} infinite}\n`
  if (keys.includes('burst'))
    css += `${scope} .burst path:nth-child(2n){animation-delay:calc(var(--ld) + 70ms)}\n${scope} .burst path:nth-child(3n){animation-delay:calc(var(--ld) + 140ms)}\n`
  return css
}

const ALL = ['hop', 'sq', 'hd', 'an', 'al', 'ar', 'op', 'msm', 'alt', 'bl', 'tw', 'burst']
const G = (id: string) => `.fa-graphic[data-g="${id}"]`
const altByEvent = (scope: string) => ({
  follow: `${scope}[data-event="follow"] .f-happy`,
  sub: `${scope}[data-event="sub"] .f-heart`,
  tip: `${scope}[data-event="tip"] .f-star`,
  raid: `${scope}[data-event="raid"] .f-happy`,
})

let cached: string | null = null

/** All of Sparky's generated keyframes and the rules that assign them (one string). */
export function sparkyKeyframes(): string {
  if (cached !== null) return cached
  let GEN = ''
  // S1 (Sparky cheers): two hops with arms up, spark burst, then a wave.
  GEN += cheer('s1', { s: 10, hops: [28, 34], hl: 9, gap: 2.5, pre: 4.5, post: 14, wave: 30 })
  {
    const sc = G('sparky-cheers')
    GEN +=
      assign(sc, 's1', ALL, []) +
      Object.values(altByEvent(sc))
        .map((sel) => `${sel}{animation:s1-alt var(--T) var(--ld) infinite}\n`)
        .join('')
  }
  const s2 = G('sparky-reacts')
  // S2 follow: small hop, then a long happy wave with hearts.
  GEN += cheer('s2f', { s: 6, hops: [16], hl: 8, pre: 4, post: 6, wave: 35, altWave: true })
  GEN += assign(`${s2}[data-event="follow"]`, 's2f', ALL, ['.f-happy'])
  // S2 sub: heart eyes, three big hops, arms up.
  GEN += cheer('s2s', { s: 6, hops: [30, 36, 30], hl: 8.5, gap: 1.5, pre: 4, post: 12 })
  GEN += assign(`${s2}[data-event="sub"]`, 's2s', [
    'hop',
    'sq',
    'hd',
    'an',
    'al',
    'ar',
    'tw',
    'burst',
  ])
  // S2 tip: looks up, tiptoes, the coin lands on the antenna, star eyes.
  GEN += cheer('s2t', {
    s: 19,
    hops: [16],
    hl: 8,
    pre: 4,
    post: 30,
    wow: [5],
    ex: {
      sq: [
        [5, TR('scale(1,1)')],
        [9, TR('scale(.96,1.07)')],
        [17, TR('scale(.96,1.07)')],
      ],
      hd: [
        [6, TR('translateY(0) rotate(0deg)')],
        [10, TR('translateY(-3px) rotate(-6deg)')],
        [17, TR('translateY(-3px) rotate(-6deg)')],
      ],
    },
  })
  GEN += kf('s2t-look', [
    [0, TR('translate(0,0)')],
    [3, TR('translate(0,-5px)')],
    [10, TR('translate(2px,-5px)')],
    [16, TR('translate(0,-2px)')],
    [21, TR('translate(0,3px)')],
    [30, TR('translate(0,1px)')],
    [62, TR('translate(0,1px)')],
    [70, TR('translate(0,0)')],
  ])
  GEN += assign(`${s2}[data-event="tip"]`, 's2t', [...ALL, 'brow', 'mo'], ['.f-star'])
  GEN += `${s2}[data-event="tip"] .f-open .pupil{animation:s2t-look var(--T) var(--ld) infinite}\n`
  // S2 raid: startles, then cheers; the little Sparkys run in.
  GEN += cheer('s2r', {
    s: 26,
    hops: [30, 26],
    hl: 9,
    pre: 4,
    post: 12,
    wow: [1],
    ex: {
      hop: [
        [1, TR('translateY(0)'), UP],
        [4.5, TR('translateY(-22px)'), DN],
        [9, TR('translateY(0)')],
      ],
      sq: [
        [1, TR('scale(1.08,.91)')],
        [3.5, TR('scale(.92,1.12)')],
        [9.5, TR('scale(1.1,.9)')],
        [14, TR('scale(1,1)')],
      ],
      hd: [
        [1, TR('translateY(4px) rotate(0deg)')],
        [4.5, TR('translateY(-6px) rotate(-3deg)')],
        [10, TR('translateY(5px) rotate(0deg)')],
        [15, TR('translateY(0) rotate(0deg)')],
      ],
      ar: [
        [1, TR('rotate(0deg)')],
        [4, TR('rotate(-72deg)')],
        [13, TR('rotate(-72deg)')],
        [18, TR('rotate(0deg)')],
      ],
      al: [
        [1, TR('rotate(0deg)')],
        [4, TR('rotate(72deg)')],
        [13, TR('rotate(72deg)')],
        [18, TR('rotate(0deg)')],
      ],
    },
  })
  GEN += assign(
    // The big Sparky only: the eight minis sit in the same `.s2` and run their own mn-* motion.
    `${s2}[data-event="raid"] .s2 > svg.sk`,
    's2r',
    [...ALL, 'brow', 'mo'],
    ['.f-happy'],
  )
  // The minis (their keyframes are named mn-*; the static stylesheet assigns them).
  GEN += cheer('mn', { s: 26, hops: [26, 20], hl: 8, pre: 3, post: 10 })
  // S3 (peeks over the text).
  GEN += cheer('s3', { s: 55, hops: [10], hl: 7, pre: 3, post: 9 })
  {
    const sc = G('sparky-peeks')
    GEN +=
      assign(sc, 's3', ['hop', 'sq', 'hd', 'an', 'op', 'msm', 'alt', 'bl', 'tw', 'burst'], []) +
      Object.values(altByEvent(sc))
        .map((sel) => `${sel}{animation:s3-alt var(--T) var(--ld) infinite}\n`)
        .join('')
  }
  GEN += kf('s3-rise', [
    [0, TR('translateY(0)')],
    [8, TR('translateY(-7px)')],
    [20, TR('translateY(-7px)')],
    [30, TR('translateY(0)')],
    [36, TR('translateY(36px)'), DN],
    [50, TR('translateY(36px)'), UP],
    [55, TR('translateY(-18px)')],
    [62, TR('translateY(0)')],
  ])
  GEN += kf('s3-look', [
    [0, TR('translate(0,0)')],
    [6, TR('translate(0,4px)')],
    [26, TR('translate(0,4px)')],
    [31, TR('translate(0,0)')],
    [38, TR('translate(-5px,-2px)')],
    [43, TR('translate(5px,-2px)')],
    [48, TR('translate(-4px,-2px)')],
    [54, TR('translate(0,0)')],
  ])
  GEN += `${G('sparky-peeks')} .f-open .pupil{animation:s3-look var(--T) var(--ld) infinite}\n`
  // S4 (presents): conducts the wave of letters, then cheers.
  {
    const ex: NonNullable<CheerOpts['ex']> = {
      hop: [],
      hd: [[0, TR('translateY(0) rotate(0deg)')]],
      ar: [[3, TR('rotate(-98deg)')]],
      al: [],
      sq: [],
    }
    ;[3, 11, 19, 27].forEach((b) => {
      ex.hop!.push(
        [b, TR('translateY(0)'), UP],
        [b + 2, TR('translateY(-8px)'), DN],
        [b + 4.2, TR('translateY(0)')],
      )
      ex.sq!.push(
        [b, TR('scale(1,1)')],
        [b + 1, TR('scale(.97,1.05)')],
        [b + 4.4, TR('scale(1.06,.94)')],
        [b + 6, TR('scale(1,1)')],
      )
      ex.hd!.push(
        [b + 1, TR('translateY(5px) rotate(5deg)')],
        [b + 4, TR('translateY(-1px) rotate(3deg)')],
      )
      ex.ar!.push([b + 2, TR('rotate(-108deg)')], [b + 5, TR('rotate(-96deg)')])
    })
    ex.hd!.push([33, TR('translateY(0) rotate(3deg)')])
    ex.ar!.push([33, TR('rotate(-98deg)')])
    GEN += cheer('s4', { s: 37, hops: [26], hl: 9, pre: 4, post: 12, ex })
    GEN += kf('s4-look', [
      [0, TR('translate(0,0)')],
      [3, TR('translate(5px,-1px)')],
      [33, TR('translate(5px,-1px)')],
      [37, TR('translate(0,-4px)')],
      [52, TR('translate(0,-3px)')],
      [58, TR('translate(0,0)')],
      [72, TR('translate(-3px,1px)')],
      [86, TR('translate(0,0)')],
    ])
    const sc = G('sparky-presents')
    GEN +=
      assign(sc, 's4', ALL, []) +
      Object.values(altByEvent(sc))
        .map((sel) => `${sel}{animation:s4-alt var(--T) var(--ld) infinite}\n`)
        .join('')
  }
  cached = GEN
  return GEN
}
