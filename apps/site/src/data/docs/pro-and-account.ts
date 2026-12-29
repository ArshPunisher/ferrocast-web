import { INTERNATIONAL, INTL_CHECKOUT_OPEN } from '../flags'
import type { DocArea } from './types'

/** What names our seller abroad, only in the build that sells there. */
const abroad = <T>(line: T): T[] => (INTERNATIONAL ? [line] : [])

export const proAndAccount: DocArea = {
  slug: 'pro-and-account',
  page: 'docPro',
  icon: 'sparkle',
  blurb: 'What stays free, what Ferrocast Pro adds, billing, cloud features, and accounts.',
  doc: {
    h1: 'Pro and Ferrocast account',
    lede: 'See what stays free on your computer and what Ferrocast Pro runs on Ferrocast servers. Learn how billing, accounts, and cloud features work.',
    sections: [
      {
        id: 'free-vs-pro',
        title: 'What is free and Pro',
        paras: [
          'Everything that runs on your computer is free and stays free. This covers Studio streaming and recording, multistreaming, vertical video, alerts, overlays, and theme store designs.',
          'You also get merged chat, local moderation, bot commands, timers, points, Replay Buffer, Oops, and Reels for free. Guest cameras, automations, local API keys, OBS WebSocket, plugins, local backups, and `.ferropack` exports stay free too.',
          'Ferrocast Pro covers optional features that run on Ferrocast servers. You can check plans on the [pricing page](/pricing/).',
        ],
        table: {
          caption: 'Everything Ferrocast Pro adds beyond the free app',
          head: ['Pro feature', 'Where it lives', 'What it includes'],
          rows: [
            [
              'Cloud bot and YouTube from the cloud',
              '**Bot** / **Account**',
              'Answers commands, counters, timers, and auto-replies on Twitch, Kick, and YouTube (Beta) while your PC is off, plus PC-free YouTube chat on the web',
            ],
            [
              'Producer seat',
              '**Studio › Producer**',
              'One-time live browser control page for a trusted friend to run scenes, sound, alerts, and cues',
            ],
            [
              'Smart moderation, replies, recap, and titles',
              '**Moderation**, **Bot**, **Recap**, **Reels**',
              'Second-look chat checks (Hinglish supported), fact-approved smart replies, written stream recaps, and short video title ideas',
            ],
            [
              'Ferrocast voices',
              '**Settings › Voices and TTS**',
              'Natural Hindi, Indian English, and US English voices, up to 20,000 characters a month',
            ],
            [
              'Discord bot',
              '**Settings › Discord**',
              'Go-live cards updated when your stream ends, and up to 10 automatic supporter role rules',
            ],
            [
              'Cloud backups',
              '**Settings › Backups and data**',
              'Encrypted backups locked on your PC before upload (up to 7 backups or 250 MB)',
            ],
            [
              'Year of insights and weekly email',
              '**Insights**',
              '365 days of stream history charts and weekly email summaries (free signed-in accounts keep 30 days)',
            ],
            [
              'Tip page extras',
              '**Tips**',
              'Custom page colors, avatar and banner, live goal overlay, Paid Menu requests, and Creator Page sections',
            ],
          ],
        },
        note: 'Pro panels stay hidden until Pro sales open. Nothing in the free desktop app asks you to upgrade to keep streaming.',
      },
      {
        id: 'buying-pro',
        title: 'Buying Ferrocast Pro',
        paras: [
          'Subscribe from **Settings › Account and Pro** or the **Pro plans** screen when Pro is on sale. You can also check plan details on the [pricing page](/pricing/). Sign in first to link your subscription directly to your Ferrocast account.',
        ],
        steps: [
          {
            t: 'Choose Monthly or Yearly',
            d: 'Open **Settings › Account and Pro** (or **Pro plans**), select **Monthly** or **Yearly**, and continue.',
          },
          {
            t: 'Confirm receipt email and pay in browser',
            d: 'Enter your receipt email if asked (signed-in accounts fill it in automatically). Click **Continue in browser** and finish payment in your browser. Pro turns on in the app once confirmed.',
          },
        ],
        bullets: [
          '**In India.** Billed in Indian rupees (INR) through Razorpay using UPI or cards with automatic renewals.',
          ...abroad(
            INTL_CHECKOUT_OPEN
              ? '**Outside India.** Billed in US dollars (USD) through Dodo Payments. They handle billing and add any VAT, GST, or sales tax before checkout finishes.'
              : '**Outside India.** Paying from outside India is not on yet.',
          ),
          ...abroad(
            '**Switching currency.** If both payment options are available in your region, click the link under the plan cards to pay in INR or USD.',
          ),
        ],
      },
      {
        id: 'ferrocast-account',
        title: 'Your optional Ferrocast account',
        paras: [
          'Ferrocast works offline without an account. Signing in to an optional Ferrocast account lets Pro follow you across computers and keeps 30 days of free stream history. It also unlocks free Cloud mode and lets you open your PC dashboard from another browser.',
        ],
        steps: [
          {
            t: 'Sign in with Google or email',
            d: 'Open **Settings › Account and Pro** (or click **Account** in the sidebar) and press **Sign in**. Approve Google or click the email sign-in link in your browser within 10 minutes.',
          },
          {
            t: 'Manage signed-in computers and browsers',
            d: 'Open **Account** to view active **Devices** or rename your PC sign-in. You can also press **Sign out** on one device or **Sign out everywhere else**.',
          },
        ],
        bullets: [
          '**Free web dashboard access.** Keep Ferrocast signed in on your PC, then visit `https://ferrocast.clearcraftlabs.com/app/`. You can use your PC dashboard from another computer browser for free without Pro.',
          '**Signing out.** Selecting **Sign out of this device** turns off account-linked Pro on that PC until you sign in again. Everything free keeps working.',
        ],
        note: 'Your account sign-in token stays in your computer’s secure storage. It is never shared with the local web API.',
      },
      {
        id: 'moving-and-codes',
        title: 'Moving Pro and codes',
        paras: [
          'Your Pro plan belongs to your account or subscription ID rather than one computer. You can also enter free Pro grant codes or discount codes right inside the app.',
        ],
        bullets: [
          '**Moving to a new PC via account.** Install Ferrocast on the new PC and sign in to the same account under **Settings › Account and Pro**. Up to **3 PCs** can share one subscription at once. Adding a 4th drops the oldest computer.',
          '**Moving with a subscription ID.** If you bought Pro without an account, expand **Already have Pro? Move it to this PC** in **Settings › Account and Pro**. Enter your **Subscription id** (starts with `sub_`) and checkout email, then click **Move Pro here**.',
          '**Using a code.** Expand **Have a code?** in **Settings › Account and Pro** (or open **Account**) and enter a 4 to 32 character code.',
          `**Grant and discount codes.** Grant codes turn on free Pro right away for their time period. Discount codes lower eligible Razorpay prices${INTL_CHECKOUT_OPEN ? ', and are not accepted on Dodo Payments checkouts' : ''}.`,
        ],
      },
      {
        id: 'renewing-cancelling-refunds',
        title: 'Renewing, cancelling, and refunds',
        paras: [
          'Monthly and yearly subscriptions renew automatically until cancelled. You can manage cards, invoices, or cancellations from the app.',
        ],
        bullets: [
          '**Cancel or manage billing.** In **Settings › Account and Pro** or **Account**, press **Cancel renewal** (or **Manage** or **Manage billing**). You can also ask to cancel on the [refund and cancellation policy page](/refunds/).',
          `**Payment portals.** In India, Razorpay links work for 30 minutes, and you can also cancel automatic payments in your UPI or bank app.${INTL_CHECKOUT_OPEN ? ' Outside India, **Manage billing** opens the Dodo Payments portal.' : ''}`,
          '**Cancel or failed payment.** Cancelling stops future charges and keeps Pro active until the paid period ends. Failed renewals allow a **3-day** grace period (**Payment due**) before Pro pauses.',
          '**Offline grace.** If your streaming PC goes offline, confirmed Pro keeps working for up to **7 days**. It never stays active past your paid period end date.',
          '**Refunds.** Full refunds are available within **14 days** of your first monthly or yearly payment. After 14 days, yearly plans have refunds for unused whole months on the [refunds page](/refunds/).',
        ],
        note: 'Viewer tips and Paid Menu payments go straight from viewers to your own payment account. Tip refunds go through your payment provider rather than Ferrocast.',
      },
      {
        id: 'cloud-mode',
        title: 'Cloud mode and sync',
        paras: [
          'Keep your overlays, alert rules, custom designs, and active alert design synced between your PC and Ferrocast’s free Cloud mode. You can also serve overlays from Ferrocast servers so OBS stays ready when your PC is off.',
        ],
        steps: [
          {
            t: 'Turn on Cloud mode sync',
            d: 'Sign in to your Ferrocast account and open **Settings › Account and Pro › Cloud mode**. Both switches start off, so toggle **Sync with cloud mode** on. Sync runs every 5 minutes and 10 seconds after local overlay or alert edits.',
          },
          {
            t: 'Optionally switch to cloud overlay links',
            d: 'Toggle **Use cloud overlays** on. Then copy your updated overlay links into OBS once so OBS loads overlays from Ferrocast servers.',
          },
        ],
        note: 'If you edit the same overlay or design on both your PC and the web while apart, the web version wins. Your PC keeps a local backup labeled “(this PC)”. Cloud mode stays free for alerts and synced layouts.',
      },
      {
        id: 'cloud-backups',
        title: 'Cloud backups',
        paras: [
          'Store encrypted backups of your overlays, media, alerts, commands, timers, goals, points, and viewers on Ferrocast servers. This is part of Ferrocast Pro.',
        ],
        steps: [
          {
            t: 'Save your recovery key first',
            d: 'Open **Settings › Backups and data › Cloud backups** and click **Download key** or **Copy key** to save `ferrocast-recovery-key.txt`. Tick **I saved my recovery key somewhere safe.** and press **Turn on cloud backups**.',
          },
          {
            t: 'Optional passphrase and automatic uploads',
            d: 'You can set a recovery passphrase (12 or more characters) so a new PC can restore without the key file. With automatic backups on, Ferrocast uploads once a day only if your setup changed.',
          },
          {
            t: 'Restore on any PC',
            d: 'Select a backup and restore it with this PC’s key, your saved key file, or your passphrase. Ferrocast backs up your current setup locally before restoring.',
          },
        ],
        note: 'Backups are encrypted on your computer before upload, so nobody at Ferrocast can read them. If you lose both your key and passphrase, encrypted backups cannot be opened. Limit: up to 7 backups, 250 MB total, and 6 uploads per day (UTC).',
      },
      {
        id: 'cloud-bot',
        title: 'The cloud bot',
        paras: [
          'Keep your custom commands, counters, timers, and auto-replies answering live chat on Twitch, Kick, and YouTube (Beta) while your computer is off. This is part of Ferrocast Pro.',
        ],
        steps: [
          {
            t: 'Connect channels on Bot',
            d: 'Open **Bot › Keep the bot on when this PC is off**. On Twitch, sign in your bot account and click **Allow it in your channel**. On Kick, connect Kick in **Settings › Platforms** first. On YouTube (Beta), sign in your channel (also available PC-free on **Account**).',
          },
          {
            t: 'Optional phone moderation permission',
            d: 'Turn on **Let the cloud bot moderate when this PC is off** for each channel. Then paired phones can delete messages, time out, or ban viewers while your PC is offline.',
          },
          {
            t: 'Turn Cloud bot on',
            d: 'Switch **Cloud bot** on. Your PC syncs bot settings automatically. It hands duty to the cloud 90 seconds after going offline and takes back over when it reconnects.',
          },
        ],
        bullets: [
          '**Channel and size limits.** Connect up to **1** channel per platform. Limits are **500** commands, **50** timers, and **256 KB** of bot settings.',
          '**Message limits.** The cloud bot sends up to **20** messages a minute per channel. Up to 200 recent chat lines stay in memory and are never saved.',
          '**YouTube (Beta) daily limit.** Shares daily YouTube units that reset at midnight Pacific time. On busy days each channel still gets at least 600 units, and timers post at most once every 15 minutes.',
          '**Features that stay on your PC.** Built-in tools that need local files stay on your computer. That includes loyalty points, quotes, `!game`, `!title`, and OBS commands.',
        ],
      },
      {
        id: 'ferrocast-voices',
        title: 'Ferrocast voices',
        paras: [
          'Use natural-sounding Hindi, Indian English, and US English voices for text-to-speech alerts instead of your computer’s built-in voices. This is part of Ferrocast Pro.',
        ],
        steps: [
          {
            t: 'Pick a Ferrocast voice',
            d: 'Open **Settings › Voices and TTS › Voices** and turn **Read messages aloud** on. Then pick a voice under **Ferrocast voices (Pro)**.',
          },
          {
            t: 'Set your backup voice',
            d: 'Choose a **Backup voice** from your computer’s installed voices and click **Preview** to test a sample line. Repeating the same preview in one session does not spend quota twice.',
          },
        ],
        note: 'Includes 20,000 characters per month (UTC), up to 300 characters per message and 20 messages a minute. Only messages passing your local filters and moderation rules are sent. If a line is over 300 characters or the monthly limit runs out, your Backup voice reads it. It also takes over if the server takes over 8 seconds.',
      },
      {
        id: 'tip-page-extras',
        title: 'Tip page branding and extras',
        paras: [
          'Customize the colors and art of your public tip page. Track live tip goals, list Paid Menu requests, and show Creator Page blocks. This is part of Ferrocast Pro.',
        ],
        bullets: [
          '**Page colors (Look and Profile).** Pick presets or custom **Background**, **Text**, and **Accent** colors. Ferrocast adjusts colors slightly if needed so text (4.5:1) and accents (3:1) stay easy to read.',
          '**Profile art.** Upload an avatar (512x512) and banner (1500x500) up to **10 MB**. You can upload up to **30** images a day, and hidden file details are stripped.',
          '**Live Goal (Goal).** Track verified tips in one currency with a progress bar at your tip page link plus `/goal`. Refunds are subtracted, and ended goals are deleted after 60 days.',
          '**Goal overlay.** Add `?overlay=1` to your goal link for a see-through overlay source. It refreshes every 30 seconds.',
          '**Paid Menu and Creator Page (Menu, Creator Page).** Accept viewer requests tied to tip menu items. You can also show Live now, Next stream, Work with me, and up to 6 verified social links.',
        ],
      },
      {
        id: 'history-and-weekly-email',
        title: 'Stream history and weekly email',
        paras: [
          'Keep a full year of stream charts, best streaming times, and CSV exports in **Insights**, plus a weekly summary email. This is part of Ferrocast Pro.',
        ],
        bullets: [
          '**Free account vs Pro history.** A free Ferrocast account keeps **30 days** of stream history on Ferrocast servers. Pro keeps **1 year (365 days)** of per-stream charts, weekly totals, and CSV exports.',
          '**Top supporters.** The **Top supporters** list works for free from your PC’s own event log for up to 400 days.',
          '**Weekly email.** Under **Insights**, save an email address and click the confirm button in your inbox (up to 3 confirm emails a day). If you streamed that week, Ferrocast emails a summary at 04:00 UTC on your set day. It compares your hours, viewers, subs, tips, and top stream.',
        ],
      },
      {
        id: 'smart-features',
        title: 'Smart moderation, replies, recap, titles',
        paras: [
          'Turn on automatic checks for doubtful chat messages, fact-based chat answers, written stream recaps, and clip title ideas. This is part of Ferrocast Pro.',
        ],
        bullets: [
          '**Smart moderation (Moderation).** Checks borderline messages in English, Hindi, and Hinglish that pass your local filters. It suggests **Delete**, **Time out**, **Ban**, or **Dismiss**.',
          '**Smart moderation limits.** Clear abuse can auto-time out for 10 to 600 seconds with one-click **Undo**. It skips moderators and runs up to **30** batch checks a day.',
          '**Smart replies (Bot).** Answers unanswered chat questions using only **About** facts you approved (1 to 2,000 characters). It blocks viewer pings and outside links not in your facts.',
          '**Smart reply limits.** Set a 30 to 3,600 second gap between replies. Limit: **20** replies a day.',
          '**Written recap (Recap).** Writes a 3 to 5 sentence recap with shoutouts and two next-stream ideas. Limit: **3** recaps a day.',
          '**Reel title ideas (Reels).** Suggests **Smart** titles and hashtags for a cut vertical clip. Limit: **15** runs a day.',
        ],
        note: 'Messages and facts are never stored or logged after a request finishes. Daily limits reset at 00:00 UTC. Local chat filters, commands, and auto-replies keep running even if daily smart limits run out.',
      },
      {
        id: 'when-pro-ends',
        title: 'What happens when Pro ends',
        paras: [
          'When a cancelled period ends, all renewal retries fail, or a payment is refunded, Pro turns off. Your free desktop app keeps working normally.',
        ],
        bullets: [
          '**Cloud services stop within an hour.** The cloud bot, Ferrocast voices, smart features, and new Producer Seat sessions stop. Alerts fall back to your backup computer voice, and paired phones keep working with a free account.',
          '**Discord perk roles come off.** The Discord bot removes roles it assigned during the next hourly check. It keeps paused role records for 30 days in case you resubscribe. After 30 days, it leaves your server and deletes server data.',
          '**30-day data window.** Cloud backups, 1-year history, tip branding, goals, and weekly email settings stay saved for **30 days**. During that time you can export `ferrocast-history.csv`, download backups, or resubscribe.',
          '**Billing records.** Payment records are kept for 8 years to follow Indian tax law.',
          '**Your PC setup stays intact.** Every local scene, source, overlay, design, command, alert rule, plugin, and backup stays on your computer.',
        ],
      },
    ],
    faq: [
      {
        q: 'Does Ferrocast Pro make any free desktop feature paid later?',
        a: 'No. Everything that runs locally on your computer stays free. Pro pays only for features that run on Ferrocast servers. This includes the cloud bot, Ferrocast voices, cloud backups, smart tools, and 1-year history.',
      },
      {
        q: 'Where do I find Ferrocast Pro prices?',
        a: 'Check the pricing page or open Settings › Account and Pro inside the app to see plans in your currency.',
      },
      {
        q: 'Can I share one Pro subscription across two streaming PCs?',
        a: 'Yes. Sign in with the same Ferrocast account on up to 3 installs. Or restore with your subscription ID (starts with sub_) and receipt email. Adding a 4th install signs Pro out of the oldest one.',
      },
      {
        q: 'What happens if my internet goes out before a stream while I have Pro?',
        a: 'Your desktop app keeps confirmed Pro active offline for up to 7 days, never past your paid period end date. Cached Pro settings stay available until your internet returns.',
      },
      {
        q: 'How do I cancel or ask for a refund?',
        a: `Open Account or Settings › Account and Pro and choose Cancel renewal${INTERNATIONAL ? ' (or Manage billing outside India)' : ''}. You can ask for a full refund within 14 days of your first payment. On yearly plans, unused whole months can be refunded after 14 days.`,
      },
    ],
    related: [
      {
        href: '/pricing/',
        label: 'Pricing',
        text: 'Current Pro monthly and yearly plans for India and worldwide.',
      },
      {
        href: '/docs/guests-and-control/',
        label: 'Guests and control',
        text: 'Phone control, Producer Seat, guest cameras, shortcuts, and Discord.',
      },
      {
        href: '/docs/settings-and-help/',
        label: 'Settings and help',
        text: 'Cloud backups, account settings, exports, and troubleshooting.',
      },
      {
        href: '/faq/',
        label: 'FAQ',
        text: 'Common questions about Ferrocast and open-source licensing.',
      },
    ],
    cta: {
      title: 'Everything local stays free',
      text: 'Stream, record, alert, and run bots from your own PC without paying a cent, or add Pro when you need cloud tools.',
      secondary: { href: '/pricing/', label: 'Compare Free and Pro' },
    },
  },
}
