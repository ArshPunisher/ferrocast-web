import { useEffect, useRef, useState } from 'react'

/** One entry per line: trimmed, blank lines dropped. */
export const parseLines = (raw: string, max = Infinity): string[] =>
  raw
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, max)

/** Comma separated: trimmed, empty pieces dropped. */
export const parseCommas = (raw: string, max = Infinity): string[] =>
  raw
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, max)

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

/**
 * A list edited as raw text. The field shows exactly what was typed (a trailing comma, an
 * Enter, a space inside a phrase), the list is parsed from it on every change, and the text
 * is tidied when the field loses focus. If the list changes from outside (a reload, a save),
 * the text follows it.
 */
export function useListText(
  list: string[],
  parse: (raw: string) => string[],
  join: string,
  onList: (next: string[]) => void,
) {
  const [text, setText] = useState(() => list.join(join))
  const textRef = useRef(text)
  textRef.current = text
  const parseRef = useRef(parse)
  parseRef.current = parse
  useEffect(() => {
    if (!same(parseRef.current(textRef.current), list)) setText(list.join(join))
  }, [list, join])
  return {
    value: text,
    onChange: (raw: string) => {
      setText(raw)
      onList(parse(raw))
    },
    onBlur: () => setText(list.join(join)),
  }
}
