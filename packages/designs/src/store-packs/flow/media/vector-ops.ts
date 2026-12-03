// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const vectorOpsMedia = {
  loop: {
    webm: {
      sha256: '55d60467ffbfe19b89a3ec63e91732a14edf2d5e2ecf46787465acb9011daf86',
      mime: 'video/webm',
      bytes: 1193697,
      file: 'vector-ops/55d60467ffbfe19b89a3ec63e91732a14edf2d5e2ecf46787465acb9011daf86.webm',
    },
    poster: {
      sha256: '0e63ecb38f5af9c4fd07156a315e888cebdab8ad49064175d22bb6668e53a415',
      mime: 'image/jpeg',
      bytes: 121863,
      file: 'vector-ops/0e63ecb38f5af9c4fd07156a315e888cebdab8ad49064175d22bb6668e53a415.jpg',
    },
  },
  alert: {
    sha256: 'a0c16c5ba7ce53297c776f33aa6e804eb86ca001516ad56d2a88d0c897624991',
    mime: 'video/webm',
    bytes: 1086967,
    file: 'vector-ops/a0c16c5ba7ce53297c776f33aa6e804eb86ca001516ad56d2a88d0c897624991.webm',
  },
} as const satisfies {
  loop: { webm: MediaFile; poster: MediaFile }
  alert?: MediaFile
}
