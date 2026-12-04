// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const cinderMedia = {
  alert: {
    webm: {
      sha256: 'f305a64486f012c082eeadc631f8a4ae4f16c59da17332684e7dba90291596e0',
      mime: 'video/webm',
      bytes: 1267888,
      file: 'cinder/f305a64486f012c082eeadc631f8a4ae4f16c59da17332684e7dba90291596e0.webm',
    },
    mac: {
      sha256: '0e76ad41c1fe1519b6abca6707b5f7eedd78035b7da8661a2ffdbc9b607c2a69',
      mime: 'video/mp4',
      bytes: 2492914,
      file: 'cinder/0e76ad41c1fe1519b6abca6707b5f7eedd78035b7da8661a2ffdbc9b607c2a69.mp4',
    },
  },
} as const satisfies {
  loop?: { webm: MediaFile; poster: MediaFile }
  scenes?: Partial<
    Record<
      'starting_soon' | 'brb' | 'ending' | 'just_chatting',
      { webm: MediaFile; poster: MediaFile }
    >
  >
  alert?: { webm: MediaFile; mac: MediaFile }
}
