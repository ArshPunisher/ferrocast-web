import { describe, expect, it } from 'vitest'
import { href, parseRoute } from './router'

describe('chat route with a tab', () => {
  it('#/chat?tab=events opens the events tab', () => {
    expect(parseRoute('#/chat?tab=events')).toEqual({ name: 'chat', tab: 'events' })
    expect(href({ name: 'chat', tab: 'events' })).toBe('#/chat?tab=events')
  })
  it('plain #/chat stays plain', () => {
    expect(parseRoute('#/chat')).toEqual({ name: 'chat' })
    expect(parseRoute('#/chat?tab=nonsense')).toEqual({ name: 'chat' })
    expect(href({ name: 'chat' })).toBe('#/chat')
  })
})
