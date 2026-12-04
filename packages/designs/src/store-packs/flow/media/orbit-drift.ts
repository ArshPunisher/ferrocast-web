// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const orbitDriftMedia = {
  scenes: {
    just_chatting: {
      webm: {
        sha256: '432694101079c6ab356ee086b6104403e7bc53b6b6c768a24bfba4d6d28fedac',
        mime: 'video/webm',
        bytes: 284364,
        file: 'orbit-drift/432694101079c6ab356ee086b6104403e7bc53b6b6c768a24bfba4d6d28fedac.webm',
      },
      poster: {
        sha256: 'ea7bdf2ccfe3ece9ae4f721497ca6cf75e3ad3cb2a423693682650eabc1680bc',
        mime: 'image/jpeg',
        bytes: 36600,
        file: 'orbit-drift/ea7bdf2ccfe3ece9ae4f721497ca6cf75e3ad3cb2a423693682650eabc1680bc.jpg',
      },
    },
  },
  loop: {
    webm: {
      sha256: 'e8e8df6fdabf771780f9227f590781e97993c72d97442e0bb1714bb1e9922ab3',
      mime: 'video/webm',
      bytes: 661556,
      file: 'orbit-drift/e8e8df6fdabf771780f9227f590781e97993c72d97442e0bb1714bb1e9922ab3.webm',
    },
    poster: {
      sha256: '9c97e494d006d29afe04108c857f6e40ea5cb54c4b70fa18dd9c2e22961253b9',
      mime: 'image/jpeg',
      bytes: 96479,
      file: 'orbit-drift/9c97e494d006d29afe04108c857f6e40ea5cb54c4b70fa18dd9c2e22961253b9.jpg',
    },
  },
  alert: {
    webm: {
      sha256: 'd8231e9d3b96d65a99222ac62df527ed10f2a58800e06679203ecac52ff00747',
      mime: 'video/webm',
      bytes: 1363475,
      file: 'orbit-drift/d8231e9d3b96d65a99222ac62df527ed10f2a58800e06679203ecac52ff00747.webm',
    },
    mac: {
      sha256: 'dd2d9671fe6bd21c4ab23da8410a44b56efe57545690fd9ffaaa0beea28e6aa9',
      mime: 'video/mp4',
      bytes: 2859596,
      file: 'orbit-drift/dd2d9671fe6bd21c4ab23da8410a44b56efe57545690fd9ffaaa0beea28e6aa9.mp4',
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
