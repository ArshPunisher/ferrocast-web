// Producer Seat (ferrocast docs/plan/PRODUCER-SEAT.md), the streamer's side: one link that lets a
// friend run the show from a browser. These calls work on the streaming PC only.

import type { FerroClient } from './client'

export interface ProducerSeatLink {
  url: string
  /** ms. The link works once, until then. */
  expires_at: number
}

export interface ProducerSeatPerson {
  name: string
  joined_at: number
  /** The program's picture is playing in their browser. */
  watching: boolean
}

/** Names of scenes and sounds the producer never sees or hears about. */
export interface ProducerPrivate {
  scenes: string[]
  sounds: string[]
}

/** `GET /producer/seat`, and the `producer_seat` live frame. */
export interface ProducerSeatView {
  link: ProducerSeatLink | null
  person: ProducerSeatPerson | null
  private: ProducerPrivate
}

export type ProducerCue = 'mic' | 'camera' | 'loud' | 'wrap' | 'chat'

const CUE_TEXT: Record<ProducerCue, string> = {
  mic: 'Check your mic',
  camera: 'Check your camera',
  loud: 'Too loud',
  wrap: 'Wrap up',
  chat: 'Look at chat',
}

/** What a cue says to the streamer; null for one this version doesn't know. */
export function producerCueText(cue: string): string | null {
  return Object.hasOwn(CUE_TEXT, cue) ? CUE_TEXT[cue as ProducerCue] : null
}

export function producerSeatApi(c: FerroClient) {
  return {
    seat: () => c.request<ProducerSeatView>('GET', '/api/v1/producer/seat'),
    makeLink: (name?: string) =>
      c.request<ProducerSeatLink & { name: string }>(
        'POST',
        '/api/v1/producer/seat',
        name ? { name } : {},
      ),
    /** Takes the link back and shows whoever is in out, at once. */
    clear: () => c.request<void>('DELETE', '/api/v1/producer/seat'),
    /** Answers with the list as the engine kept it. */
    setPrivate: (p: ProducerPrivate) =>
      c.request<ProducerPrivate>('PUT', '/api/v1/producer/private', p),
  }
}
