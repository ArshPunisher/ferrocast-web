// Ferrocast against Restream. Restream facts were read from restream.io/pricing on
// 5 December 2026 (prices in US dollars as the page shows them, per month; the page has an
// annual toggle marked "Save 20%" but shows no annual amounts, so none are printed here) and
// from restream.io/integrations/kick/ (Kick is a supported channel; Restream says you do not
// need extra bandwidth to stream to many destinations). Kick's Partner Program rule is from
// help.kick.com (article 11091744), read the same day.

import type { DocPage } from '../lib/doc'
import { INTERNATIONAL } from './flags'

export const RESTREAM_CHECKED = 'Checked on 5 December 2026'

export const VS_RESTREAM: DocPage = {
  h1: 'Ferrocast vs Restream.',
  lede: 'Both let you stream to many places at once. Restream does it from its cloud and charges by the number of channels. Ferrocast does it from your PC, free.',
  checked: `${RESTREAM_CHECKED}. Restream prices and limits come from restream.io/pricing and may change.`,
  sections: [
    {
      id: 'two-ways',
      title: 'Two ways to multistream',
      paras: [
        'With Restream you send one stream to Restream, and Restream passes it on to your channels. Because the copying happens on its servers, Restream says you do not need extra bandwidth even when you stream to many destinations.',
        'With Ferrocast the copying happens on your PC. It sends one copy to each platform, so your upload speed has to cover all of them. In return there is no service in the middle, no account to make, no trial and no limit on how many streams you run.',
      ],
    },
    {
      id: 'price-and-limits',
      title: 'Price and limits',
      table: {
        caption: 'Restream plans and limits next to Ferrocast, checked 5 December 2026',
        head: ['Feature', 'Restream', 'Ferrocast'],
        rows: [
          [
            'Free plan',
            '$0. 2 channels at once, with Restream branding.',
            'Free. No account, no trial, no branding.',
          ],
          ['3 channels at once', 'Standard: $19 a month.', 'Free.'],
          ['5 channels at once', 'Professional: $49 a month.', 'Free.'],
          ['8 channels at once', 'Business: $239 a month.', 'Free.'],
          [
            'Where you can go live',
            'Over 30 channels, including Twitch, YouTube and Kick. Each plan caps how many run at once.',
            'Twitch, YouTube, Kick and Facebook, plus up to 8 servers of your own. No cap on streams.',
          ],
          ['Where the copying happens', 'On Restream’s servers.', 'On your PC, using your upload.'],
          [
            'The studio',
            'Restream Studio in your browser. Its page lists HD (720p) on Free and Standard and Full HD (1080p) on Professional and Business.',
            'The Ferrocast Studio app on your PC, with scenes, sources and filters. No OBS needed.',
          ],
        ],
      },
      after: [
        'Restream shows prices per month in US dollars, and its pricing page offers a cheaper annual option (it says "Save 20%"). ' +
          (INTERNATIONAL
            ? 'Ferrocast’s optional Pro plan is billed in rupees in India and in US dollars elsewhere, and adds only cloud extras, never multistreaming. See [pricing](/pricing/).'
            : 'Ferrocast’s optional Pro plan is billed in rupees in India and adds only cloud extras, never multistreaming. See [pricing](/pricing/).'),
      ],
    },
    {
      id: 'restream-stronger',
      title: 'Where Restream is stronger',
      bullets: [
        '**No extra upload.** Restream sends from its cloud. If your upload is weak and you want several destinations, that matters. With Ferrocast you need enough upload for every platform. It can test your upload and set each platform’s bitrate for you.',
        '**More destinations.** Restream lists over 30 channels. Ferrocast has four named platforms and your own servers.',
        '**Nothing to install.** Restream Studio runs in a browser tab.',
      ],
    },
    {
      id: 'ferrocast-fits',
      title: 'Where Ferrocast fits',
      paras: [
        'Ferrocast fits if you stream from a PC with a decent connection and do not want to pay per channel. Every platform has its own quality row, so Twitch can take more than Facebook, and Kick, which closes streams above 1080p, gets a picture it accepts.',
        'It is also more than a multistreamer. The same app gives you a Studio, alerts, merged chat, a chatbot, one-click bans on every platform and a tip page that pays straight into your own account. It can also send a second, upright picture to YouTube Shorts live. See [stream vertical and horizontal at once](/guides/vertical-and-horizontal-stream/).',
      ],
      note: 'Kick Partner Program members: Kick says to turn on a Multistreaming toggle when you also stream to Twitch or YouTube, and your Partner earnings drop by 50% while it is on (subscriptions are not affected). That is Kick’s rule, so it applies with any tool. Check Kick’s current terms first.',
    },
    {
      id: 'sources',
      title: 'Sources',
      paras: [
        'Restream: [restream.io/pricing](https://restream.io/pricing) and [restream.io/integrations/kick](https://restream.io/integrations/kick/), read on 5 December 2026. Kick: [help.kick.com, multistreaming on the Kick Partner Program](https://help.kick.com/en/articles/11091744-multistreaming-on-the-kick-partner-program). Prices and limits change, so check Restream’s page before you decide.',
      ],
    },
  ],
  faq: [
    {
      q: 'Is Ferrocast a free alternative to Restream?',
      a: 'For multistreaming from your own PC, yes. Ferrocast sends to Twitch, YouTube, Kick, Facebook and up to 8 servers of your own for free. It does not copy your stream in the cloud, so your upload has to carry every destination.',
    },
    {
      q: 'Does Ferrocast limit how many platforms I can stream to?',
      a: 'No fee, and no limit on how many streams you run. Besides Twitch, YouTube, Kick and Facebook you can add up to 8 servers of your own. In practice the limit is your upload speed and your PC.',
    },
    {
      q: 'Does Ferrocast need an account?',
      a: 'No. You connect each platform with its own sign-in, and nothing is made at Ferrocast. A free account is only needed for the optional web dashboard and cloud mode.',
    },
    {
      q: 'What if my upload is too slow?',
      a: 'Ferrocast tests your upload before you go live and sets each platform’s bitrate. If the connection struggles while you are live, upload protection pauses the platform at the bottom of your list first, so the others keep going.',
    },
  ],
  related: [
    {
      href: '/guides/multistream-twitch-youtube-kick/',
      label: 'Stream to Twitch, YouTube and Kick at once',
      text: 'Step by step with Ferrocast.',
    },
    { href: '/features/multistream/', label: 'Multistream', text: 'How it works, with a diagram.' },
    { href: '/vs-obs/', label: 'Ferrocast vs OBS Studio', text: 'An honest comparison.' },
    { href: '/pricing/', label: 'Pricing', text: 'Free stays free. What Pro adds.' },
  ],
  cta: {
    title: 'Multistream for free.',
    text: 'One download. Connect your platforms and flip the switches.',
    secondary: { href: '/guides/multistream-twitch-youtube-kick/', label: 'Read the guide' },
  },
}
