import { describe, expect, it } from 'vitest'
import { checkAndCanonicalizeCss } from '@ferrocast/api/design'

// jsdom parses `<style>` with a CSS Syntax 3 tokenizer, so a string with a raw newline or quote
// (a "bad string") empties its rule and swallows the rule after it, as Chrome does. The canonical
// CSS must parse to the same declarations as the CSS the author wrote.
function parse(css: string): { selector: string; decls: Record<string, string> }[] {
  const style = document.createElement('style')
  document.head.appendChild(style)
  style.textContent = css
  const rules = Array.from(style.sheet?.cssRules ?? []).map((r) => {
    const rule = r as CSSStyleRule
    const decls: Record<string, string> = {}
    for (const name of Array.from(rule.style)) decls[name] = rule.style.getPropertyValue(name)
    return { selector: rule.selectorText, decls }
  })
  style.remove()
  return rules
}

describe('canonical custom CSS parses like the original CSS', () => {
  const sentinel = '.after{color:red}'
  for (const [name, css] of [
    ['neon-kanban stacked letters', '.fa-text::before{content:"L\\A I\\A V\\A E"}'],
    ['rewind-vhs play glyph', '.fa-text::before{content:"PLAY \\25B6\\00a0\\00a0SP 00:00:12"}'],
    ['escaped double quote', 'a::before{content:"\\""}'],
    ['escaped backslash', 'a::before{content:"\\\\"}'],
    ['escaped single quote', "a::before{content:'\\''}"],
    ['quote and newline escapes together', 'a::before{content:"say \\22 hi\\22 \\A bye"}'],
  ] as const) {
    it(name, () => {
      const checked = checkAndCanonicalizeCss('css', css)
      expect(checked.error).toBeNull()
      const original = parse(css + sentinel)
      const canonical = parse(checked.css + sentinel)
      expect(canonical).toEqual(original)
      // The rule that follows is not swallowed, and the string declaration survives.
      expect(canonical).toHaveLength(2)
      expect(canonical[1]!.decls).toEqual({ color: 'red' })
      expect(canonical[0]!.decls.content).toBeTruthy()
    })
  }

  it('shows why: the old canonical form (raw newline in the string) swallows the next rule', () => {
    const broken = parse('.a::before{content:"L\nI\nV\nE"}' + '.after{color:red}')
    expect(broken.some((r) => r.selector === '.after')).toBe(false)
  })
})
