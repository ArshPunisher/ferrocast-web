// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const orbitDriftMedia = {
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
  scenes: {
    just_chatting: {
      webm: {
        sha256: 'b00eb3d79b5ef0f8e543432c3f7ca1c453957a8b880fecca0b51f31030ba8298',
        mime: 'video/webm',
        bytes: 255975,
        file: 'orbit-drift/b00eb3d79b5ef0f8e543432c3f7ca1c453957a8b880fecca0b51f31030ba8298.webm',
      },
      poster: {
        sha256: '1762ac3523a219fbcec774163c22783cb291f07e0dde6b6388d7c385b2d48403',
        mime: 'image/jpeg',
        bytes: 33069,
        file: 'orbit-drift/1762ac3523a219fbcec774163c22783cb291f07e0dde6b6388d7c385b2d48403.jpg',
      },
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
