import { afterEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import {
  button,
  click,
  field,
  mountDemo,
  pageText,
  type,
  waitFor,
  type Mounted,
} from '../lib/test-harness'
import { Import } from './Import'

let m: Mounted | null = null
afterEach(async () => {
  await m?.unmount()
  m = null
})

const shown = (host: HTMLElement) =>
  [...host.querySelectorAll('[role=alert]')].map((a) => a.textContent).join(' ')

const FAIL = { status: 422, code: 'bad_file', message: 'That file isn’t one Ferrocast can read.' }

const pickFile = async (host: HTMLElement, label: string, file: File) => {
  const l = [...host.querySelectorAll('label')].find((x) => x.textContent?.startsWith(label))!
  const input = document.getElementById(l.getAttribute('for')!) as HTMLInputElement
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  return input
}

describe('Import: a failure does not outlive the inputs that caused it', () => {
  it('changing the platform or the file clears the old error', async () => {
    m = await mountDemo(<Import source="streamlabs" demo />)
    await waitFor(() => /Points export/.test(pageText()), 'form')
    await pickFile(m.host, 'Points export', new File(['Name,Points\na,1'], 'p.csv'))
    m.engine.addFault({ path: '/api/v1/import/streamlabs/preview', ...FAIL })
    await click(button(m.host, 'Preview'))
    await waitFor(() => /isn’t one Ferrocast can read/.test(shown(m!.host)), 'error')
    const sel = m.host.querySelector('select')!
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!
      set.call(sel, 'youtube')
      sel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(shown(m.host)).not.toMatch(/isn’t one Ferrocast can read/)
  })

  it('typing a new StreamElements token clears the old error', async () => {
    m = await mountDemo(<Import source="streamelements" demo />)
    await waitFor(() => /JWT token/.test(pageText()), 'form')
    await type(field(m.host, 'StreamElements JWT token'), 'bad')
    m.engine.addFault({ path: '/api/v1/import/streamelements/preview', ...FAIL })
    await click(button(m.host, 'Preview'))
    await waitFor(() => /isn’t one Ferrocast can read/.test(shown(m!.host)), 'error')
    await type(field(m.host, 'StreamElements JWT token'), 'better')
    expect(shown(m.host)).not.toMatch(/isn’t one Ferrocast can read/)
  })
})

describe('Import: a preview belongs to the token it was made from', () => {
  it('typing another StreamElements token drops the old preview', async () => {
    m = await mountDemo(<Import source="streamelements" demo />)
    await waitFor(() => /JWT token/.test(pageText()), 'form')
    await click(button(m.host, 'Use the demo’s sample token'))
    await click(button(m.host, 'Preview'))
    await waitFor(() => /What will come over/.test(pageText()), 'preview')
    await type(field(m.host, 'StreamElements JWT token'), 'another')
    expect(pageText()).not.toMatch(/What will come over/)
  })
})

describe('Import: the file pickers for a keyboard and a screen reader', () => {
  it('the hidden input is skipped by Tab, Remove names its file, and a too-big file keeps its hint link', async () => {
    m = await mountDemo(<Import source="streamlabs" demo />)
    await waitFor(() => /Points export/.test(pageText()), 'form')
    const big = new File(['x'], 'big.csv')
    Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 })
    const input = await pickFile(m.host, 'Points export', big)
    expect(input.tabIndex).toBe(-1)
    expect(button(m.host, 'Remove Points export')).not.toBeNull()
    expect(input.getAttribute('aria-invalid')).toBe('true')
    // The Choose file button is what a screen reader lands on: it carries the hint and the error.
    const choose = button(m.host, 'Change file')!
    expect(choose.getAttribute('aria-invalid')).toBe('true')
    expect(choose.getAttribute('aria-describedby')).toBe(input.getAttribute('aria-describedby'))
    const ids = (input.getAttribute('aria-describedby') ?? '').split(' ')
    expect(ids.every((id) => !!document.getElementById(id))).toBe(true)
  })
})
