// Long-form pages (comparisons, guides, the Linux page) are written as data, so their copy
// sits in one reviewable place and the same strings feed the page and its JSON-LD.

export interface DocTable {
  caption: string
  /** Column names; the first is the row label. */
  head: string[]
  rows: string[][]
}

export interface DocSection {
  id: string
  title: string
  paras?: string[]
  table?: DocTable
  steps?: { t: string; d: string }[]
  bullets?: string[]
  /** Paragraphs after the table, steps or bullets. */
  after?: string[]
  /** A short "good to know" box at the end of the section. */
  note?: string
}

export interface DocLink {
  href: string
  label: string
  text: string
}

export interface DocPage {
  h1: string
  lede: string
  /** "Checked on 5 December 2026": shown under the lede on pages that quote other products. */
  checked?: string
  sections: DocSection[]
  faq: { q: string; a: string }[]
  related: DocLink[]
  cta: { title: string; text: string; secondary?: { href: string; label: string } }
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * A tiny, safe markup for the copy: `[text](/path/)` for links, `code` for code and **bold**. Everything
 * else is escaped, so the data can never inject HTML.
 */
export function md(s: string): string {
  return escape(s)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" rel="noopener">$1</a>')
    .replace(/\[([^\]]+)\]\((\/[^)\s]*)\)/g, '<a href="$2">$1</a>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
}

/** Plain text of a marked-up string, for JSON-LD. */
export function plain(s: string): string {
  return s
    .replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
}
