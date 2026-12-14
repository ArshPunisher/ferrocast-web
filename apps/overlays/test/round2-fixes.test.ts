import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  baseLook,
  newAlertDesign,
  previewAlert,
  type Design,
  type RenderedAlert,
} from '@ferrocast/api'
import { BUILTINS } from '@ferrocast/designs'
import { liquidChromeLandscape, paperCutSpringAlert } from '@ferrocast/designs/store-packs'
import { buildDesignAlert } from '../src/design/alert'
import { createOverlay } from '../src/runtime'
import { alert as makeClassicAlert, frame, snapshot } from './helpers'

function makeAlert(patch: Partial<ReturnType<typeof baseLook>> = {}): RenderedAlert {
  const d = newAlertDesign('Test', baseLook(patch))
  return previewAlert(d, 'follow') as RenderedAlert
}

const sparkBuddy = BUILTINS.find(
  (d): d is Extract<Design, { kind: 'alert' }> => d.id === 'builtin.spark-buddy',
)!

describe('Round 2 bug fixes', () => {
  it('C1: media kind none renders no emblem and hides .fa-media with zero media size', () => {
    for (const layout of ['above', 'left', 'right', 'over', 'custom'] as const) {
      const a = makeAlert({
        layout,
        media: { kind: 'none', ref: null },
        media_size: 200,
      })
      const built = buildDesignAlert(a, { lowMotion: true })
      const root = built.host.shadowRoot!
      const card = root.querySelector<HTMLElement>('.fa')!
      const media = root.querySelector<HTMLElement>('.fa-media')!
      expect(root.querySelector('.fa-emblem'), layout).toBeNull()
      expect(media.hidden || card.classList.contains('no-media'), layout).toBe(true)
      expect(card.style.getPropertyValue('--ms'), layout).toBe('0px')
      built.destroy()
    }
    const css = readFileSync(`${process.cwd()}/src/styles/design-alert.css`, 'utf8')
    expect(css).toMatch(/\.fa\.no-media\s+\.fa-media|\.fa-media\[hidden\]\s*\{[^}]*display:\s*none/)
  })

  it('C2: Background plate shows on .f-none and character alerts when plate is true and hides when false', () => {
    const css = readFileSync(`${process.cwd()}/src/styles/design-alert.css`, 'utf8')
    expect(css).not.toMatch(/(?:^|\n)\.f-none\s+\.fa-text\s*\{/)
    expect(css).toMatch(/\.f-none:not\(\.plate\)\s+\.fa-text\s*\{\s*background:\s*none/)

    for (const layout of ['above', 'text'] as const) {
      const on = makeAlert({ frame: 'none', layout, plate: true })
      const bOn = buildDesignAlert(on, { lowMotion: true })
      expect(bOn.host.shadowRoot!.querySelector('.fa')!.classList.contains('plate'), layout).toBe(
        true,
      )
      bOn.destroy()

      const off = makeAlert({ frame: 'none', layout, plate: false })
      const bOff = buildDesignAlert(off, { lowMotion: true })
      expect(bOff.host.shadowRoot!.querySelector('.fa')!.classList.contains('plate'), layout).toBe(
        false,
      )
      bOff.destroy()
    }
  })

  it('C3: character alerts drive --td from text delay and replace CSS l-in / l-wave when text or loop is chosen', () => {
    const base = previewAlert(sparkBuddy, 'follow') as RenderedAlert
    const b0 = buildDesignAlert(base, { lowMotion: false })
    const c0 = b0.host.shadowRoot!.querySelector<HTMLElement>('.fa')!
    expect(c0.style.getPropertyValue('--td')).toBe('420ms')
    expect(c0.dataset.gText).toBeUndefined()
    expect(c0.dataset.gLoop).toBeUndefined()
    b0.destroy()

    const custom = structuredClone(base)
    custom.design!.look.anim.text_delay_ms = 950
    custom.design!.look.anim.text = 'fade_up'
    custom.design!.look.anim.text_loop = 'wiggle'
    const b1 = buildDesignAlert(custom, { lowMotion: false })
    const c1 = b1.host.shadowRoot!.querySelector<HTMLElement>('.fa')!
    expect(c1.style.getPropertyValue('--td')).toBe('950ms')
    expect(c1.dataset.gText).toBe('1')
    expect(c1.dataset.gLoop).toBe('1')
    b1.destroy()

    // Explicit stored default 'none' keeps built-in wave untouched (no data-g-loop)
    const defLoop = structuredClone(base)
    defLoop.design!.look.anim.text_loop = 'none'
    const b2 = buildDesignAlert(defLoop, { lowMotion: false })
    const c2 = b2.host.shadowRoot!.querySelector<HTMLElement>('.fa')!
    expect(c2.dataset.gLoop).toBeUndefined()
    b2.destroy()

    const gfxCss = readFileSync(`${process.cwd()}/src/styles/design-graphics.css`, 'utf8')
    expect(gfxCss).toContain("[data-g-text='1']")
    expect(gfxCss).toContain("[data-g-loop='1']")
  })

  it('C4: lay-over constrains character media inside stage and sparky-presents scopes left align to lay-left', () => {
    const gfxCss = readFileSync(`${process.cwd()}/src/styles/design-graphics.css`, 'utf8')
    expect(gfxCss).toMatch(/\.fa\.lay-over\[data-g\]\s+\.fa-media\s*\{[^}]*min-width:\s*0/)
    expect(gfxCss).toMatch(/\.fa\.lay-over\[data-g\]\s+\.fa-media\s*\{[^}]*width:\s*min\(/)
    expect(gfxCss).not.toMatch(
      /\.fa\[data-g='sparky-presents'\]\s+\.fa-text\s*\{[^}]*text-align:\s*left/,
    )
    expect(gfxCss).toMatch(
      /\.fa\.lay-left\[data-g='sparky-presents'\]\s+\.fa-text\s*\{[^}]*text-align:\s*left/,
    )
  })

  describe('stream timing & exit none', () => {
    const realAnimate = Element.prototype.animate
    afterEach(() => {
      vi.useRealTimers()
      ;(Element.prototype as unknown as { animate: unknown }).animate = realAnimate
    })

    it('C5: stream counts design exit inside duration_ms to match preview and timeline', () => {
      vi.useFakeTimers()
      const sent: string[] = []
      const root = document.createElement('div')
      document.body.append(root)
      const rt = createOverlay(root, { send: (s) => sent.push(s), audio: false })
      rt.apply(snapshot())

      const d = newAlertDesign(
        'Timed',
        baseLook({
          anim: {
            in: 'fade',
            out: 'fade',
            text: 'none',
            in_ms: 300,
            out_ms: 1000,
            text_delay_ms: 0,
          },
          duration_ms: 4000,
        }),
      )
      const a1 = {
        ...(previewAlert(d, 'follow') as RenderedAlert),
        alert_id: 'c5-1',
        duration_ms: 4000,
      }
      const a2 = {
        ...(previewAlert(d, 'follow') as RenderedAlert),
        alert_id: 'c5-2',
        duration_ms: 4000,
      }
      rt.apply(frame('alert', a1))
      rt.apply(frame('alert', a2))

      // Still holding before duration_ms - out_ms (3000ms)
      vi.advanceTimersByTime(2990)
      expect(sent.filter((s) => s.includes('"finished"'))).toHaveLength(0)
      expect(root.querySelector('.fc-alert-host.is-out')).toBeNull()

      // Exit starts at 3000ms
      vi.advanceTimersByTime(20)
      expect(root.querySelector('.fc-alert-host.is-out')).not.toBeNull()
      expect(sent.filter((s) => s.includes('"finished"'))).toHaveLength(0)

      // Finishes at 4000ms, never overlapping alert 2
      vi.advanceTimersByTime(995)
      expect(sent.filter((s) => s.includes('"c5-1"') && s.includes('"finished"'))).toHaveLength(1)
      expect(sent.filter((s) => s.includes('"c5-2"') && s.includes('"started"'))).toHaveLength(0)

      vi.advanceTimersByTime(260)
      expect(sent.filter((s) => s.includes('"c5-2"') && s.includes('"started"'))).toHaveLength(1)
      rt.destroy()
    })

    it('C6: Exit None vanishes immediately with 0ms duration and no fade animation', () => {
      const animCalls: { el: Element; kf: Keyframe[]; opts: KeyframeAnimationOptions }[] = []
      ;(Element.prototype as unknown as { animate: unknown }).animate = function (
        this: Element,
        kf: Keyframe[],
        opts: KeyframeAnimationOptions,
      ) {
        animCalls.push({ el: this, kf, opts })
        return {
          cancel() {},
          pause() {},
          play() {},
          finish() {},
          playState: 'running',
          effect: { getTiming: () => ({ iterations: opts.iterations ?? 1 }) },
        } as unknown as Animation
      }

      for (const lowMotion of [false, true]) {
        const a = makeAlert({
          anim: { in: 'none', out: 'none', text: 'none', in_ms: 0, out_ms: 800, text_delay_ms: 0 },
        })
        const built = buildDesignAlert(a, { lowMotion })
        built.start()
        animCalls.length = 0
        const ms = built.exit()
        const card = built.host.shadowRoot!.querySelector<HTMLElement>('.fa')!
        expect(ms, `lowMotion=${lowMotion}`).toBe(0)
        expect(card.style.opacity, `lowMotion=${lowMotion}`).toBe('0')
        expect(
          animCalls.filter((c) => c.el === card),
          `lowMotion=${lowMotion}`,
        ).toHaveLength(0)
        built.destroy()
      }
    })

    it('C7: lifts paint containment on .fc-w-alerts only for alerts without custom CSS/code, clipped at canvas', () => {
      const ovCss = readFileSync(`${process.cwd()}/src/styles/overlay.css`, 'utf8')
      expect(ovCss).toMatch(/\.fc-ov\s+\.fc-w-alerts\s*\{[^}]*contain:\s*layout paint/)
      expect(ovCss).toMatch(
        /\.fc-ov\s+\.fc-w-alerts\.fc-alerts-unclipped\s*\{[^}]*contain:\s*layout\s*(?:;|\})/,
      )
      expect(ovCss).toMatch(/\.fc-ov\s+\.fc-ov-canvas\s*\{[^}]*overflow:\s*hidden/)
      expect(ovCss).toMatch(/\.fc-ov\s+\.fc-ov-canvas\s*\{[^}]*contain:\s*layout paint/)

      vi.useFakeTimers()
      const root = document.createElement('div')
      document.body.append(root)
      const rt = createOverlay(root, { send: () => undefined, audio: false })
      rt.apply(snapshot())
      const w = root.querySelector<HTMLElement>('.fc-w-alerts')!
      expect(w.classList.contains('fc-alerts-unclipped')).toBe(false)

      // Built-in alert with no custom CSS/code lifts paint containment while active
      const plain = {
        ...(previewAlert(sparkBuddy, 'follow') as RenderedAlert),
        alert_id: 'c7-plain',
        duration_ms: 2000,
      }
      rt.apply(frame('alert', plain))
      expect(w.classList.contains('fc-alerts-unclipped')).toBe(true)

      vi.advanceTimersByTime(2100)
      expect(w.classList.contains('fc-alerts-unclipped')).toBe(false)

      // Design with custom look.css keeps paint containment enforced
      const withCss = structuredClone(plain)
      withCss.alert_id = 'c7-css'
      withCss.design!.look.css = '.fa-title{color:red}'
      rt.apply(frame('alert', withCss))
      expect(w.classList.contains('fc-alerts-unclipped')).toBe(false)
      vi.advanceTimersByTime(2100)

      // Classic alert with rule css keeps paint containment enforced
      const classicCss = makeClassicAlert('c7-classic-css', {
        css: '.al-title{color:red}',
        duration_ms: 2000,
      })
      rt.apply(frame('alert', classicCss))
      expect(w.classList.contains('fc-alerts-unclipped')).toBe(false)
      vi.advanceTimersByTime(2500)

      // Classic alert with custom sandbox HTML/JS keeps paint containment enforced
      const customHtml = makeClassicAlert('c7-custom-code', {
        custom: { html: '<div>hi</div>', css: '', fields: {}, vars: {} },
        duration_ms: 2000,
      })
      rt.apply(frame('alert', customHtml))
      expect(w.classList.contains('fc-alerts-unclipped')).toBe(false)

      rt.destroy()
    })
  })

  describe('F1-F4 final round checks', () => {
    const realAnimate = Element.prototype.animate
    afterEach(() => {
      vi.useRealTimers()
      ;(Element.prototype as unknown as { animate: unknown }).animate = realAnimate
    })

    it('F1: normal alerts without custom CSS use .fa-ol copy at outline > 0 (width rule outline/2), none at outline 0, and preserve neon/flow/rgb/shine', () => {
      const alertCss = readFileSync(`${process.cwd()}/src/styles/design-alert.css`, 'utf8')
      expect(alertCss).toMatch(
        /\.fa\[data-ol-copy='1'\]\s+\.fa-title,\s*\.fa\[data-ol-copy='1'\]\s+\.fa-body/,
      )
      expect(alertCss).toMatch(
        /\.fa\[data-ol-copy='1'\]\s+\.fa-title-ol[^{]*\{[^}]*--r:\s*calc\(\s*var\(--ol\)\s*\*\s*0\.5/,
      )

      const a3 = makeAlert({ outline: 3, shadow: 'soft', css: '' })
      const b3 = buildDesignAlert(a3, { lowMotion: false })
      const sr3 = b3.host.shadowRoot!
      const c3 = sr3.querySelector<HTMLElement>('.fa')!
      const olLayer = sr3.querySelector<HTMLElement>('.fa-ol')
      expect(c3.dataset.ol).toBe('1')
      expect(c3.dataset.olCopy).toBe('1')
      expect(olLayer).not.toBeNull()
      expect(olLayer!.getAttribute('aria-hidden')).toBe('true')
      expect(sr3.querySelectorAll('.fa-title-ol .ch-ol').length).toBe(
        sr3.querySelectorAll('.fa-title .ch').length,
      )
      expect(c3.style.getPropertyValue('--sh')).toBe('none')
      expect(c3.style.getPropertyValue('--g-sh')).toContain('14px')
      b3.destroy()

      const a0 = makeAlert({ outline: 0, shadow: 'soft', css: '' })
      const b0 = buildDesignAlert(a0, { lowMotion: false })
      const sr0 = b0.host.shadowRoot!
      expect(sr0.querySelector('.fa-ol')).toBeNull()
      expect(sr0.querySelector<HTMLElement>('.fa')!.dataset.ol).toBeUndefined()
      expect(sr0.querySelector<HTMLElement>('.fa')!.dataset.olCopy).toBeUndefined()
      expect(sr0.querySelector<HTMLElement>('.fa')!.style.getPropertyValue('--sh')).toContain(
        '14px',
      )
      b0.destroy()

      // neon, flow, rgb, shine keep animating real .ch and mirror transform/opacity onto .ch-ol
      const animCalls: { el: Element; kf: Keyframe[] }[] = []
      ;(Element.prototype as unknown as { animate: unknown }).animate = function (
        this: Element,
        kf: Keyframe[],
        opts: KeyframeAnimationOptions,
      ) {
        animCalls.push({ el: this, kf })
        return {
          cancel() {},
          pause() {},
          play() {},
          finish() {},
          playState: 'running',
          effect: {
            getTiming: () => ({ iterations: opts.iterations ?? 1 }),
            getKeyframes: () => kf,
            target: this,
          },
        } as unknown as Animation
      }
      for (const effect of ['neon', 'flow', 'rgb', 'shine'] as const) {
        animCalls.length = 0
        const ae = makeAlert({
          outline: 3,
          anim: {
            in: 'fade',
            out: 'fade',
            text: effect,
            in_ms: 400,
            out_ms: 400,
            text_delay_ms: 0,
          },
        })
        const be = buildDesignAlert(ae, { lowMotion: false })
        be.start()
        const sr = be.host.shadowRoot!
        expect(sr.querySelector('.fa-ol'), effect).not.toBeNull()
        const chars = Array.from(sr.querySelectorAll<HTMLElement>('.fa-title .ch'))
        const olChars = Array.from(sr.querySelectorAll<HTMLElement>('.fa-title-ol .ch-ol'))
        expect(olChars.length, effect).toBe(chars.length)
        if (effect === 'flow') {
          expect(chars[0]!.style.backgroundImage).toContain('linear-gradient')
          expect(olChars[0]!.style.backgroundImage).toBe('')
        } else {
          const chCalls = animCalls.filter((c) => chars.includes(c.el as HTMLElement))
          expect(chCalls.length, effect).toBeGreaterThan(0)
        }
        be.destroy()
      }
    })

    it('F2: custom CSS/code disables .fa-ol copy on both normal and character alerts, keeping 4.2.0 stroke on normal and direct text-shadow on character', () => {
      // Normal alert with custom CSS changing font-size and position: NO .fa-ol copy, 4.2.0 stroke kept
      const normCss = makeAlert({
        outline: 4,
        shadow: 'hard',
        css: '.fa-title{font-size:68px;position:relative;top:18px;}',
      })
      const bn = buildDesignAlert(normCss, { lowMotion: true })
      const srN = bn.host.shadowRoot!
      const cN = srN.querySelector<HTMLElement>('.fa')!
      expect(srN.querySelector('.fa-ol')).toBeNull()
      expect(cN.dataset.olCopy).toBeUndefined()
      expect(cN.style.getPropertyValue('--sh')).toContain('3px 3px 0')
      expect(cN.style.getPropertyValue('--g-sh')).toBe('')
      bn.destroy()

      // Character alert with custom CSS changing font-size and position: NO .fa-ol copy, direct text-shadow on real words
      const charBase = previewAlert(sparkBuddy, 'follow') as RenderedAlert
      const charCss = structuredClone(charBase)
      charCss.design!.look.outline = 4
      charCss.design!.look.shadow = 'soft'
      charCss.design!.look.css = '.fa-title{font-size:68px;position:relative;top:18px;}'
      const bc = buildDesignAlert(charCss, { lowMotion: true })
      const srC = bc.host.shadowRoot!
      const cC = srC.querySelector<HTMLElement>('.fa')!
      expect(srC.querySelector('.fa-ol')).toBeNull()
      expect(cC.dataset.ol).toBe('1')
      expect(cC.dataset.olCopy).toBeUndefined()
      expect(cC.style.getPropertyValue('--sh')).toBe('none')
      expect(cC.style.getPropertyValue('--g-sh')).toContain('14px')
      bc.destroy()

      const alertCss = readFileSync(`${process.cwd()}/src/styles/design-alert.css`, 'utf8')
      expect(alertCss).toMatch(
        /\.fa\[data-g\]\[data-ol='1'\]:not\(\[data-ol-copy='1'\]\)\s+\.fa-title/,
      )

      // Store packs paper-cut-spring and liquid-chrome have custom CSS: zero .fa-ol copy, 4.2.0 stroke/shadow
      for (const packDesign of [paperCutSpringAlert, liquidChromeLandscape]) {
        const pa = previewAlert(packDesign, 'follow') as RenderedAlert
        const bp = buildDesignAlert(pa, { lowMotion: true })
        const srP = bp.host.shadowRoot!
        const cP = srP.querySelector<HTMLElement>('.fa')!
        expect(srP.querySelector('.fa-ol'), packDesign.id).toBeNull()
        expect(cP.dataset.olCopy, packDesign.id).toBeUndefined()
        expect(cP.style.getPropertyValue('--sh'), packDesign.id).not.toBe('none')
        bp.destroy()
      }
    })

    it('F3: stream leaves preview scale variable absent so outline radius stays outline/2', () => {
      const alertCss = readFileSync(`${process.cwd()}/src/styles/design-alert.css`, 'utf8')
      expect(alertCss).toContain('--fc-preview-scale')
      const a = makeAlert({ outline: 3 })
      const b = buildDesignAlert(a, { lowMotion: true })
      expect(b.host.style.getPropertyValue('--fc-preview-scale')).toBe('')
      b.destroy()
    })

    it('F4: renderer honors entrance none + text delay for both character and normal alerts', () => {
      const animCalls: { el: Element; kf: Keyframe[]; opts: KeyframeAnimationOptions }[] = []
      ;(Element.prototype as unknown as { animate: unknown }).animate = function (
        this: Element,
        kf: Keyframe[],
        opts: KeyframeAnimationOptions,
      ) {
        animCalls.push({ el: this, kf, opts })
        return {
          cancel() {},
          pause() {},
          play() {},
          finish() {},
          playState: 'running',
          effect: {
            getTiming: () => ({ iterations: opts.iterations ?? 1 }),
            getKeyframes: () => kf,
            target: this,
          },
        } as unknown as Animation
      }

      // Normal alert with in='none', stale in_ms=650, text_delay_ms=500 -> text delays exactly 500ms (not 227.5+500)
      const norm = makeAlert({
        anim: {
          in: 'none',
          out: 'none',
          text: 'none',
          in_ms: 650,
          out_ms: 450,
          text_delay_ms: 500,
        },
      })
      const bn = buildDesignAlert(norm, { lowMotion: false })
      bn.start()
      const srN = bn.host.shadowRoot!
      const titleN = srN.querySelector('.fa-title')!
      const titleAnimN = animCalls.find((c) => c.el === titleN)
      expect(titleAnimN?.opts.delay).toBe(500)
      expect(bn.exit()).toBe(0)
      bn.destroy()

      // Character alert with in='none', stale in_ms=650, text_delay_ms=760 -> --td=760ms and exit()=0 when out='none'
      animCalls.length = 0
      const charA = structuredClone(previewAlert(sparkBuddy, 'follow') as RenderedAlert)
      charA.design!.look.anim = {
        in: 'none',
        out: 'none',
        text: 'none',
        in_ms: 650,
        out_ms: 360,
        text_delay_ms: 760,
      }
      const bc = buildDesignAlert(charA, { lowMotion: false })
      bc.start()
      const srC = bc.host.shadowRoot!
      const cardC = srC.querySelector<HTMLElement>('.fa')!
      expect(cardC.style.getPropertyValue('--td')).toBe('760ms')
      const titleC = srC.querySelector('.fa-title')!
      const titleAnimC = animCalls.find((c) => c.el === titleC)
      expect(titleAnimC?.opts.delay).toBe(760)
      expect(bc.exit()).toBe(0)
      bc.destroy()

      // Normal alert with 1.1 entrance ('slam'), text='none', text_delay_ms=900 still delays words
      animCalls.length = 0
      const slamDelay = makeAlert({
        anim: {
          in: 'slam',
          out: 'fade',
          text: 'none',
          in_ms: 600,
          out_ms: 400,
          text_delay_ms: 900,
        },
      })
      const bs = buildDesignAlert(slamDelay, { lowMotion: false })
      bs.start()
      const titleS = bs.host.shadowRoot!.querySelector('.fa-title')!
      const titleAnimS = animCalls.find((c) => c.el === titleS)
      expect(titleAnimS?.opts.delay).toBeGreaterThanOrEqual(900)
      bs.destroy()
    })

    it('RTL viewer name and mixed RTL+LTR headline preserve LTR word and letter order', () => {
      const a = makeAlert({ title: '{name} just followed!' })
      a.title = 'محمد_عبدالرحمن just followed!'
      a.design!.title_parts = [
        { text: 'محمد_عبدالرحمن', hl: true },
        { text: ' just followed!', hl: false },
      ]
      const b = buildDesignAlert(a, { lowMotion: true })
      const title = b.host.shadowRoot!.querySelector<HTMLElement>('.fa-title')!
      expect(title.dir).toBe('ltr')
      for (const w of Array.from(title.querySelectorAll<HTMLElement>('.w'))) {
        expect(w.dir).toBe('auto')
      }
      b.destroy()

      // Direct mixed headline without {name} resolves base dir rtl and wraps opposite-dir LTR run
      const mixed = makeAlert({ title: 'محمد_عبدالرحمن just followed!' })
      mixed.title = 'محمد_عبدالرحمن just followed!'
      mixed.design!.title_parts = [{ text: 'محمد_عبدالرحمن just followed!', hl: false }]
      const bm = buildDesignAlert(mixed, { lowMotion: true })
      const titleM = bm.host.shadowRoot!.querySelector<HTMLElement>('.fa-title')!
      expect(titleM.dir).toBe('rtl')
      const ltrRun = titleM.querySelector<HTMLElement>('span[dir="ltr"]')
      expect(ltrRun).not.toBeNull()
      expect(ltrRun!.textContent).toBe('just followed!')
      bm.destroy()

      // Hindi and Chinese headlines with an Arabic viewer name stay LTR
      for (const [template, rendered] of [
        ['{name} ने फॉलो किया!', 'محمد ने फॉलो किया!'],
        ['{name} 刚刚关注了!', 'محمد 刚刚关注了!'],
      ] as const) {
        const hiOrZh = makeAlert({ title: template })
        hiOrZh.title = rendered
        hiOrZh.design!.title_parts = [
          { text: 'محمد', hl: true },
          { text: rendered.slice('محمد'.length), hl: false },
        ]
        const bh = buildDesignAlert(hiOrZh, { lowMotion: true })
        expect(bh.host.shadowRoot!.querySelector<HTMLElement>('.fa-title')!.dir).toBe('ltr')
        bh.destroy()
      }

      // Standalone Arabic, Hebrew, and emoji-only headlines resolve rtl, rtl, auto
      for (const [text, expected] of [
        ['مرحبا بالمتابع الجديد', 'rtl'],
        ['שלום לעוקב החדש', 'rtl'],
        ['🎉🔥 123', 'auto'],
      ] as const) {
        const standalone = makeAlert({ title: text })
        standalone.title = text
        standalone.design!.title_parts = [{ text, hl: false }]
        const bs = buildDesignAlert(standalone, { lowMotion: true })
        expect(bs.host.shadowRoot!.querySelector<HTMLElement>('.fa-title')!.dir).toBe(expected)
        bs.destroy()
      }
    })
  })

  describe('G1-G2 cut letters & outline opacity sync', () => {
    const realAnimate = Element.prototype.animate
    afterEach(() => {
      vi.useRealTimers()
      ;(Element.prototype as unknown as { animate: unknown }).animate = realAnimate
    })

    it('G1: .ch/.ch-ol and non-custom .fa-body/.fa-body-ol have symmetric padding+negative margin room, halo::after inherits padding, and wrap-name adjusts max-width', () => {
      const alertCss = readFileSync(`${process.cwd()}/src/styles/design-alert.css`, 'utf8')
      expect(alertCss).toMatch(
        /\.ch,\s*\.ch-ol\s*\{[^}]*padding:\s*var\(--ch-py[^}]*margin:\s*calc\(var\(--ch-py\)\s*\*\s*-1\)/s,
      )
      expect(alertCss).toMatch(/\.ch\.fa-halo::after\s*\{[^}]*padding:\s*inherit/s)
      expect(alertCss).toMatch(
        /\.fa-title\[data-wrap-name='1'\]\s+\.ch[^{]*\{[^}]*max-width:\s*calc\(100%\s*\+\s*var\(--ch-px/s,
      )
      expect(alertCss).toMatch(
        /\.fa:not\(\[data-custom='1'\]\)\s+\.fa-body[^{]*\{[^}]*padding:\s*var\(--body-py/s,
      )

      // Store packs paper-cut-spring and liquid-chrome have custom CSS: zero .fa-ol copy and custom flag
      for (const packDesign of [paperCutSpringAlert, liquidChromeLandscape]) {
        const pa = previewAlert(packDesign, 'follow') as RenderedAlert
        const bp = buildDesignAlert(pa, { lowMotion: true })
        expect(
          bp.host.shadowRoot!.querySelector<HTMLElement>('.fa')!.dataset.custom,
          packDesign.id,
        ).toBe('1')
        bp.destroy()
      }
    })

    it('G1: stretch sets padding-aware transformOrigin on both .ch and .ch-ol', () => {
      ;(Element.prototype as unknown as { animate: unknown }).animate = function (
        this: Element,
        kf: Keyframe[],
        opts: KeyframeAnimationOptions,
      ) {
        return {
          cancel() {},
          pause() {},
          play() {},
          finish() {},
          playState: 'running',
          effect: {
            getTiming: () => ({ iterations: opts.iterations ?? 1 }),
            getKeyframes: () => kf,
            target: this,
          },
        } as unknown as Animation
      }
      const a = makeAlert({
        outline: 3,
        anim: {
          in: 'none',
          out: 'none',
          text: 'stretch',
          in_ms: 0,
          out_ms: 400,
          text_delay_ms: 0,
        },
      })
      const b = buildDesignAlert(a, { lowMotion: false })
      b.start()
      const sr = b.host.shadowRoot!
      const ch = sr.querySelector<HTMLElement>('.fa-title .ch')!
      const chOl = sr.querySelector<HTMLElement>('.fa-title-ol .ch-ol')!
      expect(ch.style.transformOrigin).toContain('--ch-px')
      expect(chOl.style.transformOrigin).toBe(ch.style.transformOrigin)
      b.destroy()
    })

    it('G2(a): outline copy opacity never leads or shows through semi-opaque letter fill across all text effects, l-in, and body fade', () => {
      const gfxCss = readFileSync(`${process.cwd()}/src/styles/design-graphics.css`, 'utf8')
      expect(gfxCss).toContain('@keyframes l-in-ol')
      expect(gfxCss).toContain('@keyframes l-in-pop-ol')
      expect(gfxCss).toContain('@keyframes l-in-s4-ol')

      const alertCss = readFileSync(`${process.cwd()}/src/styles/design-alert.css`, 'utf8')
      expect(alertCss).toMatch(/\.fa\[data-ol-copy='1'\]\s+\.fa-body\s*\{[^}]*opacity:\s*1/s)

      // Helper to sample opacity at normalized time t in [0,1] from Keyframe[]
      const sampleOpacity = (kfs: Keyframe[], t: number): number => {
        const frames = kfs
          .map((k, idx) => ({
            o: typeof k.offset === 'number' ? k.offset : idx / Math.max(1, kfs.length - 1),
            op: typeof k.opacity === 'number' ? k.opacity : undefined,
            easing: k.easing,
          }))
          .filter(
            (f): f is { o: number; op: number; easing: string | undefined } => f.op !== undefined,
          )
          .sort((a, b) => a.o - b.o)
        if (frames.length === 0) return 1
        if (t <= frames[0]!.o) return frames[0]!.op
        if (t >= frames[frames.length - 1]!.o) return frames[frames.length - 1]!.op
        for (let i = 0; i < frames.length - 1; i++) {
          const a = frames[i]!
          const b = frames[i + 1]!
          if (t >= a.o && t <= b.o) {
            if (a.o === b.o) return b.op
            if (a.easing === 'steps(1, end)') return t < b.o ? a.op : b.op
            const u = (t - a.o) / (b.o - a.o)
            return a.op + (b.op - a.op) * u
          }
        }
        return 1
      }

      const animCalls: { el: Element; kf: Keyframe[]; opts: KeyframeAnimationOptions }[] = []
      ;(Element.prototype as unknown as { animate: unknown }).animate = function (
        this: Element,
        kf: Keyframe[],
        opts: KeyframeAnimationOptions,
      ) {
        animCalls.push({ el: this, kf, opts })
        return {
          cancel() {},
          pause() {},
          play() {},
          finish() {},
          playState: 'running',
          effect: {
            getTiming: () => ({ iterations: opts.iterations ?? 1 }),
            getKeyframes: () => kf,
            target: this,
          },
        } as unknown as Animation
      }

      const effects = [
        'fade_up',
        'zoom_in',
        'flip_in',
        'slide_in',
        'word_rise',
        'cascade',
        'pop_wave',
        'neon',
        'rgb',
        'stretch',
        'spin',
        'liquid',
        'bounce',
        'pop',
      ] as const
      for (const textAnim of effects) {
        animCalls.length = 0
        const a = makeAlert({
          outline: 3,
          anim: {
            in: 'fade',
            out: 'fade',
            text: textAnim,
            in_ms: 400,
            out_ms: 400,
            text_delay_ms: 0,
          },
        })
        const b = buildDesignAlert(a, { lowMotion: false })
        b.start()
        const sr = b.host.shadowRoot!
        const firstCh = sr.querySelector<HTMLElement>('.fa-title .ch')!
        const firstOl = sr.querySelector<HTMLElement>('.fa-title-ol .ch-ol')!
        const chAnim = animCalls.find((c) => c.el === firstCh)
        const olAnim = animCalls.find((c) => c.el === firstOl)
        expect(chAnim, `${textAnim}: .ch should animate`).toBeDefined()
        expect(olAnim, `${textAnim}: .ch-ol should animate`).toBeDefined()

        for (let step = 0; step <= 40; step++) {
          const t = step / 40
          const opCh = sampleOpacity(chAnim!.kf, t)
          const opOl = sampleOpacity(olAnim!.kf, t)
          expect(
            opOl > 0.001 && opCh < 0.999,
            `${textAnim} at t=${t}: outline opacity (${opOl.toFixed(3)}) showed through semi-opaque letter (${opCh.toFixed(3)})`,
          ).toBe(false)
        }

        // Also check .fa-title vs .fa-ol fade
        const titleEl = sr.querySelector('.fa-title')!
        const olEl = sr.querySelector('.fa-ol')!
        const tAnim = animCalls.find((c) => c.el === titleEl)
        const oAnim = animCalls.find((c) => c.el === olEl)
        if (tAnim && oAnim) {
          for (let step = 0; step <= 20; step++) {
            const t = step / 20
            const opT = sampleOpacity(tAnim.kf, t)
            const opO = sampleOpacity(oAnim.kf, t)
            expect(
              opO > 0.001 && opT < 0.999,
              `${textAnim} title/fa-ol at t=${t}: fa-ol (${opO.toFixed(3)}) showed through title (${opT.toFixed(3)})`,
            ).toBe(false)
          }
        }
        b.destroy()
      }
    })

    it('G2(a)+CR: handles browser string getKeyframes() opacities, syncs decode cleanup to outline, and hides stage on out=none exit', () => {
      ;(Element.prototype as unknown as { animate: unknown }).animate = function (
        this: Element,
        kf: Keyframe[],
        opts: KeyframeAnimationOptions,
      ) {
        // Real browsers serialize Keyframe opacity to strings in getKeyframes()
        const serialized = kf.map((k, idx) => ({
          ...k,
          offset: typeof k.offset === 'number' ? k.offset : idx / Math.max(1, kf.length - 1),
          ...(k.opacity !== undefined ? { opacity: String(k.opacity) } : {}),
        }))
        return {
          cancel() {},
          pause() {},
          play() {},
          finish() {},
          playState: 'running',
          effect: {
            getTiming: () => ({ iterations: opts.iterations ?? 1 }),
            getKeyframes: () => serialized,
            target: this,
          },
        } as unknown as Animation & { __kf?: Keyframe[] }
      }

      const animCalls: Array<{ el: Element; kf: Keyframe[] }> = []
      const orig = Element.prototype.animate
      ;(Element.prototype as unknown as { animate: unknown }).animate = function (
        this: Element,
        kf: Keyframe[],
        opts: KeyframeAnimationOptions,
      ) {
        animCalls.push({ el: this, kf })
        return (orig as (kf: Keyframe[], opts: KeyframeAnimationOptions) => Animation).call(
          this,
          kf,
          opts,
        )
      }

      vi.useFakeTimers()
      const a = makeAlert({
        outline: 3,
        anim: {
          in: 'none',
          out: 'none',
          text: 'pop_wave',
          in_ms: 0,
          out_ms: 0,
          text_delay_ms: 0,
        },
      })
      const b = buildDesignAlert(a, { lowMotion: false })
      b.start()
      const sr = b.host.shadowRoot!
      const ol0 = sr.querySelector<HTMLElement>('.fa-title-ol .ch-ol')!
      const olAnim = animCalls.find((c) => c.el === ol0)
      expect(olAnim).toBeDefined()
      // Stringified "0" at offset 0 and "1" at offset 0.15 -> outline must hold 0 at solidO=0.15 then fade to 1
      const atSolid = olAnim!.kf.find((k) => Math.abs((k.offset ?? -1) - 0.15) < 1e-4)
      expect(atSolid?.opacity).toBe(0)
      b.destroy()

      // decode cleanup sync + out=none hides stage under reduced motion
      const dec = buildDesignAlert(
        makeAlert({
          outline: 3,
          anim: {
            in: 'fade',
            out: 'none',
            text: 'decode',
            in_ms: 200,
            out_ms: 0,
            text_delay_ms: 0,
          },
        }),
        { lowMotion: false },
      )
      dec.start()
      vi.advanceTimersByTime(60)
      const dsr = dec.host.shadowRoot!
      const firstCh = dsr.querySelector<HTMLElement>('.fa-title .ch')!
      const firstOl = dsr.querySelector<HTMLElement>('.fa-title-ol .ch-ol')!
      firstCh.textContent = '#'
      firstOl.textContent = '#'
      dec.exit()
      expect(firstOl.textContent).toBe(firstCh.textContent)
      expect(dsr.querySelector<HTMLElement>('.fa-stage')!.style.opacity).toBe('0')
      dec.destroy()
    })
  })
})
