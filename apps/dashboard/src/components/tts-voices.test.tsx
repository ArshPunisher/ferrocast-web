// @vitest-environment happy-dom

import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { currentToasts, dismissToast } from '@ferrocast/ui'
import { button, click, mountDemo, waitFor, type Mounted } from '../lib/test-harness'
import { TtsVoicePicker } from './tts-voices'

let m: Mounted | null = null

afterEach(async () => {
  currentToasts().forEach((t) => dismissToast(t.id))
  vi.restoreAllMocks()
  await m?.unmount()
  m = null
})

describe('TtsVoicePicker (local neural voices + Pro card)', () => {
  it('shows calm Pro line when Pro is off and hides local install controls', async () => {
    m = await mountDemo(
      <TtsVoicePicker
        systemVoice=""
        voices={[{ id: 'Samantha', name: 'Samantha', language: 'en_US', pro: false }]}
        disabled={false}
        onSystemVoice={vi.fn()}
      />,
      { pro: { salesOpen: true, active: false, features: true } },
    )
    await waitFor(() => !!m!.host.querySelector('[data-testid="tts-pro-line"]'), 'pro line')
    expect(m.host.querySelector('[data-testid="tts-local-model"]')).toBeNull()
  })

  it('installs local neural voices without hijacking current voice, selects local voice, and removes cleanly', async () => {
    const onSystemVoice = vi.fn()
    m = await mountDemo(
      <TtsVoicePicker
        systemVoice="kokoro-af-heart"
        voices={[
          { id: 'kokoro-af-heart', name: 'Heart', language: 'English (US)', pro: false },
          {
            id: 'google:hi-IN-Neural2-A',
            name: 'Hindi, female (Neural2)',
            language: 'hi-IN',
            pro: true,
          },
        ]}
        disabled={false}
        onSystemVoice={onSystemVoice}
      />,
      { pro: { salesOpen: true, active: true, features: true } },
    )

    await waitFor(
      () => !!m!.host.querySelector('[data-testid="tts-local-model"]'),
      'local model row',
    )
    const installBtn = button(m.host, /Install \(~110 MB\)/)
    expect(installBtn).not.toBeNull()

    const select = () => m!.host.querySelector<HTMLSelectElement>('select')!
    expect(select().value).toBe('kokoro-af-heart')
    expect(m.host.querySelector('optgroup[label*="Local neural"]')).toBeNull()

    await click(installBtn)
    await waitFor(() => !!button(m!.host, 'Remove'), 'installed state')
    expect(m.host.textContent).toContain('Installed')
    expect(m.host.textContent).toContain('Pick a local voice above for unlimited speech')

    // Local neural voices appear in dropdown, and current voice stays untouched.
    await waitFor(
      () => !!m!.host.querySelector('optgroup[label*="Local neural"]'),
      'local optgroup',
    )
    expect(select().value).toBe('kokoro-af-heart')

    // User can explicitly switch to a local neural voice.
    await act(async () => {
      select().value = 'local:kokoro:hf_alpha'
      select().dispatchEvent(new Event('change', { bubbles: true }))
    })
    await waitFor(() => select().value === 'local:kokoro:hf_alpha', 'picked local voice')

    // Remove uninstalls model, clears local voice selection, and returns to Install button.
    await click(button(m.host, 'Remove'))
    await waitFor(() => !!button(m!.host, /Install \(~110 MB\)/), 'removed state')
    expect(m.host.querySelector('optgroup[label*="Local neural"]')).toBeNull()
  })

  it('auto-detects pre-installed local voices on open and surfaces install errors', async () => {
    m = await mountDemo(
      <TtsVoicePicker
        systemVoice=""
        voices={[{ id: 'Samantha', name: 'Samantha', language: 'en_US', pro: false }]}
        disabled={false}
        onSystemVoice={vi.fn()}
      />,
      { pro: { salesOpen: true, active: true, features: true } },
      async (_client, engine) => {
        engine.setTtsVoices({ resting: false })
        await _client.request('POST', '/api/v1/tts/local-model/install', {})
      },
    )

    await waitFor(() => !!button(m!.host, 'Remove'), 'auto-detected installed')
    expect(m.host.textContent).toContain('Installed')

    // Remove, then inject an install failure fault.
    await click(button(m.host, 'Remove'))
    await waitFor(() => !!button(m!.host, /Install \(~110 MB\)/), 'missing again')

    m.engine.addFault({
      path: '/api/v1/tts/local-model/install',
      status: 500,
      code: 'internal',
      message: 'Download failed.',
    })
    await click(button(m.host, /Install \(~110 MB\)/))
    await waitFor(() => currentToasts().some((t) => t.tone === 'error'), 'error toast')
    expect(button(m.host, 'Remove')).toBeNull()
  })

  it('shows Coming soon when local pack is unavailable and omits PC-voice suffix on local Pro fallback', async () => {
    m = await mountDemo(
      <TtsVoicePicker
        systemVoice=""
        voices={[{ id: 'Samantha', name: 'Samantha', language: 'en_US', pro: false }]}
        disabled={false}
        onSystemVoice={vi.fn()}
      />,
      { pro: { salesOpen: true, active: true, features: true } },
      async (_client, engine) => {
        engine.setTtsVoices({
          localAvailable: false,
          fallback: 'Monthly cloud limit reached. Using your installed local Pro voice.',
          fallbackTier: 'local',
        })
      },
    )

    await waitFor(
      () => !!m!.host.querySelector('[data-testid="tts-local-model"]'),
      'local model row',
    )
    expect(button(m.host, /Install/)).toBeNull()
    expect(m.host.textContent).toContain('Coming soon')
    expect(m.host.textContent).toContain('Using your installed local Pro voice.')
    expect(m.host.textContent).not.toContain('This PC’s voice read it instead.')
  })
})
