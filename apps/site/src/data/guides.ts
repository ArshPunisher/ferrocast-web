// The guides: step by step pages, each written from how the Studio and Go live panel work in
// the current release (the engine's CHANGELOG, docs/API.md and the dashboard source). Where a
// platform's own rule matters, the page names the platform and says when it was checked.

import type { PageKey } from './pages'
import type { DocPage } from '../lib/doc'

export interface Guide {
  slug: string
  page: PageKey
  /** One line for the guides index. */
  blurb: string
  doc: DocPage
  /** The steps as a HowTo for search engines. */
  howTo: { name: string; description: string; steps: { name: string; text: string }[] }
}

const multiSteps = [
  {
    t: 'Install Ferrocast',
    d: 'Download it from the [download page](/download/) for macOS, Windows or Linux and open it. You do not need OBS.',
  },
  {
    t: 'Connect Twitch, YouTube and Kick',
    d: 'Click Connect next to each one. Twitch shows a short code to approve in your browser. YouTube and Kick open their own sign-in page. Ferrocast never asks for your password, and it fetches each platform’s stream key itself, so there is nothing to paste.',
  },
  {
    t: 'Set up your scene',
    d: 'In the Studio, add your game or screen, your camera and your mic. The same picture goes to every platform.',
  },
  {
    t: 'Switch on your platforms',
    d: 'In the Go live panel, every platform is a row with a switch. Turn on Twitch, YouTube and Kick. To add or change a platform, use the gear (Manage platforms).',
  },
  {
    t: 'Set your title and category',
    d: 'In Stream info, type a title and a game. You can give Twitch, YouTube and Kick each their own title, category or tags.',
  },
  {
    t: 'Press Optimize',
    d: 'Optimize tests your upload and sets a sensible bitrate for each platform, so you do not guess.',
  },
  {
    t: 'Go live',
    d: 'Press Go live. Each row shows its own state: live, reconnecting or an error. Tap a problem and Ferrocast shows the reason and one fix.',
  },
]

const verticalSteps = [
  {
    t: 'Connect YouTube',
    d: 'Click Connect next to YouTube. The upright picture goes to YouTube Shorts live, so this is the platform you need.',
  },
  {
    t: 'Turn on the vertical picture',
    d: 'Press Vertical under the picture. A tall 1080×1920 picture appears beside the wide one, and the Studio says "Vertical picture on".',
  },
  {
    t: 'Lay it out',
    d: 'Click a picture to edit it, and the other one dims. Your game and camera are shared between both, so you place them again for a phone. Each picture has its own scenes.',
  },
  {
    t: 'Add a vertical destination',
    d: 'In the Go live panel, look under Vertical and press Add a vertical destination. Choose YouTube (Shorts live), or a server of your own with an address and a key.',
  },
  {
    t: 'Keep your wide platforms on',
    d: 'Switch on Twitch, Kick or YouTube in the main list as usual. They get the wide picture.',
  },
  {
    t: 'Go live',
    d: 'Press Go live. The wide picture and the upright one go out together, and the vertical rows show their own state.',
  },
]

export const GUIDES: Guide[] = [
  {
    slug: 'multistream-twitch-youtube-kick',
    page: 'guideMulti',
    blurb: 'Go live on all three at once, free, in seven steps.',
    howTo: {
      name: 'Stream to Twitch, YouTube and Kick at the same time',
      description:
        'Connect Twitch, YouTube and Kick in Ferrocast, switch each one on in the Go live panel and press Go live.',
      steps: multiSteps.map((s) => ({
        name: s.t,
        text: s.d.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'),
      })),
    },
    doc: {
      h1: 'Stream to Twitch, YouTube and Kick at the same time.',
      lede: 'Go live on all three for free, from one app on your PC. No OBS, no per-channel fee and no account at Ferrocast.',
      sections: [
        {
          id: 'what-you-need',
          title: 'What you need',
          paras: [
            'A free Ferrocast install, an account on each platform you want to stream to, and enough upload speed. Ferrocast sends one copy of your stream to each platform from your PC, so the upload has to carry all of them. As an example, three copies at 6 Mbps each need 18 Mbps of upload, plus a little spare.',
            'Ferrocast is free and open source (GPL-3.0) on macOS, Windows and Linux, and multistreaming is part of the free app. If you would rather send from a cloud service, see [Ferrocast vs Restream](/vs-restream/).',
          ],
        },
        {
          id: 'steps',
          title: 'Go live on all three',
          steps: multiSteps,
        },
        {
          id: 'quality',
          title: 'Give each platform the quality it takes',
          paras: [
            'Platforms do not all want the same picture. Tap a platform’s quality in the Go live panel to open its own settings. Choose Match main stream, or set a resolution, frame rate and bitrate for that platform alone. Ferrocast only offers values the platform accepts and your computer can encode.',
            'Two examples from the app: Kick closes streams above 1080p, so it gets 1080p60 at 8 Mbps, and Twitch is held to 6 Mbps with a one-tap Use 1080p60. Platforms that want the same quality share one encode, which saves work for your PC. You can change a platform’s quality while live, and only that platform switches.',
          ],
        },
        {
          id: 'more-places',
          title: 'Add more places',
          paras: [
            'Facebook is a platform in the list too. You can add up to 8 servers of your own, each with an address and a key, next to your platforms. Add or remove a destination while you are live, and your stream keeps running.',
          ],
        },
        {
          id: 'kick-partners',
          title: 'A rule for Kick Partners',
          paras: [
            'If you are in the Kick Partner Program, Kick has its own rule. Its help center says to turn on a Multistreaming toggle in your Kick dashboard when you also stream to a horizontal platform such as Twitch or YouTube, and that your Partner earnings drop by 50% while the toggle is on. Subscription income is not affected.',
            'That is Kick’s policy and it applies with any tool, not just Ferrocast. We read it on 5 December 2026 at [help.kick.com](https://help.kick.com/en/articles/11091744-multistreaming-on-the-kick-partner-program). Check Kick’s current terms before you start.',
          ],
        },
        {
          id: 'while-live',
          title: 'While you are live',
          paras: [
            'Chat from Twitch, YouTube and Kick comes into one list, and you reply where each message came from. If someone causes trouble, one click bans them on every platform. Read more on [merged chat and moderation](/features/chat-moderation/).',
            'If your connection struggles, upload protection pauses the platform at the bottom of your list first, so the others keep going. Drag the rows to choose the order before you start.',
          ],
        },
      ],
      faq: [
        {
          q: 'Does multistreaming to Twitch, YouTube and Kick cost anything with Ferrocast?',
          a: 'No. It is part of the free app, with no trial and no limit on streams. Ferrocast Pro is optional and does not gate multistreaming.',
        },
        {
          q: 'Do I need OBS?',
          a: 'No. Ferrocast has its own Studio with scenes, sources and filters. OBS still works if you prefer it.',
        },
        {
          q: 'How much upload speed do I need?',
          a: 'Add up the bitrate of each platform. Three streams at 6 Mbps each need about 18 Mbps. The Optimize button in Go live tests your upload and sets each platform’s bitrate.',
        },
        {
          q: 'Can I stream to more than three platforms?',
          a: 'Yes. Add Facebook, and up to 8 servers of your own with an address and a key.',
        },
      ],
      related: [
        {
          href: '/features/multistream/',
          label: 'Multistream',
          text: 'How it works, with a diagram.',
        },
        {
          href: '/guides/vertical-and-horizontal-stream/',
          label: 'Vertical and horizontal at once',
          text: 'Add an upright picture for YouTube Shorts live.',
        },
        {
          href: '/vs-restream/',
          label: 'Ferrocast vs Restream',
          text: 'Free from your PC, or paid from the cloud.',
        },
        {
          href: '/docs/getting-started/',
          label: 'Getting started',
          text: 'Install, connect and test an alert.',
        },
      ],
      cta: {
        title: 'Go live everywhere.',
        text: 'One download. Connect your platforms and flip the switches.',
        secondary: { href: '/features/multistream/', label: 'About multistream' },
      },
    },
  },
  {
    slug: 'vertical-and-horizontal-stream',
    page: 'guideVertical',
    blurb: 'Send a wide picture and an upright one at the same time.',
    howTo: {
      name: 'Stream vertical and horizontal at the same time',
      description:
        'Turn on the vertical picture in the Ferrocast Studio, add a vertical destination and go live with a wide and an upright picture together.',
      steps: verticalSteps.map((s) => ({ name: s.t, text: s.d })),
    },
    doc: {
      h1: 'Stream vertical and horizontal at the same time.',
      lede: 'Send the wide picture to your channel and an upright one to YouTube Shorts live. One app, one PC, one Go live.',
      sections: [
        {
          id: 'how-it-works',
          title: 'How it works',
          paras: [
            'The Ferrocast Studio can keep two pictures at once: the normal wide one (16:9) and a tall 1080×1920 one. Each has its own scenes, and your game and camera are shared between them. You lay the upright scene out for a phone screen, and the wide scene for a monitor.',
            'Each destination picks which picture it takes. That is how a wide stream and an upright stream leave your PC at the same moment.',
          ],
        },
        {
          id: 'what-you-need',
          title: 'What you need',
          paras: [
            'A free Ferrocast install, a YouTube account that can go live (YouTube has its own rules for that, so check them first), and a PC that can encode two pictures. You do not need a second PC, a capture card or OBS.',
            'The upright picture is a 1080×1920 stream, the shape of a phone screen. Plan the scene for a narrow frame: put your camera large near the top and keep the action in the middle.',
          ],
        },
        {
          id: 'where-it-goes',
          title: 'Where the upright picture can go',
          paras: [
            'Twitch and Kick take one live stream per channel, so they get the wide picture. The upright picture goes to YouTube Shorts live, or to a server of your own with an address and a key.',
            'Twitch added its own [Dual Format](https://blog.twitch.tv/en/2026/06/17/introducing-dual-format-and-2k-streaming-on-twitch/) on 17 June 2026 (checked 5 December 2026). It runs on Twitch Enhanced Broadcasting. Ferrocast uses Enhanced Broadcasting for the wide picture only, so it does not send Twitch a vertical layout yet.',
            'A server over SRT, RIST or WebRTC takes the wide picture only. Ferrocast has no TikTok integration, because TikTok LIVE has no official API for chat and events.',
          ],
        },
        {
          id: 'steps',
          title: 'Set it up',
          steps: verticalSteps,
        },
        {
          id: 'sound',
          title: 'Sound on the upright picture',
          paras: [
            'The upright picture has its own mix, with its own faders and mute in the Audio panel. A sound you add there plays there only, unless you set it to play everywhere. A link button lets its volume and mute follow the main picture’s.',
          ],
        },
        {
          id: 'clips',
          title: 'No live upright stream? Use clips',
          paras: [
            'You can also get upright video without going live that way. Ferrocast clips let you trim a moment, add captions and upload it to YouTube as a clip or a Short, and a clip can get a vertical copy for Shorts.',
          ],
        },
        {
          id: 'good-to-know',
          title: 'Good to know',
          bullets: [
            'The upright picture is a second encode, so your PC works a little harder. The Studio shows your health while you are live.',
            'It also counts toward your upload. If the connection struggles, upload protection counts vertical destinations after every normal one, so they pause first and your wide stream keeps going.',
            'Turning the vertical picture off keeps its scenes for the next time.',
          ],
        },
      ],
      faq: [
        {
          q: 'Do I need a second PC?',
          a: 'No. Both pictures come from the same Studio on the same PC.',
        },
        {
          q: 'Does vertical output cost anything?',
          a: 'No. Wide and upright output are part of the free app.',
        },
        {
          q: 'Can I send the upright picture to Twitch or Kick?',
          a: 'Not from Ferrocast. Twitch and Kick take one live stream per channel here, so they get the wide picture. The upright one goes to YouTube Shorts live or a server of your own. Twitch added its own Dual Format on 17 June 2026, but Ferrocast does not send it a vertical layout yet.',
        },
        {
          q: 'Does Ferrocast stream to TikTok?',
          a: 'No. TikTok LIVE has no official API for chat or events, and tools that rely on unofficial methods break often, so Ferrocast does not support it.',
        },
      ],
      related: [
        {
          href: '/features/vertical-dual-output/',
          label: 'Vertical and horizontal output',
          text: 'See the two pictures side by side.',
        },
        {
          href: '/guides/multistream-twitch-youtube-kick/',
          label: 'Stream to three platforms at once',
          text: 'The wide side of the same setup.',
        },
        {
          href: '/use-cases/gaming/',
          label: 'Ferrocast for gaming',
          text: 'Alerts, chat and an upright copy for Shorts.',
        },
        { href: '/faq/', label: 'FAQ', text: 'Short answers to common questions.' },
      ],
      cta: {
        title: 'Wide and tall, together.',
        text: 'Free, on one PC. Turn on Vertical and add a destination.',
        secondary: { href: '/features/vertical-dual-output/', label: 'About vertical output' },
      },
    },
  },
]

export const guideBySlug = (slug: string) => GUIDES.find((g) => g.slug === slug)
