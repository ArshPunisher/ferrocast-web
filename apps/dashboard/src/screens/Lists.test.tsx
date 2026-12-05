import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { button, click, field, mountDemo, type, waitFor, type Mounted } from '../lib/test-harness'
import { Bot } from './Bot'
import { Moderation } from './Moderation'

let m: Mounted | null = null
afterEach(async () => {
  await m?.unmount()
  m = null
})

describe('Moderation lists keep what is typed', () => {
  it('Blocked words: Enter and spaces survive while typing, empty lines too', async () => {
    m = await mountDemo(<Moderation />)
    await waitFor(() => !!m!.host.querySelector('textarea'), 'filters')
    const words = () => field(m!.host, 'Words and phrases') as HTMLTextAreaElement
    await waitFor(() => !!button(m!.host, 'Save'), 'save')
    // A new line after a word, then a phrase with a space typed so far.
    await type(words(), 'spam\n')
    expect(words().value).toBe('spam\n')
    await type(words(), 'spam\nbuy now ')
    expect(words().value).toBe('spam\nbuy now ')
    await type(words(), 'spam\n\nbuy now')
    expect(words().value).toBe('spam\n\nbuy now')
  })

  it('Blocked words: saves the cleaned list', async () => {
    m = await mountDemo(<Moderation />)
    await waitFor(() => !!m!.host.querySelector('textarea'), 'filters')
    const words = () => field(m!.host, 'Words and phrases') as HTMLTextAreaElement
    await type(words(), '  spam \n\n buy now \n')
    await click(button(m.host, 'Save'))
    const f = await m.client.filters()
    expect(f.words.list).toEqual(['spam', 'buy now'])
  })

  it('Blocked words: tidies the text when you leave the field', async () => {
    m = await mountDemo(<Moderation />)
    await waitFor(() => !!m!.host.querySelector('textarea'), 'filters')
    const words = () => field(m!.host, 'Words and phrases') as HTMLTextAreaElement
    await type(words(), '  spam \n\n buy now \n')
    await act(async () => {
      words().dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(words().value).toBe('spam\nbuy now')
  })

  it('Always allowed sites: Enter works', async () => {
    m = await mountDemo(<Moderation />)
    await waitFor(() => !!m!.host.querySelector('textarea'), 'filters')
    const sites = () => field(m!.host, 'Always allowed sites') as HTMLTextAreaElement
    await type(sites(), 'clips.twitch.tv\n')
    expect(sites().value).toBe('clips.twitch.tv\n')
  })
})

describe('Bot aliases keep what is typed', () => {
  it('a comma after the first alias lets a second one be typed', async () => {
    m = await mountDemo(<Bot />)
    await waitFor(() => !!button(m!.host, 'New command'), 'new command')
    await click(button(m.host, 'New command'))
    await waitFor(() => !!document.querySelector('dialog[open]'), 'dialog')
    const aliases = () => field(document.body, 'Also answers to') as HTMLInputElement
    await type(aliases(), '!dc,')
    expect(aliases().value).toBe('!dc,')
    await type(aliases(), '!dc, ')
    expect(aliases().value).toBe('!dc, ')
    await type(aliases(), '!dc, !disc')
    expect(aliases().value).toBe('!dc, !disc')
  })
})

describe('Lists: going over the limit is said while typing', () => {
  it('Bot aliases past 10 say only the first 10 are kept', async () => {
    m = await mountDemo(<Bot />)
    {
      await waitFor(() => !!button(m!.host, 'New command'), 'New command')
      await click(button(m!.host, 'New command'))
      await waitFor(() => !!field(document.body, 'Also answers to'), 'aliases')
      await type(
        field(document.body, 'Also answers to'),
        Array.from({ length: 11 }, (_, i) => `!a${i}`).join(', '),
      )
      expect(document.body.textContent).toMatch(/Only the first 10 are kept/)
      await type(field(document.body, 'Also answers to'), '!a, !b')
      expect(document.body.textContent).not.toMatch(/Only the first 10 are kept/)
    }
  })
})
