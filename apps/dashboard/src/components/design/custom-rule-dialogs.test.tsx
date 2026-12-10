// Review (smaller cases): closing a rule dialog while its request is in flight left the request
// to finish and move the page afterwards, with the dialog long gone.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { DeleteRuleDialog, NewRuleDialog, RenameRuleDialog } from './CustomRuleDialogs'
import type { AlertRule } from '@ferrocast/api'

let root: Root | null = null
let host: HTMLElement | null = null
beforeEach(() => {
  // jsdom has no modal <dialog>.
  const proto = HTMLDialogElement.prototype as unknown as Record<string, unknown>
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  proto.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
})
afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = null
})

const rule = { id: 'custom-1', name: 'Big tips' } as AlertRule

function mount(node: React.ReactElement) {
  root = createRoot(host!)
  act(() => root!.render(node))
}
// What Escape (and a click on the backdrop) does to a native dialog.
const escape = () =>
  act(() => {
    document.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }))
  })
const cancel = () =>
  Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'Cancel')!

describe('rule dialogs while their request is running', () => {
  const cases: [string, (busy: boolean, onClose: () => void) => React.ReactElement][] = [
    [
      'New rule',
      (busy, onClose) => <NewRuleDialog open busy={busy} onClose={onClose} onCreate={() => {}} />,
    ],
    [
      'Rename rule',
      (busy, onClose) => (
        <RenameRuleDialog rule={rule} busy={busy} onClose={onClose} onRename={() => {}} />
      ),
    ],
    [
      'Delete rule',
      (busy, onClose) => (
        <DeleteRuleDialog rule={rule} busy={busy} onClose={onClose} onDelete={() => {}} />
      ),
    ],
  ]
  for (const [name, make] of cases) {
    it(`${name}: Cancel is off and Escape does nothing while busy`, () => {
      const onClose = vi.fn()
      mount(make(true, onClose))
      expect(cancel().disabled).toBe(true)
      escape()
      expect(onClose).not.toHaveBeenCalled()
    })
    it(`${name}: Cancel closes it when nothing is running`, () => {
      const onClose = vi.fn()
      mount(make(false, onClose))
      expect(cancel().disabled).toBe(false)
      act(() => cancel().click())
      expect(onClose).toHaveBeenCalledTimes(1)
    })
  }
})
