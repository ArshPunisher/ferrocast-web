import { verticalMedia } from './media/vertical'
import type { FlowVerticalSpec } from './types'

// The vertical (1080x1920) layout of every Flow pack, by pack id. The maps are 18x16 grids (60x120
// px cells): T title, t subtitle, R timer, S socials, E latest follower, C cam, H chat, G art,
// B band, A where the alert lands. The clips are cut by scripts/prepare-flow-vertical.mjs
// (settings in flow-vertical.json). Each pack places its text by where its art lives.
//
// A scene's text sits at least 48 px inside the frame (the builder clamps it).

const media = (id: keyof typeof verticalMedia) => verticalMedia[id] as FlowVerticalSpec['media']

export const VERTICAL_SPECS: Readonly<Record<string, FlowVerticalSpec>> = {
  'vector-ops': {
    align: 'left',
    media: media('vector-ops'),
    layout: {
      start: 'T 1 11 14 12;t 1 13 14 13;R 1 1 8 2;S 1 14 16 14',
      brb: 'T 1 12 14 13;t 1 14 14 14',
      end: 'T 1 1 14 2;t 1 3 14 3;S 1 14 16 14',
      chat: 'G 0 0 17 4;C 1 5 16 9;H 1 10 16 14;S 1 15 16 15',
      game: 'C 11 10 16 13;E 1 1 8 1;R 9 1 16 1;S 1 14 16 14',
      alert: 'A 1 1 16 4',
    },
  },
  'night-raven': {
    align: 'center',
    media: media('night-raven'),
    layout: {
      start: 'T 1 2 16 3;t 1 4 16 4;R 4 11 13 12;S 1 14 16 14',
      brb: 'T 1 11 16 12;t 1 13 16 13',
      end: 'T 1 2 16 3;t 1 4 16 4;S 1 14 16 14',
      chat: 'C 1 1 16 4;G 0 5 17 8;H 1 9 16 14;S 1 15 16 15',
      game: 'C 1 10 6 13;E 7 1 16 1;R 7 2 16 2;S 7 14 16 14',
      alert: 'A 1 1 16 4',
    },
  },
  'viper-sight': {
    align: 'right',
    media: media('viper-sight'),
    layout: {
      start: 'T 4 12 16 13;t 4 14 16 14;R 9 1 16 2;S 1 15 16 15',
      brb: 'T 4 12 16 13;t 4 14 16 14',
      end: 'T 4 12 16 13;t 4 14 16 14;S 1 15 16 15',
      chat: 'G 0 0 17 4;H 1 5 16 9;C 1 10 16 14;S 1 15 16 15',
      game: 'C 1 1 6 4;E 7 1 16 1;R 7 2 16 2;S 1 15 16 15',
      alert: 'A 1 10 16 13',
    },
  },
  'iron-wolf': {
    align: 'left',
    media: media('iron-wolf'),
    layout: {
      start: 'T 1 11 14 12;t 1 13 14 13;R 10 1 16 2;S 1 14 16 14',
      brb: 'T 1 2 14 3;t 1 4 14 4',
      end: 'T 1 11 14 12;t 1 13 14 13;S 1 14 16 14',
      chat: 'C 1 1 16 5;H 1 6 16 10;G 0 11 17 15;S 1 14 16 14',
      game: 'C 11 1 16 4;E 1 1 10 1;R 1 2 10 2;S 1 15 16 15',
      alert: 'A 1 10 16 13',
    },
  },
  'phoenix-rise': {
    align: 'center',
    media: media('phoenix-rise'),
    layout: {
      start: 'T 1 12 16 13;t 1 14 16 14;R 5 2 12 3;S 1 1 16 1',
      brb: 'T 1 3 16 4;t 1 5 16 5',
      end: 'T 1 12 16 13;t 1 14 16 14;S 1 1 16 1',
      chat: 'H 1 1 16 4;C 1 5 16 9;G 0 10 17 15;S 1 14 16 14',
      game: 'C 1 11 7 14;E 9 11 16 11;R 9 12 16 12;S 9 14 16 14',
      alert: 'A 1 1 16 4',
    },
  },
  'oni-blade': {
    align: 'right',
    media: media('oni-blade'),
    layout: {
      start: 'T 3 1 16 2;t 3 3 16 3;R 8 5 16 6;S 1 14 16 14',
      brb: 'T 3 1 16 2;t 3 3 16 3',
      end: 'T 3 1 16 2;t 3 3 16 3;S 1 14 16 14',
      chat: 'G 0 0 17 4;C 1 5 16 9;H 1 10 16 14;S 1 15 16 15',
      game: 'C 12 11 16 14;E 1 0 8 0;R 9 0 16 0;S 1 15 11 15',
      alert: 'A 1 6 16 9',
    },
  },
  'mochi-meadow': {
    align: 'center',
    media: media('mochi-meadow'),
    layout: {
      start: 'T 1 2 16 3;t 1 4 16 4;S 1 13 16 13',
      brb: 'T 1 11 16 12;t 1 13 16 13',
      end: 'T 1 2 16 3;t 1 4 16 4;S 1 13 16 13',
      chat: 'C 1 1 16 5;G 0 6 17 8;H 1 9 16 14;S 1 15 16 15',
      game: 'C 11 10 16 13;E 1 1 8 1;R 9 1 16 1;S 1 14 16 14',
      alert: 'A 1 10 16 13',
    },
  },
  'hollow-hour': {
    align: 'center',
    media: media('hollow-hour'),
    layout: {
      start: 'T 1 11 16 12;t 1 13 16 13;S 1 14 16 14',
      brb: 'T 1 12 16 13;t 1 14 16 14',
      end: 'T 1 11 16 12;t 1 13 16 13;S 1 14 16 14',
      chat: 'C 1 1 16 4;G 0 5 17 8;H 1 9 16 14;S 1 15 16 15',
      game: 'C 11 1 16 4;E 1 1 10 1;R 1 2 10 2;S 1 15 16 15',
      alert: 'A 1 10 16 13',
    },
  },
  'kitsune-dawn': {
    align: 'left',
    media: media('kitsune-dawn'),
    layout: {
      start: 'T 1 11 16 12;t 1 13 16 13;S 1 14 16 14',
      brb: 'T 1 11 16 12;t 1 13 16 13',
      end: 'T 1 11 16 12;t 1 13 16 13;S 1 14 16 14',
      chat: 'G 0 0 17 4;H 1 5 16 9;C 1 10 16 14;S 1 15 16 15',
      game: 'C 1 10 6 13;E 7 1 16 1;R 7 2 16 2;S 7 14 16 14',
      alert: 'A 1 1 16 4',
    },
  },
  rookline: {
    align: 'left',
    media: media('rookline'),
    layout: {
      start: 'T 1 2 16 3;t 1 4 16 4;R 1 11 8 12;S 1 14 16 14',
      brb: 'T 1 11 16 12;t 1 13 16 13',
      end: 'T 1 2 16 3;t 1 4 16 4',
      chat: 'C 1 1 16 5;H 1 6 16 10;G 0 11 17 15;S 1 14 16 14',
      game: 'C 1 11 7 14;E 9 11 16 11;R 9 12 16 12;S 9 14 16 14',
      alert: 'A 1 6 16 9',
    },
  },
  'chrome-alley': {
    align: 'right',
    media: media('chrome-alley'),
    layout: {
      start: 'T 2 11 16 12;t 2 13 16 13;S 1 14 16 14',
      brb: 'T 2 1 16 2;t 2 3 16 3',
      end: 'T 2 11 16 12;t 2 13 16 13;S 1 14 16 14',
      chat: 'H 1 1 16 4;C 1 5 16 9;G 0 10 17 15;S 1 14 16 14',
      game: 'C 12 11 16 14;E 1 0 8 0;R 9 0 16 0;S 1 15 11 15',
      alert: 'A 1 1 16 4',
    },
  },
  'window-seat': {
    align: 'left',
    media: media('window-seat'),
    layout: {
      start: 'T 1 2 16 3;t 1 4 16 4;S 1 13 16 13',
      brb: 'T 1 11 16 12;t 1 13 16 13',
      end: 'T 1 2 16 3;t 1 4 16 4;S 1 13 16 13',
      chat: 'G 0 0 17 4;C 1 5 16 9;H 1 10 16 14;S 1 15 16 15',
      game: 'C 1 1 6 4;E 7 1 16 1;R 7 2 16 2;S 1 15 16 15',
      alert: 'A 1 10 16 13',
    },
  },
  'pixel-pier': {
    align: 'center',
    media: media('pixel-pier'),
    layout: {
      start: 'T 1 1 16 2;t 1 3 16 3;R 4 11 13 12;S 1 14 16 14',
      brb: 'T 1 3 16 4;t 1 5 16 5',
      end: 'T 1 1 16 2;t 1 3 16 3;S 1 14 16 14',
      chat: 'C 1 1 16 5;G 0 6 17 8;H 1 9 16 14;S 1 15 16 15',
      game: 'C 11 10 16 13;E 1 1 8 1;R 9 1 16 1;S 1 14 16 14',
      alert: 'A 1 6 16 9',
    },
  },
  emberhold: {
    align: 'left',
    media: media('emberhold'),
    layout: {
      start: 'T 1 1 16 3;t 1 5 16 5',
      brb: 'T 1 1 16 3;t 1 5 16 5',
      end: 'T 1 1 16 3;t 1 5 16 5',
      chat: 'C 1 1 16 4;G 0 5 17 8;H 1 9 16 14;S 1 15 16 15',
      game: 'C 1 11 7 14;E 9 11 16 11;R 9 12 16 12;S 9 14 16 14',
      alert: 'A 1 1 16 4',
    },
  },
  'orbit-drift': {
    align: 'right',
    media: media('orbit-drift'),
    layout: {
      start: 'T 3 11 16 12;t 3 13 16 13;S 1 14 16 14',
      brb: 'T 3 2 16 3;t 3 4 16 4',
      end: 'T 3 11 16 12;t 3 13 16 13;S 1 14 16 14',
      chat: 'G 0 0 17 4;H 1 5 16 9;C 1 10 16 14;S 1 15 16 15',
      game: 'C 11 1 16 4;E 1 1 10 1;R 1 2 10 2;S 1 15 16 15',
      alert: 'A 1 10 16 13',
    },
  },
  'spraycan-row': {
    align: 'center',
    media: media('spraycan-row'),
    layout: {
      start: 'T 1 12 16 13;t 1 14 16 14;S 1 15 16 15',
      brb: 'T 1 12 16 13;t 1 14 16 14',
      end: 'T 1 12 16 13;t 1 14 16 14;S 1 15 16 15',
      chat: 'C 1 1 16 5;H 1 6 16 10;G 0 11 17 15;S 1 14 16 14',
      game: 'C 12 11 16 14;E 1 0 8 0;R 9 0 16 0;S 1 15 11 15',
      alert: 'A 1 1 16 4',
    },
  },
  'still-pond': {
    align: 'left',
    media: media('still-pond'),
    layout: {
      start: 'T 1 3 16 4;t 1 5 16 5;S 1 1 16 1',
      brb: 'T 1 2 16 3;t 1 4 16 4',
      end: 'T 1 3 16 4;t 1 5 16 5;S 1 1 16 1',
      chat: 'H 1 1 16 4;C 1 5 16 9;G 0 10 17 15;S 1 14 16 14',
      game: 'C 1 10 6 13;E 7 1 16 1;R 7 2 16 2;S 7 14 16 14',
      alert: 'A 1 10 16 13',
    },
  },
  'sunset-plaza': {
    align: 'center',
    media: media('sunset-plaza'),
    layout: {
      start: 'T 1 2 16 3;t 1 4 16 4',
      brb: 'T 1 12 16 13;t 1 14 16 14',
      end: 'T 1 2 16 3;t 1 4 16 4',
      chat: 'G 0 0 17 4;C 1 5 16 9;H 1 10 16 14;S 1 15 16 15',
      game: 'C 1 1 6 4;E 7 1 16 1;R 7 2 16 2;S 1 15 16 15',
      alert: 'A 1 6 16 9',
    },
  },
  'redline-run': {
    align: 'right',
    media: media('redline-run'),
    layout: {
      start: 'T 3 11 16 12;t 3 13 16 13;R 1 1 8 2;S 1 14 16 14',
      brb: 'T 3 2 16 3;t 3 4 16 4',
      end: 'T 3 11 16 12;t 3 13 16 13;S 1 14 16 14',
      chat: 'C 1 1 16 5;G 0 6 17 8;H 1 9 16 14;S 1 15 16 15',
      game: 'C 1 11 7 14;E 9 11 16 11;R 9 12 16 12;S 9 14 16 14',
      alert: 'A 1 10 16 13',
    },
  },
  'lantern-reef': {
    align: 'left',
    media: media('lantern-reef'),
    layout: {
      start: 'T 1 2 16 3;t 1 4 16 4;S 1 14 16 14',
      brb: 'T 1 11 16 12;t 1 13 16 13',
      end: 'T 1 2 16 3;t 1 4 16 4;S 1 14 16 14',
      chat: 'C 1 1 16 4;G 0 5 17 8;H 1 9 16 14;S 1 15 16 15',
      game: 'C 11 10 16 13;E 1 1 8 1;R 9 1 16 1;S 1 14 16 14',
      alert: 'A 1 6 16 9',
    },
  },
  'obsidian-gilt': {
    align: 'center',
    media: media('obsidian-gilt'),
    layout: {
      start: 'T 1 6 16 8;t 1 9 16 9;S 1 14 16 14',
      brb: 'T 1 6 16 8;t 1 9 16 9',
      end: 'T 1 6 16 8;t 1 9 16 9;S 1 14 16 14',
      chat: 'G 0 0 17 4;H 1 5 16 9;C 1 10 16 14;S 1 15 16 15',
      game: 'C 12 11 16 14;E 1 0 8 0;R 9 0 16 0;S 1 15 11 15',
      alert: 'A 1 1 16 4',
    },
  },
}
