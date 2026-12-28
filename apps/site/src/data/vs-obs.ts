// Ferrocast against OBS Studio. OBS is free and open source too, so the page says what comes
// in the box, and where OBS is the stronger pick. OBS facts were checked on 5 December 2026:
//  - obsproject.com (free and open source; Windows, Mac or Linux; plugins and scripts API)
//  - github.com/obsproject/obs-studio (GPL-2.0; latest release 33.0.3; plugins/ folder; 80k stars)
//  - obsproject.com forum: Multiple RTMP outputs (sorayuki) and Aitum Vertical plugins
// Ferrocast facts come from its own changelog, docs/PLUGINS.md and the Linux source.

import { PRO, inr } from './company'
import type { DocPage } from '../lib/doc'

export const OBS_CHECKED = 'Checked on 5 December 2026'

export const VS_OBS: DocPage = {
  h1: 'Ferrocast vs OBS Studio.',
  lede: 'OBS Studio is free and open source too. This is what each one does, and where OBS is the better pick.',
  checked: `${OBS_CHECKED}. OBS facts come from obsproject.com and its GitHub page.`,
  sections: [
    {
      id: 'short-version',
      title: 'The short version',
      paras: [
        'OBS Studio is the standard free tool for recording and live streaming. It is open source (GPL-2.0) and runs on Windows, macOS and Linux. Ferrocast is free and open source too (GPL-3.0), runs on the same three systems, and has its own engine, so it does not need OBS at all.',
        'The difference is what comes in the box. OBS records and streams, and you add the rest with plugins and services. Ferrocast puts multistream, an upright second picture, alerts, merged chat, a chatbot, moderation and tips in the same app.',
      ],
    },
    {
      id: 'side-by-side',
      title: 'Side by side',
      table: {
        caption: 'Ferrocast and OBS Studio compared feature by feature',
        head: ['Feature', 'OBS Studio', 'Ferrocast'],
        rows: [
          [
            'Price',
            'Free.',
            `Free. Pro is optional (${inr(PRO.monthlyInr)} a month) and adds only cloud extras.`,
          ],
          ['Licence', 'GPL-2.0.', 'GPL-3.0.'],
          ['Systems', 'Windows, macOS and Linux.', 'macOS, Windows and Linux.'],
          [
            'Scenes, sources, filters, Studio Mode',
            'Yes.',
            'Yes, on its own engine. No OBS needed.',
          ],
          [
            'Several platforms at once',
            'One service at a time. For more you add a plugin, such as Multiple RTMP outputs, or a multistream service.',
            'Built in. Twitch, YouTube, Kick, Facebook and up to 8 servers of your own, free. See [multistream](/features/multistream/).',
          ],
          [
            'Wide and upright together',
            'Needs a plugin, such as Aitum Vertical.',
            'Built in. A 1080×1920 picture beside the wide one, each with its own scenes. See [vertical output](/features/vertical-dual-output/).',
          ],
          [
            'Alerts',
            'Not included. You add them from a service or another app as a browser source.',
            'Built in, with variations, test buttons and a log that says why an alert did not play. See [alerts](/features/alerts/).',
          ],
          [
            'Chat, bot and moderation',
            'A chat dock for one platform is included when you connect your Twitch or YouTube account in OBS. Merged chat from several platforms, a chatbot and moderation across platforms are not.',
            'Built in. Twitch, YouTube and Kick in one list, a chatbot, and one click to ban on every platform. See [chat and moderation](/features/chat-moderation/).',
          ],
          [
            'Themes and overlay packs',
            'From third parties.',
            'A built-in Store with free packs: scenes, alerts and widgets, installed in one click.',
          ],
          [
            'Plugins',
            'A large ecosystem of plugins and scripts.',
            'Its own safe plugins (effects, logic and panels). It does not load OBS plugins.',
          ],
          [
            'Screen capture on Linux',
            'PipeWire capture, which suits Wayland.',
            'X11 capture of displays. On Wayland, a screen or window through PipeWire.',
          ],
        ],
      },
      after: [
        'Where OBS says "Not included", you can still get it. It just comes from another tool, and you set each one up and keep it updated.',
      ],
    },
    {
      id: 'in-the-box',
      title: 'What you get with Ferrocast out of the box',
      paras: [
        'A streamer who uses OBS usually ends up with several more pieces: a service for alerts, a separate chat window, a bot, a multistream plugin or service, and a plugin for an upright picture. Each has its own account, settings and updates.',
        'Ferrocast keeps those pieces in one app on your PC. Alerts, chat, the bot and moderation run locally, so Twitch and YouTube keep working even if our servers go down. You can export your whole setup in open formats, and import commands, timers and points from StreamElements.',
      ],
    },
    {
      id: 'obs-stronger',
      title: 'Where OBS is stronger',
      paras: ['We would rather you pick the right tool. OBS is ahead in these ways:'],
      bullets: [
        '**Plugins.** OBS describes its API as enabling plugins and scripts, and a large catalogue has grown around it. Ferrocast has its own plugin kinds and does not load OBS plugins, on purpose, because OBS plugins have full access to the computer.',
        '**Track record.** OBS Studio has more than 80,000 stars on GitHub and years of use by streamers of every size. Ferrocast is much newer.',
        '**Linux screen capture.** OBS has captured Linux screens for years, also single windows on X11. Ferrocast does both X11 and Wayland, but its Wayland capture is new and single windows need Wayland.',
        '**Help from other people.** Most tutorials, forum answers and community help for streaming software are written for OBS.',
      ],
    },
    {
      id: 'use-both',
      title: 'You do not have to choose',
      paras: [
        'Ferrocast works with OBS. Its overlay is one browser source, and **Add to OBS** creates it in your current scene for you. The first time you open Ferrocast it can also show a preview of an OBS or Streamlabs setup to import. If you like OBS for the picture and want Ferrocast for the alerts, chat and moderation, that works. Start with [getting started](/docs/getting-started/).',
      ],
    },
    {
      id: 'sources',
      title: 'Sources',
      paras: [
        'OBS Studio: [obsproject.com](https://obsproject.com/) and [github.com/obsproject/obs-studio](https://github.com/obsproject/obs-studio), checked 5 December 2026. The plugins named above are [Multiple RTMP outputs](https://obsproject.com/forum/resources/multiple-rtmp-outputs.964/) and [Aitum Vertical](https://obsproject.com/forum/threads/aitum-vertical.166504/). Facts about other products can change, so check them before you decide.',
      ],
    },
  ],
  faq: [
    {
      q: 'Is Ferrocast built on OBS?',
      a: 'No. Ferrocast has its own engine, written in Rust, and the Studio uses no part of OBS. It can still add its overlay to OBS as a browser source if you use both.',
    },
    {
      q: 'Is OBS Studio really free?',
      a: 'Yes. OBS Studio is free and open source. This page is about what each program does, not about price.',
    },
    {
      q: 'Do I need OBS to use Ferrocast?',
      a: 'No. The Studio is built in, with scenes, sources, filters and Studio Mode. OBS is optional.',
    },
    {
      q: 'Can I use OBS plugins in Ferrocast?',
      a: 'No. Ferrocast does not load OBS plugins. It has its own plugin system for effects, logic and dashboard panels, which cannot read your files, keys or network.',
    },
  ],
  related: [
    {
      href: '/vs-restream/',
      label: 'Ferrocast vs Restream',
      text: 'Free multistreaming from your own PC.',
    },
    { href: '/vs-streamlabs/', label: 'Ferrocast vs Streamlabs', text: 'Features side by side.' },
    {
      href: '/compare/',
      label: 'Compare all three',
      text: 'Ferrocast, StreamElements and Streamlabs.',
    },
    {
      href: '/guides/multistream-twitch-youtube-kick/',
      label: 'Stream to three platforms at once',
      text: 'A step by step guide.',
    },
  ],
  cta: {
    title: 'Try it next to OBS.',
    text: 'Free, no account. Keep OBS if you like it.',
    secondary: { href: '/features/', label: 'See the features' },
  },
}
