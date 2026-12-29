// SEO facts for every page: one entry each, so titles and descriptions stay unique and the
// Open Graph image endpoint can render a card per page. Titles ≤ 60 characters,
// descriptions 120 to 160 (checked by e2e/seo.spec.ts).

import { INTERNATIONAL, INTL_CHECKOUT_OPEN } from './flags'

export interface PageMeta {
  path: string
  title: string
  description: string
  /** Large text on the share image. */
  ogTitle: string
  /** Small line above it. */
  ogKicker: string
  /** Breadcrumb trail label (subpages). */
  crumb: string
  parent?: string
}

const p = (m: PageMeta) => m

export const PAGES = {
  home: p({
    path: '/',
    title: 'Ferrocast: free streaming software, OBS alternative',
    description:
      'Free, open-source streaming software for Mac, Windows and Linux. Go live to Twitch, YouTube and Kick at once, with alerts, chat and a bot built in.',
    ogTitle: 'Free streaming software',
    ogKicker: 'Free and open source',
    crumb: 'Home',
  }),
  features: p({
    path: '/features/',
    title: 'Ferrocast features: multistream, alerts, chat, bot',
    description:
      'Everything in Ferrocast: multistream to Twitch, YouTube and Kick, vertical and wide output, alerts, OBS overlays, merged chat, a bot, bans and tips.',
    ogTitle: 'Everything in one free app',
    ogKicker: 'Features',
    crumb: 'Features',
  }),
  alerts: p({
    path: '/features/alerts/',
    title: 'Stream alerts that explain themselves | Ferrocast',
    description:
      'Follow, sub, bits, Super Chat, raid and tip alerts with variations, sounds and test buttons, plus a log that tells you why an alert did not fire.',
    ogTitle: 'Alerts that tell you why',
    ogKicker: 'Features',
    crumb: 'Alerts',
    parent: '/features/',
  }),
  overlays: p({
    path: '/features/overlays/',
    title: 'OBS overlays in one browser source | Ferrocast',
    description:
      'Alerts, chat, event list, goals, labels and viewer count on one 1920×1080 overlay. Add it to OBS in one click, keep the URL private, revoke it anytime.',
    ogTitle: 'One overlay, one click into OBS',
    ogKicker: 'Features',
    crumb: 'Overlays',
    parent: '/features/',
  }),
  overlayHub: p({
    path: '/overlays/',
    title: 'Free animated stream overlays for Twitch, YouTube, Kick',
    description:
      'Free animated overlay packs for Twitch, YouTube and Kick: starting soon and BRB screens, in-game layouts and alerts. Install them from the Ferrocast Store.',
    ogTitle: 'Free animated stream overlays',
    ogKicker: 'Overlays',
    crumb: 'Free overlays',
  }),
  chat: p({
    path: '/features/chat-moderation/',
    title: 'Merged chat and cross-platform moderation | Ferrocast',
    description:
      'Read Twitch, YouTube and Kick chat in one list, reply where a message came from, and ban someone on every platform at once. Panic mode included.',
    ogTitle: 'One ban. Every platform.',
    ogKicker: 'Chat and moderation',
    crumb: 'Chat and moderation',
    parent: '/features/',
  }),
  bot: p({
    path: '/features/bot/',
    title: 'A chatbot that runs as your own account | Ferrocast',
    description:
      'Commands, variables, timers and spam filters for Twitch, YouTube and Kick. The bot speaks as you or your own bot account, never a shared one.',
    ogTitle: 'Commands, timers, filters',
    ogKicker: 'Chatbot',
    crumb: 'Bot',
    parent: '/features/',
  }),
  tips: p({
    path: '/features/tips/',
    title: 'Tips that keep your legal name off the page | Ferrocast',
    description:
      'A tip page paid straight into your own Razorpay (UPI), Stripe or Ko-fi account. Zero cut, alerts only on settled payments, legal name off the page.',
    ogTitle: 'Your legal name stays off the page',
    ogKicker: 'Tips',
    crumb: 'Tips',
    parent: '/features/',
  }),
  data: p({
    path: '/features/own-your-data/',
    title: 'Own your setup: local-first and exportable | Ferrocast',
    description:
      'Ferrocast keeps your overlays, alerts, commands and history on your own computer. Export it all in open formats, and import from StreamElements.',
    ogTitle: 'Your setup lives on your PC',
    ogKicker: 'Own your data',
    crumb: 'Own your data',
    parent: '/features/',
  }),
  download: p({
    path: '/download/',
    title: 'Download Ferrocast for macOS, Windows and Linux',
    description:
      'Download Ferrocast for macOS, Windows and Linux, free and open source, with install notes and checksums. Nothing to sign up for, and it updates itself.',
    ogTitle: 'macOS, Windows and Linux',
    ogKicker: 'Download',
    crumb: 'Download',
  }),
  pricing: p({
    path: '/pricing/',
    title: 'Ferrocast pricing: free forever, Pro for cloud extras',
    description: INTERNATIONAL
      ? 'Ferrocast is free forever. Pro adds optional cloud and AI tools: ₹399 a month in India or US$13 a month elsewhere, with a 14-day refund on the first payment.'
      : 'Ferrocast is free forever. Pro adds optional cloud and AI tools for ₹399 a month or ₹3,999 a year in India, with a 14-day refund on the first payment.',
    ogTitle: 'Free stays free',
    ogKicker: 'Pricing',
    crumb: 'Pricing',
  }),
  compare: p({
    path: '/compare/',
    title: 'Ferrocast vs StreamElements vs Streamlabs',
    description:
      'A factual side-by-side of Ferrocast, StreamElements and Streamlabs as of October 2026: where each runs, pricing, platforms, moderation, tips and export.',
    ogTitle: 'How Ferrocast compares',
    ogKicker: 'Compare',
    crumb: 'Compare',
  }),
  dashboard: p({
    path: '/web-dashboard/',
    title: 'Open your Ferrocast dashboard in a browser',
    description:
      'Your Ferrocast dashboard runs on your own PC. Open it in any browser in one click from the app, with no account or password, and on your phone over Wi-Fi.',
    ogTitle: 'Your dashboard, in any browser',
    ogKicker: 'Dashboard',
    crumb: 'Dashboard',
  }),
  faq: p({
    path: '/faq/',
    title: 'Ferrocast FAQ: free, offline, platforms and tips',
    description:
      'Answers about Ferrocast: is it really free, how it is funded, does it work offline, which platforms it supports, why there is no TikTok, and how tips work.',
    ogTitle: 'Questions, answered',
    ogKicker: 'FAQ',
    crumb: 'FAQ',
  }),
  docs: p({
    path: '/docs/',
    title: 'Ferrocast documentation: every feature explained',
    description:
      'Search and read how every part of Ferrocast works: the Studio, going live, clips and reels, alerts, chat, the bot, tips, guests, Pro and the settings.',
    ogTitle: 'Every feature, explained',
    ogKicker: 'Docs',
    crumb: 'Docs',
  }),
  docStudio: p({
    path: '/docs/studio/',
    title: 'The Ferrocast Studio: scenes, sources, sound, filters',
    description:
      'How the Ferrocast Studio works: scenes, every kind of source, filters, the sound mixer, Studio Mode, transitions, replays and the vertical picture.',
    ogTitle: 'The Studio',
    ogKicker: 'Docs',
    crumb: 'Studio',
    parent: '/docs/',
  }),
  docLive: p({
    path: '/docs/going-live/',
    title: 'Going live with Ferrocast: every option explained',
    description:
      'Connect platforms, send one stream to all of them, pick the quality, record, add a delay, use the Oops button and read what the health numbers mean.',
    ogTitle: 'Going live',
    ogKicker: 'Docs',
    crumb: 'Going live',
    parent: '/docs/',
  }),
  docReels: p({
    path: '/docs/clips-and-reels/',
    title: 'Clips and Reels: the Ferrocast video editor guide',
    description:
      'Save clips while you stream, find the best moments of a recording and turn them into upright videos with captions, titles, effects and your own sound.',
    ogTitle: 'Clips and Reels',
    ogKicker: 'Docs',
    crumb: 'Clips and Reels',
    parent: '/docs/',
  }),
  docAlerts: p({
    path: '/docs/alerts-and-overlays/',
    title: 'Alerts, overlays, widgets and themes | Ferrocast',
    description:
      'Set up alerts for follows, subs and tips, build overlays with chat, goals and labels, install themes from the Store and find out why an alert was quiet.',
    ogTitle: 'Alerts and overlays',
    ogKicker: 'Docs',
    crumb: 'Alerts and overlays',
    parent: '/docs/',
  }),
  docChat: p({
    path: '/docs/chat-and-bot/',
    title: 'Chat, moderation and the chatbot | Ferrocast docs',
    description:
      'Read every chat in one window, moderate all platforms at once, set up commands and timers, run polls and giveaways, and have messages read out loud.',
    ogTitle: 'Chat and the bot',
    ogKicker: 'Docs',
    crumb: 'Chat and the bot',
    parent: '/docs/',
  }),
  docEarn: p({
    path: '/docs/tips-and-earning/',
    title: 'Tips, Paid Menu and sponsors | Ferrocast docs',
    description:
      'Set up your tip page and goals, sell songs and shout-outs with the Paid Menu, turn the page into a Creator Page and show sponsors on your stream.',
    ogTitle: 'Tips and earning',
    ogKicker: 'Docs',
    crumb: 'Tips and earning',
    parent: '/docs/',
  }),
  docControl: p({
    path: '/docs/guests-and-control/',
    title: 'Guests, friends, hotkeys and automations | Ferrocast',
    description:
      'Bring guests on camera, let a friend run the show, control the stream from your phone, set shortcuts and automations, and add plugins to Ferrocast.',
    ogTitle: 'Guests and control',
    ogKicker: 'Docs',
    crumb: 'Guests and control',
    parent: '/docs/',
  }),
  docPro: p({
    path: '/docs/pro-and-account/',
    title: 'Ferrocast Pro and your account explained | Docs',
    description:
      'What is free, what Pro adds, how the optional Ferrocast account works, cloud backups, the 24/7 bot, voices, stream history and how to move or cancel.',
    ogTitle: 'Pro and your account',
    ogKicker: 'Docs',
    crumb: 'Pro and account',
    parent: '/docs/',
  }),
  docSettings: p({
    path: '/docs/settings-and-help/',
    title: 'Ferrocast settings, backups and help | Docs',
    description:
      'Every page of the settings, how backups and moving to a new PC work, what is sent and what stays with you, updates, and how to fix common problems.',
    ogTitle: 'Settings and help',
    ogKicker: 'Docs',
    crumb: 'Settings and help',
    parent: '/docs/',
  }),
  start: p({
    path: '/docs/getting-started/',
    title: 'Getting started with Ferrocast in three clicks',
    description:
      'Install Ferrocast, connect Twitch, YouTube or Kick, pick a look and add your overlay to OBS. Then test an alert and learn the panic mode hotkey.',
    ogTitle: 'Set up in three clicks',
    ogKicker: 'Getting started',
    crumb: 'Getting started',
    parent: '/docs/',
  }),
  storeSubmit: p({
    path: '/docs/submit-to-store/',
    title: 'Submit a theme to the Ferrocast Store',
    description:
      'Package and submit themes, sandboxed alerts, widgets, overlays or shaders to the signed Ferrocast Community Store via a reviewed pull request.',
    ogTitle: 'Submit to the Community Store',
    ogKicker: 'Creator guide',
    crumb: 'Submit to store',
    parent: '/docs/',
  }),
  api: p({
    path: '/docs/api/',
    title: 'Ferrocast local API & WebSocket reference',
    description:
      'Reference for the Ferrocast local REST API (OpenAPI 3.1), live WebSocket frames (AsyncAPI 3.0), scoped API keys, rate limits, and obs-websocket v5.',
    ogTitle: 'Local REST & WebSocket API',
    ogKicker: 'Developer docs',
    crumb: 'API reference',
    parent: '/docs/',
  }),
  terms: p({
    path: '/terms/',
    title: 'Terms of service | Ferrocast',
    description: INTL_CHECKOUT_OPEN
      ? 'Terms for the Ferrocast app, website and optional Pro plan from ClearCraft Labs: Razorpay in India, Dodo Payments as Merchant of Record elsewhere.'
      : 'Terms for the Ferrocast app, website and optional Pro plan from ClearCraft Labs: what is free, what Pro adds, billing through Razorpay, and fair use.',
    ogTitle: 'Terms of service',
    ogKicker: 'Legal',
    crumb: 'Terms',
  }),
  privacy: p({
    path: '/privacy/',
    title: 'Privacy policy | Ferrocast',
    description:
      'What Ferrocast stores and where: your setup and sign-in tokens stay private on your computer, no chat logs in our cloud and no website analytics.',
    ogTitle: 'Privacy policy',
    ogKicker: 'Legal',
    crumb: 'Privacy',
  }),
  refunds: p({
    path: '/refunds/',
    title: 'Refund and cancellation policy | Ferrocast',
    description: INTL_CHECKOUT_OPEN
      ? 'A 14-day refund on your first Ferrocast Pro payment, how to cancel, how refunds are paid through Razorpay or Dodo Payments, and what happens to your data.'
      : 'A 14-day refund on your first Ferrocast Pro payment, how to cancel, how refunds are paid back through Razorpay, and what happens to your data.',
    ogTitle: 'Refunds and cancellation',
    ogKicker: 'Legal',
    crumb: 'Refunds',
  }),
  contact: p({
    path: '/contact/',
    title: 'Contact ClearCraft Labs | Ferrocast',
    description:
      'Reach the people who build Ferrocast: support, billing and refunds, privacy requests, security reports and the grievance officer for users in India.',
    ogTitle: 'Talk to the team',
    ogKicker: 'Contact',
    crumb: 'Contact',
  }),
  multistream: p({
    path: '/features/multistream/',
    title: 'Free multistreaming to every platform | Ferrocast',
    description:
      'Go live on Twitch, YouTube, Kick and Facebook at once, plus up to 8 servers of your own. Free, no limits on streams, sent from your PC.',
    ogTitle: 'One stream. Every platform.',
    ogKicker: 'Multistream',
    crumb: 'Multistream',
    parent: '/features/',
  }),
  verticalDual: p({
    path: '/features/vertical-dual-output/',
    title: 'Vertical and horizontal live output | Ferrocast',
    description:
      'Send a landscape picture and an upright one at the same time from one Studio. Each destination picks its own canvas, so Shorts and your channel both fit.',
    ogTitle: 'Wide and tall, live together',
    ogKicker: 'Vertical + horizontal',
    crumb: 'Vertical + horizontal',
    parent: '/features/',
  }),
  widgets: p({
    path: '/features/widgets/',
    title: 'Stream overlays and widgets for OBS | Ferrocast',
    description:
      'Alerts, chat, goals, labels, viewer count and an event list on one overlay. Add it to OBS in one click, keep the link private and revoke it any time.',
    ogTitle: 'Every widget, one browser source',
    ogKicker: 'Overlays and widgets',
    crumb: 'Widgets',
    parent: '/features/',
  }),
  useGaming: p({
    path: '/use-cases/gaming/',
    title: 'Stream tools for gaming | Ferrocast',
    description:
      'Put alerts, chat and goals over your game, send an upright copy to Shorts, and save clips. Free, open source and running on your own PC.',
    ogTitle: 'Built for gaming',
    ogKicker: 'Use case',
    crumb: 'Gaming',
  }),
  useChatting: p({
    path: '/use-cases/just-chatting/',
    title: 'Stream tools for just chatting | Ferrocast',
    description:
      'Read Twitch, YouTube and Kick chat in one list, run polls, read messages aloud and bring on guests. Free, open source and running on your PC.',
    ogTitle: 'Built for talking',
    ogKicker: 'Use case',
    crumb: 'Just chatting',
  }),
  useIrl: p({
    path: '/use-cases/irl/',
    title: 'Stream tools for IRL streams | Ferrocast',
    description:
      'Run Ferrocast on a laptop and keep chat, alerts and one-click bans working wherever you stream from. Free and open source, no mobile app needed.',
    ogTitle: 'Built for the road',
    ogKicker: 'Use case',
    crumb: 'IRL',
  }),
  vs: p({
    path: '/vs-streamlabs/',
    title: 'Ferrocast vs Streamlabs: features side by side',
    description:
      'What Ferrocast and Streamlabs each do for streamers, feature by feature, and what Streamlabs has that Ferrocast does not. Checked 27 November 2026.',
    ogTitle: 'Ferrocast vs Streamlabs',
    ogKicker: 'Compare',
    crumb: 'vs Streamlabs',
  }),
  vsObs: p({
    path: '/vs-obs/',
    title: 'Ferrocast vs OBS Studio: an honest comparison',
    description:
      'OBS Studio is free and open source too. See what Ferrocast adds out of the box (multistream, alerts, chat, vertical) and where OBS is stronger.',
    ogTitle: 'Ferrocast vs OBS Studio',
    ogKicker: 'Compare',
    crumb: 'vs OBS Studio',
  }),
  vsRestream: p({
    path: '/vs-restream/',
    title: 'Ferrocast vs Restream: free multistreaming compared',
    description:
      'Restream sends your stream from its cloud and limits channels by plan. Ferrocast multistreams free from your PC. Prices checked 5 December 2026.',
    ogTitle: 'Ferrocast vs Restream',
    ogKicker: 'Compare',
    crumb: 'vs Restream',
  }),
  guides: p({
    path: '/guides/',
    title: 'Streaming guides | Ferrocast',
    description:
      'Short, step by step guides for streamers: multistream to Twitch, YouTube and Kick, go live vertical and horizontal at once, and set up streaming on Linux.',
    ogTitle: 'Streaming guides',
    ogKicker: 'Guides',
    crumb: 'Guides',
  }),
  guideMulti: p({
    path: '/guides/multistream-twitch-youtube-kick/',
    title: 'Stream to Twitch, YouTube and Kick at once, free',
    description:
      'Step by step: stream to Twitch, YouTube and Kick at the same time for free with Ferrocast, with no OBS needed and one Go live button for all three.',
    ogTitle: 'Twitch, YouTube and Kick at once',
    ogKicker: 'Guide',
    crumb: 'Multistream guide',
    parent: '/guides/',
  }),
  guideVertical: p({
    path: '/guides/vertical-and-horizontal-stream/',
    title: 'Stream vertical and horizontal at once | Ferrocast',
    description:
      'How to send a wide picture to Twitch and Kick and an upright one to YouTube Shorts live, from one free app on one PC, with its own scenes and sound.',
    ogTitle: 'Vertical and horizontal, live together',
    ogKicker: 'Guide',
    crumb: 'Vertical and horizontal guide',
    parent: '/guides/',
  }),
  linux: p({
    path: '/linux-streaming-software/',
    title: 'Free live streaming software for Linux | Ferrocast',
    description:
      'Streamlabs Desktop has no Linux app. Ferrocast is free, open-source streaming software with an AppImage, .deb and .rpm, multistream and alerts built in.',
    ogTitle: 'Streaming software for Linux',
    ogKicker: 'Linux',
    crumb: 'Linux',
  }),
} satisfies Record<string, PageMeta>

export type PageKey = keyof typeof PAGES

/** "/features/alerts/" → "features/alerts", "/" → "home". Used for share image paths. */
export function ogSlug(path: string): string {
  const s = path.replace(/^\/|\/$/g, '')
  return s === '' ? 'home' : s
}
