// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const oniBladeMedia = {
  loop: {
    webm: {
      sha256: '94fa5fc3a04ffc9ac2bd756a485713b53e1b3b131c453e71afbe07aa617c71db',
      mime: 'video/webm',
      bytes: 1237945,
      file: 'oni-blade/94fa5fc3a04ffc9ac2bd756a485713b53e1b3b131c453e71afbe07aa617c71db.webm',
    },
    poster: {
      sha256: 'bbc4521d4da1399f78dd841918fb5fe8c20cfe396045f869c524e9e30a70a678',
      mime: 'image/jpeg',
      bytes: 92348,
      file: 'oni-blade/bbc4521d4da1399f78dd841918fb5fe8c20cfe396045f869c524e9e30a70a678.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: '2aef8d211512f61a474e46c06f9e3aba7dc224f69a22177f9b2f8b4fdb8dc21c',
        mime: 'video/webm',
        bytes: 663788,
        file: 'oni-blade/2aef8d211512f61a474e46c06f9e3aba7dc224f69a22177f9b2f8b4fdb8dc21c.webm',
      },
      poster: {
        sha256: 'b80254b699e07631041b57f6fb7d3e40652ec131cba830d8ec97e6e3cca980d6',
        mime: 'image/jpeg',
        bytes: 42008,
        file: 'oni-blade/b80254b699e07631041b57f6fb7d3e40652ec131cba830d8ec97e6e3cca980d6.jpg',
      },
    },
    brb: {
      webm: {
        sha256: '118d9fdfe4402eef133a947cef3564eea5a8cee9d27f6f9003f9bcc61edceb81',
        mime: 'video/webm',
        bytes: 717828,
        file: 'oni-blade/118d9fdfe4402eef133a947cef3564eea5a8cee9d27f6f9003f9bcc61edceb81.webm',
      },
      poster: {
        sha256: 'ddca27be7c96d404519f23c2a98afe9266baecdc30c9dc4806422774a448b4d3',
        mime: 'image/jpeg',
        bytes: 99391,
        file: 'oni-blade/ddca27be7c96d404519f23c2a98afe9266baecdc30c9dc4806422774a448b4d3.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '766db75624409be33b829a55799c2b028a74ce882bf7416457e3ebb5d74982d2',
      mime: 'video/webm',
      bytes: 3081414,
      file: 'oni-blade/766db75624409be33b829a55799c2b028a74ce882bf7416457e3ebb5d74982d2.webm',
    },
    mac: {
      sha256: '0d9b2b41dd8db90692e9e2dc899dc00e47d83bdbb7aae749d286fd88147f7d6f',
      mime: 'video/mp4',
      bytes: 5356065,
      file: 'oni-blade/0d9b2b41dd8db90692e9e2dc899dc00e47d83bdbb7aae749d286fd88147f7d6f.mp4',
    },
  },
} as const satisfies {
  loop: { webm: MediaFile; poster: MediaFile }
  scenes?: Partial<
    Record<
      'starting_soon' | 'brb' | 'ending' | 'just_chatting',
      { webm: MediaFile; poster: MediaFile }
    >
  >
  alert?: { webm: MediaFile; mac: MediaFile }
}
