// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const oniBladeMedia = {
  loop: {
    webm: {
      sha256: 'e3b028a153a4504beabe03d8aa80e6e80698448cffeb78eca3aeec809cc31fb6',
      mime: 'video/webm',
      bytes: 1237945,
      file: 'oni-blade/e3b028a153a4504beabe03d8aa80e6e80698448cffeb78eca3aeec809cc31fb6.webm',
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
        sha256: '25e1424e5f107244d64a8f7424989cb743b3afe01bd5919caaa17f9cbdb9ba3c',
        mime: 'video/webm',
        bytes: 663788,
        file: 'oni-blade/25e1424e5f107244d64a8f7424989cb743b3afe01bd5919caaa17f9cbdb9ba3c.webm',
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
        sha256: 'a73fc5536f3b41291591f951a1ab65a0fb27bcf47fb6345b12058c70e154b2f5',
        mime: 'video/webm',
        bytes: 721828,
        file: 'oni-blade/a73fc5536f3b41291591f951a1ab65a0fb27bcf47fb6345b12058c70e154b2f5.webm',
      },
      poster: {
        sha256: '5131981a004f0781efec899823163efb3449c60f865743f3b7297f22cfb94b56',
        mime: 'image/jpeg',
        bytes: 99943,
        file: 'oni-blade/5131981a004f0781efec899823163efb3449c60f865743f3b7297f22cfb94b56.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '866f8f6a95bab33a5f096abda1aeb617dd880967bde66c05537b24820ad3c8e4',
      mime: 'video/webm',
      bytes: 3081414,
      file: 'oni-blade/866f8f6a95bab33a5f096abda1aeb617dd880967bde66c05537b24820ad3c8e4.webm',
    },
    mac: {
      sha256: 'e3fbbccb80380af968ba1aa7b9f90a4897cfbb72dce695dc19a600580d50a027',
      mime: 'video/mp4',
      bytes: 5356067,
      file: 'oni-blade/e3fbbccb80380af968ba1aa7b9f90a4897cfbb72dce695dc19a600580d50a027.mp4',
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
