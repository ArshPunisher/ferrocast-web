import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MAX_CSS, canonicalizeCss, checkAndCanonicalizeCss, checkCss } from '../src/css-check'

// Same cases, byte-identical file, as the engine's `crates/core/tests/fixtures/css-canon-parity.json`
// (run by `css_canonicalization_matches_the_shared_parity_corpus` in `layer.rs`) and the sandbox
// bootstrap test in `apps/overlays`. Change all copies together.
interface Case {
  name: string
  css: string
  canon: string | null
}
const corpus = JSON.parse(
  readFileSync(new URL('./fixtures/css-canon-parity.json', import.meta.url), 'utf8'),
) as Case[]

describe('css canonicalization parity corpus (engine, web, bootstrap)', () => {
  it('has enough cases', () => {
    expect(corpus.length).toBeGreaterThan(50)
  })

  for (const c of corpus) {
    it(c.name, () => {
      const res = checkAndCanonicalizeCss('css', c.css)
      if (c.canon === null) {
        expect(res.error).not.toBeNull()
        expect(res.css).toBeNull()
        return
      }
      expect(res).toEqual({ css: c.canon, error: null })
      // Stable: canonical CSS canonicalizes to itself.
      expect(checkAndCanonicalizeCss('css', c.canon)).toEqual({ css: c.canon, error: null })
    })
  }
})

describe('canonical CSS is a fixed point', () => {
  it('canonicalizing accepted CSS twice changes nothing, and the carriage-return case is stable', () => {
    for (const c of corpus.filter((x) => x.canon !== null)) {
      expect(canonicalizeCss(c.canon!), c.name).toBe(c.canon)
    }
    const once = canonicalizeCss('a{x:\\5c 5c d }')
    expect(canonicalizeCss(once)).toBe(once)
    expect(once).not.toContain('\r')
  })

  it('counts code points, not UTF-16 units, against the 20,000 cap', () => {
    const astral = `a{content:"${'\u{1F600}'.repeat(19_000)}"}`
    expect(astral.length).toBeGreaterThan(MAX_CSS)
    expect(checkCss('css', astral)).toBeNull()
    expect(checkCss('css', `a{content:"${'x'.repeat(MAX_CSS)}"}`)).toMatch(/up to 20000 characters/)
  })
})

describe('css strings, url quotes and comments', () => {
  it('keeps newline, quotes and backslash in strings as hex escapes', () => {
    expect(canonicalizeCss('.fa-text::before{content:"L\\A I\\A V\\A E"}')).toBe(
      '.fa-text::before{content:"L\\A I\\A V\\A E"}',
    )
    expect(canonicalizeCss('a{content:"\\""}')).toBe('a{content:"\\22 "}')
    expect(canonicalizeCss('a{content:"\\\\"}')).toBe('a{content:"\\5C "}')
    expect(canonicalizeCss("a{content:'\\''}")).toBe("a{content:'\\27 '}")
    expect(canonicalizeCss('.fa-text::before{content:"PLAY \\25B6\\00a0\\00a0SP 00:00:12"}')).toBe(
      '.fa-text::before{content:"PLAY ▶  SP 00:00:12"}',
    )
    // Outside a string, escapes decode fully.
    expect(canonicalizeCss('a\\2d b{c\\6flor:red}')).toBe('a-b{color:red}')
  })

  it('refuses escapes that close a string early and hide a comment, and caps the canonical length', () => {
    expect(
      checkCss('css', 'a{x:"\\22 \\5C 2f\\5C 2a ";background:url(https://evil.test/p);y:"*/"}'),
    ).not.toBeNull()
    // Escaping quotes makes the stored text longer than the input; it is capped too.
    const long = `a{content:"${'\\"'.repeat(MAX_CSS / 2 - 10)}"}`
    expect(Array.from(long).length).toBeLessThanOrEqual(MAX_CSS)
    expect(checkCss('css', long)).toMatch(/up to 20000 characters/)
  })

  it('strips at most one quote before data:image/', () => {
    for (const bad of [
      `a{background:url('"data:image/x')}`,
      `a{background:url("'data:image/../../api/v1/x")}`,
      'a{background:url(""data:image/x")}',
    ]) {
      expect(checkCss('css', bad), bad).not.toBeNull()
    }
    for (const ok of [
      'a{background:url("data:image/png;base64,AA")}',
      "a{background:url('data:image/png;base64,AA')}",
      'a{background:url( data:image/png;base64,AA )}',
    ]) {
      expect(checkCss('css', ok), ok).toBeNull()
    }
  })

  it('turns a comment into a space only between tokens and still refuses split words', () => {
    expect(canonicalizeCss('a/**/b{x:y}')).toBe('a b{x:y}')
    expect(canonicalizeCss('a/**/:hover{x:y}')).toBe('a:hover{x:y}')
    for (const bad of [
      'a{background:u/**/rl(https://x.test/a.png)}',
      'a{background:image/**/-set(x 1x)}',
      'a{background:image("x.png")}',
    ]) {
      expect(checkCss('css', bad), bad).not.toBeNull()
    }
  })
})
