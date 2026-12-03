import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { useLive } from '../lib/store'
import { Recap } from './Recap'

let root: Root | null = null

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
  useLive.setState({ conn: null })
})

describe('Recap loading state', () => {
  it('names the loading skeleton with a role that may carry a label (axe: aria-prohibited-attr)', async () => {
    // A recap that never answers keeps the skeleton on screen.
    const client = { recap: () => new Promise(() => {}) }
    useLive.setState({ conn: { client } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(<Recap />)
    })
    const loading = host.querySelector('[aria-label="Loading the recap"]')
    expect(loading).not.toBeNull()
    expect(loading!.getAttribute('role')).toBe('status')
    expect(loading!.getAttribute('aria-busy')).toBe('true')
  })
})
