import type { DocArea } from './types'

export const chatAndBot: DocArea = {
  slug: 'chat-and-bot',
  page: 'docChat',
  icon: 'chats-circle',
  blurb: 'Read merged chat, moderate together, and run commands, points, polls, and TTS.',
  doc: {
    h1: 'Chat and bot',
    lede: 'Read and reply across platforms, use Panic mode, and moderate together. Run chatbot commands, points, polls, giveaways, and chat speech.',
    sections: [
      {
        id: 'merged-chat',
        title: 'Merged chat and replies',
        paras: [
          'Merged chat puts live messages from Twitch, YouTube, Kick, and Facebook into one list with badges, emotes, and site icons. Open **Chat** in the sidebar or use the **Chat** dock inside **Studio**.',
        ],
        bullets: [
          '**Filter and review.** Switch the top bar between **All** and one platform. Click **Held** to see messages waiting for review, or tick **Hide bots** to hide known bots.',
          '**Pin highlights.** Click the pin button on a message to send it to your [Chat highlight widget](/docs/alerts-and-overlays/#overlay-widgets). Click **Unpin** on the banner when done.',
          '**Reply to one or all.** Click a message’s reply button to reply on that platform. Or use the message box picker to send to **All** connected platforms or just one.',
          '**Events tab and pop-out limits.** On **Chat**, drag the vertical handle (or switch views on narrow screens) to see **Events** beside chat. The standalone **Chat** screen has no pop-out button, so use **Pop out** inside **Studio** panels.',
        ],
      },
      {
        id: 'moderation-and-bans',
        title: 'Moderation across every platform',
        paras: [
          'Moderate from any chat message or **Moderation** in the sidebar without switching sites. Actions sync across Twitch, YouTube, Kick, and Facebook wherever supported.',
        ],
        steps: [
          {
            t: 'Moderate straight from Chat',
            d: 'Hover or tap a message to pick **Delete message**, **Time out for 10 minutes**, or **Ban**. Pick **Ban everywhere** to ban across all connected channels, or ban on that platform only.',
          },
          {
            t: 'Review failures openly',
            d: 'If one site rejects a ban or timeout (such as missing mod rights or a disconnected channel), Ferrocast still completes the others. It shows which site failed.',
          },
          {
            t: 'Unban from the shared ban list',
            d: 'Open **Moderation › Shared ban list** to search banned viewers and read saved ban reasons. You can unban a user across their banned channels from there.',
          },
        ],
      },
      {
        id: 'chat-filters-and-held',
        title: 'Chat filters and held messages',
        paras: [
          'Auto chat filters catch blocked phrases, bad links, scams, and spam before they distract you or reach your chat overlay. Set them up on **Moderation › Chat filters**.',
        ],
        bullets: [
          '**Scam, word, and link filters.** Toggle **Scam and self-promotion**, **Blocked words** (up to 2,000 lines of 100 characters, catching lookalike letters), and **Links**. In **Links**, allow up to 200 sites, toggle **Subscribers may post links**, or hold first-time links.',
          '**Caps, emote, and symbol filters.** Turn on **Too many capitals** (30% to 100%), **Emote spam** (3 to 50 emotes), and **Symbol spam** (20% to 100%).',
          '**Per-rule action.** Pick **Delete the message**, **Hold it for a mod**, **Time out the sender**, or **Ban the sender**. Pick the global **Timeout length** (1 minute to 1 day).',
          '**Held for review.** Held lines wait in **Moderation › Held for review** and under Chat **Held**. Mods click **Approve** to release a line to overlays or **Remove** to delete it.',
        ],
        note: 'The Links filter description mentions VIPs alongside subscribers, though only a subscriber link switch is currently shown in the panel.',
      },
      {
        id: 'panic-mode-and-modes',
        title: 'Panic mode and chat modes',
        paras: [
          'When a raid or spam wave hits, **Panic mode** locks down your stream in one action. Start it from the top bar shield button, **Moderation › Panic mode**, or `Ctrl+Alt+Shift+P` (`⌃⌥⇧P` on Mac).',
        ],
        bullets: [
          '**Customise your Panic plan.** Open **Moderation › Panic mode** to pick what turns on together. Options are **Followers-only chat**, **Hold first-time chatters**, **Slow mode**, **Emote-only** (Twitch and Kick only), **Pause alerts**, and **Pause text-to-speech**.',
          '**Works anywhere on your PC.** The global shortcut works even while a full-screen game is in focus. Press the button or shortcut again to return to normal chat.',
        ],
      },
      {
        id: 'smart-moderation',
        title: 'Smart moderation',
        paras: [
          'Smart moderation takes a second look at borderline chat lines in English, Hindi, or Hinglish that pass your word and link filters. This is part of Ferrocast Pro.',
        ],
        bullets: [
          '**Modes and limits.** On **Moderation**, set **Smart moderation** to **Off**, **Suggest**, or **Act on clear cases** (30 seconds to 10 minutes auto timeout). Moderators are skipped, and daily checks cap at 30 runs (resetting at 00:00 UTC).',
          '**Your rules and Undo.** Add channel details under **Your own rules** (up to 500 characters) to reduce wrong flags. Apply suggestions (**Delete**, **Time out**, **Ban**, **Dismiss**), or click **Undo** to reverse an automated timeout.',
        ],
        note: 'If your daily limit runs out or Pro stops, your local chat filters keep working as normal.',
      },
      {
        id: 'bot-commands-and-variables',
        title: 'Bot commands and variables',
        paras: [
          'The chatbot answers `!` commands and includes built-in games and channel info under **Bot** in the sidebar. Replies send through your own connected account, so it cannot be muted globally like a shared bot.',
        ],
        bullets: [
          '**Custom commands and starters.** Click **New command** or **Add starter commands** (`!socials`, `!lurk`, `!uptime`, `!so`). `!socials` stays off until you replace its placeholder text with real links, and replies cap at 500 characters (YouTube splits past 200).',
          '**Permissions, aliases, and cooldowns.** Set **Who can use it** (**Everyone**, **Subscribers & VIPs**, **VIPs**, or **Moderators**). Add comma-separated **Also answers to** aliases and global or per-user cooldowns (mods skip cooldowns).',
          '**Placeholders.** Replies can use `{user}`, `{target}`, `{uptime}`, `{uptime_text}`, `{target_game}`, `{target_game_note}`, and `{count:<name>}`.',
          '**Chat modules.** Toggle **Chat modules** for `!8ball`, `!roll 2d6` (Dice), `!roulette`, `!duel @name`, `!followage`, `!watchtime`, `!uptime`, `!game`, `!title`, `!so @name`, and `!quote`. Custom commands override modules with the same name.',
        ],
        note: 'Ferrocast has no viewer song-request queue. **Settings › Music** only reads the song playing on your PC for the overlay **Music visualizer** layer.',
      },
      {
        id: 'timers-and-autoreplies',
        title: 'Timers and auto-replies',
        paras: [
          'Timers post reminders on a schedule while you are live. Auto-replies answer common questions without viewers typing a `!` command, and both live on **Bot**.',
        ],
        bullets: [
          '**Scheduled timers.** Click **New timer** and pick an interval from 10 to 120 minutes (5 minutes minimum). Set **Only if chat had** (0 to 500 messages) so the bot skips silent chats and avoids repeats in shared chat.',
          '**Auto-reply matching.** Add up to 100 rules matching by **Contains**, **Word**, **Starts with**, or **Pattern** (custom text pattern). Match text caps at 200 characters, and replies cap at 500 characters.',
          '**Auto-reply limits and placeholders.** Limit rules by platform, role, live-only status, and cooldown (5 to 86,400 seconds). Insert `{user}`, `{channel}`, `{platform}`, `{game}`, `{title}`, `{uptime}`, and `{uptime_text}`.',
        ],
      },
      {
        id: 'counters-and-quotes',
        title: 'Counters and quotes',
        paras: [
          'Counters track live numbers from chat commands or overlay labels. Quotes save channel lines to recall on command, and both panels live on **Bot**.',
        ],
        bullets: [
          '**Counters.** Create up to 100 counters from -1,000,000,000 to 1,000,000,000, such as `!deaths`. Mods adjust them with `+` or `-` (or dashboard buttons), and alert templates can show `{count:<name>}`.',
          '**Quotes.** Save up to 5,000 quotes (400 characters max). Viewers type `!quote` for a random line or quote number, and mods add lines live with `!quote add`.',
        ],
      },
      {
        id: 'cloud-bot',
        title: 'Cloud bot',
        paras: [
          'Keep your bot commands, timers, counters, and auto-replies running even while your streaming PC is off. This is part of Ferrocast Pro.',
        ],
        bullets: [
          '**Platforms and bot account.** Turn on **Cloud bot** under **Bot** for Twitch, Kick, and YouTube (Beta). On Twitch, you can connect a separate bot account instead of posting as your channel.',
          '**Offline moderation.** Enable **Let the cloud bot moderate when this PC is off** to keep moderating with your PC shut down. Mods and paired owner phones can ban, time out, and delete messages if the bot has mod rights.',
        ],
        note: 'YouTube sets a daily limit on the cloud bot, so YouTube cloud replies may pause automatically until midnight Pacific time.',
      },
      {
        id: 'smart-replies',
        title: 'Smart replies',
        paras: [
          'Answer chat questions automatically using only channel facts you write and approve, when commands and auto-replies do not match. This is part of Ferrocast Pro.',
        ],
        bullets: [
          '**Approving facts.** On **Bot**, turn on **Answer questions in chat**. Fill in **Facts the bot may use** (1 to 2,000 characters for schedule, gear, links, or rules). Click **Approve these facts**, or **Save and approve** after edits.',
          '**Live rate and safety caps.** Smart replies run only while live, at most once a minute and up to 20 replies a day (resetting at 00:00 UTC). They block `@` pings and unapproved outside links.',
        ],
      },
      {
        id: 'first-time-chatters',
        title: 'First-time and returning chatters',
        paras: [
          'Ferrocast marks first-time chatters in your merged chat automatically. It can also tag returning regulars or post a welcome message from **Community**.',
        ],
        bullets: [
          '**Auto welcome message.** Turn on **Welcome first-time chatters in chat**. Write a **Welcome message** (1 to 300 characters) using `{user}`, `{name}`, or `{platform}`.',
          '**Returning chatter badges.** Turn on **Mark people who come back after N days** (7 to 365 days) so returning viewers stand out in chat.',
        ],
      },
      {
        id: 'loyalty-points',
        title: 'Loyalty points',
        paras: [
          'Loyalty points reward viewers for chatting while live and supporting the stream. Viewers can spend points on chat games or giveaways under **Community**.',
        ],
        bullets: [
          '**Point name and active chat.** Pick a custom point name (1 to 20 characters) so viewers can check balances with `!points` or `!<name>`. Set how often live chatters earn points (1 to 120 minutes).',
          '**Bonuses and balance caps.** Set bonuses of 0 to 1,000,000 for follows, subs or gifts, tips or cheers, and raids. Balances cap at 1,000,000,000,000, and known bots never earn points.',
          '**Cross-platform balances and Top 100.** Viewers with linked accounts share one balance, used by `!roulette`, `!duel`, and giveaways. Click **See the top 100** to search viewers and give or remove points.',
        ],
      },
      {
        id: 'polls',
        title: 'Live polls',
        paras: [
          'Run live polls across every connected platform together from **Community › Poll**. Totals sync live to Chat and your **Poll** overlay widget.',
        ],
        steps: [
          {
            t: 'Set the question and options',
            d: 'Enter a question (up to 120 characters) and 2 to 5 choices (up to 60 characters each). Set a timer from 10 seconds to 30 minutes, or pick **No timer** (Twitch still ends native polls at 30 minutes).',
          },
          {
            t: 'Native polls or !vote fallback',
            d: 'Ferrocast shows which channels run **Native** polls and which use `!vote` chat voting. Every platform can join in, even if text exceeds native character limits.',
          },
        ],
        note: 'Ferrocast supports live polls across platforms, not Twitch channel-point predictions.',
      },
      {
        id: 'giveaways',
        title: 'Live giveaways',
        paras: [
          'Run live giveaways from **Community › Giveaway** where viewers on any connected site enter with a chat keyword. Results show on your **Giveaway** overlay widget.',
        ],
        steps: [
          {
            t: 'Pick prize, keyword, and entry cost',
            d: 'Enter a **Prize** (up to 100 characters) and chat **Keyword** (defaults to `!join`). Set an optional **Cost in points** (0 for free, and Cloud mode always uses free entries) and an optional subscriber bonus.',
          },
          {
            t: 'Draw or redraw a winner',
            d: 'Watch live entries arrive. Then press **Close entries**, **Draw**, **Redraw** if someone is away, or **End** to clear the card.',
          },
        ],
      },
      {
        id: 'chat-tts',
        title: 'Chat text-to-speech',
        paras: [
          'Let viewers or a `!tts` command have chat messages read aloud using your PC’s free voice or **Ferrocast voices** (with Pro). Enable it under **Settings › Voices and TTS**.',
        ],
        bullets: [
          '**Who can trigger it.** Turn on **Read chat messages** and pick **Everyone**, **Subs & mods**, or a custom **Command** (like `!tts`, starting with `!` plus 1 to 19 characters).',
          '**Timing and queue.** Set **Per-person cooldown** (0 to 300 seconds), **Gap between lines** (0 to 60 seconds), and **Max waiting in queue** (1 to 20 lines).',
          '**Message limits.** Set **Longest chat message** (10 to 300 characters), and toggle **Skip links** and **Skip emote spam**.',
          '**Voice and approval.** Turn on **Ask me first** to approve lines on **Home** before speaking. **Ferrocast voices** (Hindi, Indian English, and US English) belong to Ferrocast Pro. They include up to 20,000 characters a month and fall back to **Backup voice** when used up.',
        ],
      },
      {
        id: 'chat-overlay',
        title: 'Chat overlay settings',
        paras: [
          'Show merged chat over your stream video with the **Chat box** widget in [Overlays](/docs/alerts-and-overlays/#overlay-widgets), or highlight single messages live.',
        ],
        bullets: [
          '**Chat box filters.** Choose which platforms appear and set **Hide messages after** (**Never**, 15, 30, 60, or 120 seconds). Toggle **Show platform icons**, **Show badges**, **Hide !commands**, and **Hide bots**.',
          '**Chat box style.** Customise text size from 8 to 120 px and pick a Look preset.',
          '**Chat highlight.** Add a **Chat highlight** widget, then click **Pin** on any message in **Chat** or **Studio**. It displays on stream until unpinned or after 5 to 3,600 seconds.',
        ],
      },
      {
        id: 'community-and-viewers',
        title: 'Viewers and the Community screen',
        paras: [
          'The **Community** screen groups **Poll**, **Giveaway**, **Goals**, **Loyalty points** (**Top 100 viewers**), and first-time chatter settings in one place. Check any chatter at any time from **Chat**.',
        ],
        bullets: [
          '**Viewer cards in Chat.** Click any name in **Chat** or the **Studio** Chat dock to open their **Viewer card**. View linked accounts, shared point balance, timeout history, and a Ban dialog.',
          '**Channel viewer totals.** Ferrocast displays live combined and per-platform viewer numbers on **Home** and in the **Viewer count** widget. It does not list silent viewers who have not chatted.',
        ],
      },
    ],
    faq: [
      {
        q: 'Can moderators use Panic mode or approve held messages too?',
        a: 'Yes. Pair up to 10 moderator phones for free. With Ferrocast Pro, also turn on Let the cloud bot moderate when this PC is off, so mods can ban, time out, and delete even then.',
      },
      {
        q: 'Why did my YouTube bot command reply split into two messages?',
        a: 'Twitch and Kick allow up to 500 characters per chat line, while YouTube caps live chat messages at 200 characters. Longer replies split automatically across messages.',
      },
      {
        q: 'What account name shows up when the chatbot posts in chat?',
        a: 'On your PC, the bot replies through your own connected account, so it keeps your channel permissions and avoids global rate bans. With Cloud bot on Twitch, you can optionally link a separate bot account.',
      },
      {
        q: 'Can I keep one chat window visible while playing a full-screen game?',
        a: 'Yes. Open Chat inside Studio and click Pop out on its panel header. Or open your Ferrocast dashboard from another device under Settings › Other devices.',
      },
      {
        q: 'Do chat filters, commands, and loyalty points stop working if Pro expires?',
        a: 'No. Everything running on your computer stays free with no daily limits. This includes local chat filters, Panic mode, commands, timers, counters, quotes, loyalty points, polls, giveaways, and computer-voice speech.',
      },
    ],
    related: [
      {
        href: '/docs/alerts-and-overlays/',
        label: 'Alerts and overlays',
        text: 'Add Chat box, Chat highlight, Poll, Giveaway, Emote wall, and Goal bar widgets.',
      },
      {
        href: '/docs/tips-and-earning/',
        label: 'Tips and earning',
        text: 'Set up tip alerts, !tip links, Paid Menu audio, and Studio Sponsor Desk.',
      },
      {
        href: '/docs/guests-and-control/',
        label: 'Guests and control',
        text: 'Give a trusted friend a Producer Seat or pair moderator phones.',
      },
      {
        href: '/docs/pro-and-account/',
        label: 'Pro and Ferrocast account',
        text: 'See what Cloud bot, Smart moderation, Smart replies, and Ferrocast voices include.',
      },
    ],
    cta: {
      title: 'Manage your stream chat in one place',
      text: 'Connect your channels, turn on Panic mode, and bring Twitch, YouTube, and Kick into one chat feed.',
      secondary: { href: '/docs/going-live/', label: 'Connect platforms' },
    },
  },
}
