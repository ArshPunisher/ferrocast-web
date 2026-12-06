import { afterEach, describe, expect, it, vi } from 'vitest'
import { newLookId } from './ids'

afterEach(() => vi.unstubAllGlobals())

describe('newLookId', () => {
  it('two ids made in the same millisecond differ', () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_700_000_000_000)
    const ids = new Set(Array.from({ length: 200 }, () => newLookId('tip')))
    vi.useRealTimers()
    expect(ids.size).toBe(200)
  })
  it('is a valid look id: the event, then letters and digits, within 64 characters', () => {
    expect(newLookId('superchat')).toMatch(/^superchat-[a-z0-9]{12}$/)
  })
  it('still works where crypto.randomUUID is missing (a plain-http LAN address)', () => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })
    expect(newLookId('tip')).toMatch(/^tip-[a-z0-9]{12}$/)
    expect(newLookId('tip')).not.toBe(newLookId('tip'))
  })
})
