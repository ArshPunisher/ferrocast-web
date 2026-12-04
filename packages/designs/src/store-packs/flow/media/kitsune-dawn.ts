// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const kitsuneDawnMedia = {
  loop: {
    webm: {
      sha256: '279580026d84f6ca8f3ab1d6a37d48056a7ddf20957cbb1ba4e4ee39b9d357e3',
      mime: 'video/webm',
      bytes: 910689,
      file: 'kitsune-dawn/279580026d84f6ca8f3ab1d6a37d48056a7ddf20957cbb1ba4e4ee39b9d357e3.webm',
    },
    poster: {
      sha256: 'db0ee7605ff23184a7c63b0a506a7cbf24466a12ce27c92d1b20b4cc140b1cfb',
      mime: 'image/jpeg',
      bytes: 90172,
      file: 'kitsune-dawn/db0ee7605ff23184a7c63b0a506a7cbf24466a12ce27c92d1b20b4cc140b1cfb.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: '38ffcbd3c83cb73d88fb4ce5df7a9e9ae292d4e5d72e89a32ef31fee20dd3b2f',
        mime: 'video/webm',
        bytes: 260310,
        file: 'kitsune-dawn/38ffcbd3c83cb73d88fb4ce5df7a9e9ae292d4e5d72e89a32ef31fee20dd3b2f.webm',
      },
      poster: {
        sha256: 'f97372bc82d84e1b089e45d58eda191fbfcd0ed4f1194215c9a01af67ef57ac7',
        mime: 'image/jpeg',
        bytes: 23058,
        file: 'kitsune-dawn/f97372bc82d84e1b089e45d58eda191fbfcd0ed4f1194215c9a01af67ef57ac7.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: 'c81ec5f63241062b079665d90c51e3f810a47d7f6d57b43a5711241891dfcd6f',
      mime: 'video/webm',
      bytes: 3270332,
      file: 'kitsune-dawn/c81ec5f63241062b079665d90c51e3f810a47d7f6d57b43a5711241891dfcd6f.webm',
    },
    mac: {
      sha256: '245ff32149135f181188157c3d2c76326c47b950659b2c618df02418d1d1e904',
      mime: 'video/mp4',
      bytes: 4949456,
      file: 'kitsune-dawn/245ff32149135f181188157c3d2c76326c47b950659b2c618df02418d1d1e904.mp4',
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
