// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { KEY, readSaved, toggleSaved } from './store-saved'

beforeEach(() => localStorage.clear())

describe('saved Store packs', () => {
  it('starts empty and toggles a pack on and off, kept in this browser', () => {
    expect([...readSaved()]).toEqual([])
    expect([...toggleSaved(readSaved(), 'viper-sight')]).toEqual(['viper-sight'])
    expect([...readSaved()]).toEqual(['viper-sight'])
    expect([...toggleSaved(readSaved(), 'viper-sight')]).toEqual([])
    expect([...readSaved()]).toEqual([])
  })

  it('ignores anything in storage that is not a list of text', () => {
    for (const bad of ['{', '"x"', '{"a":1}', '[1,null,"ok"]']) {
      localStorage.setItem(KEY, bad)
      expect([...readSaved()].every((x) => typeof x === 'string')).toBe(true)
    }
    localStorage.setItem(KEY, '[1,null,"ok"]')
    expect([...readSaved()]).toEqual(['ok'])
  })

  it('still works when storage refuses to save', () => {
    const real = Storage.prototype.setItem
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
    try {
      expect([...toggleSaved(new Set(), 'a')]).toEqual(['a'])
    } finally {
      Storage.prototype.setItem = real
    }
  })
})
