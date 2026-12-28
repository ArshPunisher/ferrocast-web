import type { DocArea } from './types'

export const guestsAndControl: DocArea = {
  slug: 'guests-and-control',
  page: 'docControl',
  icon: 'users-three',
  blurb: 'Invite guests, share show controls, set shortcuts, automations, plugins, and music.',
  doc: {
    h1: 'Guests and control',
    lede: 'Bring guests onto your stream and hand controls to a friend or phone. Set shortcuts, automations, plugins, Discord, and music.',
    sections: [
      {
        id: 'guest-cameras',
        title: 'Guest cameras',
        paras: [
          'Invite guests from any phone or computer browser with a private link. They do not need an account or download. Their camera and mic go straight to Studio on your computer as a hidden source.',
        ],
        steps: [
          {
            t: 'Create a guest link',
            d: 'In Studio, click **Add a source › Guest**. Select **New guest link** to copy the link, or press **Show QR code** so a phone can scan it.',
          },
          {
            t: 'Guest joins in their browser',
            d: 'Your guest opens the link and selects **Turn on camera and mic**. They check their mirrored preview, type a name (up to 40 characters), and press **Join**.',
          },
          {
            t: 'Show the guest on air',
            d: 'Each guest lands hidden in your current scene as `Guest: <name>`, so you choose when they appear. Duplicate names are numbered. Guests can mute their mic, turn off their camera, switch devices, or press **Leave**. You can end any call under **Here now** with **Hang up**.',
          },
        ],
        bullets: [
          '**Guest video.** Requests up to 1280x720 video at 30 fps from the browser, up to 4 Mbps.',
          '**Guest sound.** Sends 48 kHz stereo audio from the guest’s microphone.',
          '**Direct calls first.** Calls connect directly between browsers first, so both sides can see each other’s IP address.',
          '**Firewall fallback.** If a strict firewall blocks the direct call, Ferrocast routes it through an encrypted Cloudflare relay server for up to 4 hours.',
        ],
        note: 'You can keep up to 20 guest links at once (valid for 30 days or until removed). You can host up to 8 live guests together. Connecting times out after 20 seconds, and dropped calls end after 15 seconds.',
      },
      {
        id: 'producer-seat',
        title: 'Producer seat',
        paras: [
          'Give a trusted friend a one-time browser control page. They can switch scenes, adjust volume sliders, manage alerts, and cue you live. This is part of Ferrocast Pro.',
        ],
        steps: [
          {
            t: 'Create a single-use link',
            d: 'Open **Producer** in the Studio bar. Add an optional **Friend’s name** (up to 40 characters) and press **Make link**. Unused links expire after 2 hours. Once opened, the link stays connected across page reloads for up to 8 hours or until the stream ends.',
          },
          {
            t: 'Hide private scenes or sound',
            d: 'Tick **Hide scenes** or **Hide sounds** in the Producer window. Whole-screen captures start hidden and show a “Private scene” cover when on air.',
          },
          {
            t: 'Remove access any time',
            d: 'Click **Remove** twice in the Producer dialog to disconnect them right away. You can also use your **Remove the producer** shortcut.',
          },
        ],
        bullets: [
          '**Live preview.** Streams an encrypted video preview up to 960x540 at 30 fps (250 to 1,500 kbps).',
          '**Scenes and sound.** Switch **Scenes**, mute sources, and adjust **Sound** sliders (0 to 100%, max 0 dB, up to 8 changes a second).',
          '**Chat and alerts.** Read **Chat** (last 100 public lines, up to 200 live), and press **Pause**, **Resume**, **Skip**, or **Again** on **Alerts**.',
          '**Cues and quick buttons.** Send 5 cues (**Check mic**, **Check camera**, **Too loud**, **Wrap up**, **Look at chat**) and press **Oops**, **Break**, **Replay**, or **Mark**.',
          '**Your controls win.** Controls you touch lock your friend out for 3 seconds. Hidden sound sources leave their mixer, though overall mix audio stays audible.',
          '**IP address visibility.** Because the browser connection is direct, both sides see each other’s IP address.',
        ],
        note: 'Only 1 producer seat can be active at a time.',
      },
      {
        id: 'phone-control',
        title: 'Control from a phone',
        paras: [
          'Pair your own phone to control Ferrocast away from your desk. Invite moderators onto their phones to moderate chat and turn on panic mode. They can delete messages, time out users, ban, and handle held chat. It is free when you sign in to a Ferrocast account on your PC first.',
        ],
        steps: [
          {
            t: 'Generate a pairing code',
            d: 'Open **Settings › Other devices › Dashboard anywhere** and choose **Add my phone** or **Invite a mod**. Give the device a name (up to 40 characters) and show the QR code or pairing link.',
          },
          {
            t: 'Open and pair within 10 minutes',
            d: 'Scan the QR code or open the link on the phone browser. Unused pairing codes expire after 10 minutes. Paired devices stay signed in for 30 days from their last use.',
          },
        ],
        bullets: [
          '**Owner phones (up to 5).** Access Studio, Chat, Alerts, Overlays, and most settings.',
          '**PC-only actions.** Billing, account sign-in or sign-out, tip provider keys, OBS password edits, file uploads, restoring backups, and updates stay on your PC.',
          '**Mod phones (up to 10).** See only **Chat** and **Moderation** (no message composer, events list, filter editing, or panic setup). Every phone change is logged for 30 days.',
          '**While your PC is off.** With the Pro cloud bot on, paired phones still work while your PC is off. Owners and mods can read live chat, delete messages, time out, and ban viewers. Owners can also view stream history and toggle the cloud bot.',
        ],
        after: [
          'To open Ferrocast from another computer browser for free without pairing, sign in with your [Ferrocast account](/docs/pro-and-account/#ferrocast-account).',
        ],
      },
      {
        id: 'local-web-dashboard',
        title: 'Local web dashboard',
        paras: [
          'Click **Open in browser** at the bottom of the sidebar to open the full dashboard at `http://127.0.0.1:47820/app/`. You can also share it on your home Wi-Fi for free.',
        ],
        steps: [
          {
            t: 'Allow Wi-Fi devices',
            d: 'Go to **Settings › Other devices** and turn on **Allow other devices on my network**. Restart Ferrocast so devices on your Wi-Fi can connect.',
          },
          {
            t: 'Make a one-time link',
            d: 'Press **Make a link** under **Open in another browser**. Open that link within 2 minutes on a phone, tablet, or second PC on the same Wi-Fi.',
          },
        ],
        bullets: [
          '**API keys on your network.** **Allow API keys from other devices** lets scripts on your Wi-Fi use your local API without encryption. Keep this off if only this computer runs scripts.',
        ],
        note: 'Devices on your local Wi-Fi link stay connected without Pro. Up to 64 active paired sessions can run alongside your desktop window.',
      },
      {
        id: 'keyboard-shortcuts',
        title: 'Keyboard shortcuts',
        paras: [
          'Set global shortcuts in **Studio settings › Shortcuts**. Scenes, mutes, push-to-talk, recordings, filters, and media controls still work even while a game is active on screen.',
          'Click **Set** (or **+**), then press `Ctrl`, `Cmd`, `Alt`, or `Shift` plus a key, or press `F1` to `F12`. Each action holds up to 4 keys. **Find by key** filters actions when you press a key combo. Two app shortcuts also work outside Studio: **Show Ferrocast window** and **Panic mode**.',
        ],
        table: {
          caption: 'Every Studio and app-level keyboard shortcut action',
          head: ['Group', 'Available actions'],
          rows: [
            [
              'Streaming',
              '**Go live**, **End stream**, **Oops: take back the last seconds**, **Remove the producer**',
            ],
            [
              'Recording and captures',
              '**Start or stop recording**, **Start recording**, **Stop recording**, **Pause or resume recording**, **Resume recording**, **Start a new file**, **Add a chapter**, **Replay buffer on or off**, **Start the replay buffer**, **Stop the replay buffer**, **Save replay**, **Virtual camera on or off**, **Start the virtual camera**, **Stop the virtual camera**, **Screenshot of what’s on air**',
            ],
            [
              'Studio Mode',
              '**Studio Mode on or off**, **Transition**, **Swap preview and on air**, **Fade to black**, **Quick transition** (per configured quick transition)',
            ],
            [
              'Vertical output',
              '**Vertical picture on or off**, **Show the vertical picture**, **Hide the vertical picture**, **Screenshot of the vertical picture** (toggle, show, and hide do not run while streaming)',
            ],
            [
              'Scenes and items',
              'Each scene name, plus **Show / Hide** and **Hold to show / Hold to hide** for every source in each scene',
            ],
            [
              'Sound and filters',
              '**Mute or unmute**, **Push to talk**, and **Push to mute** per audio source, plus **Filter on or off** and **Hold to turn on / off** per source filter',
            ],
            [
              'Media, preview, editing',
              '**Play or pause**, **Restart**, **Stop**, **Next in**, and **Previous in** per media source, plus **Pause or resume / Pause / Resume the preview**, **Undo**, and **Redo**',
            ],
            [
              'App window and panic',
              '**Show Ferrocast window** (`Cmd+Alt+Shift+F` on Mac, `Ctrl+Alt+Shift+F` on Windows and Linux), **Panic mode** (`Ctrl+Alt+Shift+P` default, customizable)',
            ],
          ],
        },
        bullets: [
          '**Shared keys.** Assigning one key to multiple actions warns you and runs all of them together.',
          '**Mac.** Hold `fn` with `F1` to `F12`. Use `Control` combos instead of `Cmd` for background shortcuts so the active app does not catch them first.',
          '**Windows and Linux.** If another program claims a key combination, Ferrocast warns you. Some Linux Wayland desktops block global shortcuts while other windows are active.',
        ],
      },
      {
        id: 'stream-deck-and-api',
        title: 'Stream Deck and local API',
        paras: [
          'Control Ferrocast from an Elgato Stream Deck, Touch Portal, Bitfocus Companion, Streamer.bot, or custom scripts. Connect over OBS WebSocket or local API keys.',
        ],
        bullets: [
          '**OBS WebSocket setup.** Open **Studio settings › Advanced › Remote control** and turn the server on. The default port is 4455 (valid 1024 to 65535), and **Other devices on my network** opens it to your Wi-Fi.',
          '**OBS WebSocket password.** Copy the **24-character password** right away, because it is shown once. Click **New password** to replace it. Five wrong passwords in 60 seconds lock out an address for 60 seconds.',
          '**OBS WebSocket limits.** Supports 91 OBS WebSocket v5 commands and up to 8 connected apps.',
          '**Local API keys.** Open **Settings › Advanced › Local API keys** to create up to 32 active keys (120 requests per minute). Pick an expiry of Never, 7 days, 30 days, 90 days, or 1 year.',
          '**API key scopes.** Choose from 6 scopes: **Read status and stats**, **Send chat and moderate**, and **Pause, skip, and test alerts**. You can also allow **Switch Studio scenes and audio**, **Start and stop your stream**, and **Change app settings**. Read the [local API docs](/docs/api/).',
        ],
        note: 'API keys never access stream keys, platform login tokens, passwords, or other API keys. They also cannot restore backups, export or import data, run support reports, manage plugins, or change account and Pro settings.',
      },
      {
        id: 'automations',
        title: 'Automations: triggers',
        paras: [
          'Run multi-step “When X, do Y” rules in **Settings › Automations** without extra scripts or third-party bots. Save up to **50 rules** and try any rule with **Test** (ignoring cooldown). Set a **Not again for** cooldown of 3 to 3,600 seconds (10 to 3,600 seconds if a rule runs **Oops**).',
        ],
        table: {
          caption: 'Every automation trigger in Settings › Automations',
          head: ['Trigger (When)', 'When it fires', 'Options and limits'],
          rows: [
            ['Someone follows', 'A viewer follows your channel', 'None'],
            ['A raid', 'Your channel receives a raid', 'Optional minimum viewers (0 to 100,000)'],
            ['A sub or gifted subs', 'A new sub, resub, or gift sub arrives', 'None'],
            [
              'A tip, Super Chat or bits',
              'A captured tip, Super Chat, Bits, or Stars arrives',
              'None',
            ],
            [
              'A channel reward',
              'A viewer redeems a channel reward',
              'Optional **Reward name** (blank = any, max 300 characters)',
            ],
            [
              'A chat command',
              'Chat message starts with a command word',
              'Command text (max 300 characters), **Anyone** or **Mods only**',
            ],
            ['The stream starts', 'Your stream goes live', 'None'],
            ['The stream ends', 'Your stream goes offline', 'None'],
            ['A scene goes on air', 'Studio switches to a chosen scene', 'Target **Scene** name'],
            [
              'Every few minutes, while live',
              'Repeating timer while live (resets when offline)',
              'Interval 1 to 720 minutes (default 15)',
            ],
          ],
        },
        steps: [
          {
            t: 'Create a rule',
            d: 'Open **Settings › Automations** and click **New rule**. Enter a name (up to 60 characters) and pick one **When** trigger.',
          },
          {
            t: 'Set cooldown and test',
            d: 'Add up to 10 steps in order, then pick **Not again for**. Turn the rule on and press **Test** to try it out.',
          },
        ],
      },
      {
        id: 'automation-actions',
        title: 'Automations: step actions',
        paras: [
          'Each automation rule runs 1 to 10 steps in order from top to bottom. If a step cannot run, the rest stop and Ferrocast shows a warning naming that step.',
        ],
        table: {
          caption: 'Every step action an automation rule can run',
          head: ['Action (Step)', 'What it does', 'Options and limits'],
          rows: [
            ['Switch scene', 'Moves a scene onto air in Studio', 'Target **Scene**'],
            ['Show a source', 'Turns a source on in a chosen scene', '**Scene** and **Source**'],
            ['Hide a source', 'Hides a source in a chosen scene', '**Scene** and **Source**'],
            [
              'Filter on or off',
              'Turns a filter on or off on a source',
              '**Source**, **Filter**, and **On** or **Off**',
            ],
            ['Save the replay', 'Saves the active Studio replay buffer', 'None'],
            [
              'Oops',
              'Cuts the stream delay like the Oops button',
              'Allowed only with **A chat command** set to **Mods only**, once per rule, cooldown at least 10 seconds',
            ],
            ['Recording on or off', 'Starts or stops local recording', '**Start** or **Stop**'],
            [
              'Say in chat',
              'Posts a line to chat (use `{name}` for sender)',
              'Message up to 300 characters',
            ],
            ['Wait', 'Pauses before running the next step', 'Delay 1 to 600 seconds'],
          ],
        },
      },
      {
        id: 'plugins',
        title: 'Third-party plugins',
        paras: [
          'Add visual effects, event actions, and custom panels safely in **Settings › Advanced › Plugins**. Every plugin runs inside strict walls so add-ons cannot read your files, login tokens, or network.',
        ],
        steps: [
          {
            t: 'Install from the Catalog',
            d: 'Browse the **Catalog** list, where Ferrocast signs the list and checks each file before installing. Click **Install**, or refresh with **Look at the catalog again**.',
          },
          {
            t: 'Install from a .zip file',
            d: 'Drop or pick a `.zip` file up to **2 MB** (max **20 files**, max **512 KB** per file). Allowed file types are `.json`, `.wgsl`, `.wasm`, `.html`, `.md`, `.txt`, and `.png`.',
          },
          {
            t: 'Review permissions and toggle',
            d: 'Before installing, check the listed permissions (shown as “Can …”). Then turn any plugin on or off from the installed list.',
          },
        ],
        bullets: [
          '**Effect.** Visual effects (`.wgsl` files) applied to scenes or sources. Adjust them with **Strength** and **Size or speed** sliders, with built-in loop limits.',
          '**Logic.** Event add-ons (`.wasm` files) with no file or network access. Each event is limited to about 20 million operations and 16 MB of memory, and pauses after 3 crashes in a row.',
          '**Panel.** Custom tool pages (`.html` files) inside a locked frame that blocks outside websites and scripts.',
          '**Action limits.** Logic and Panel plugins can ask to switch scenes, show or hide sources, or toggle filters. They can also save a replay, record, or say in chat. Limit: 10 steps per event and 30 steps a minute.',
        ],
        note: 'Launching in Safe Mode pauses all third-party plugins until you restart normally.',
      },
      {
        id: 'discord-webhook',
        title: 'Discord go-live post',
        paras: [
          'Announce your stream in Discord automatically using a free webhook link under **Settings › Discord › Go-live post**.',
        ],
        steps: [
          {
            t: 'Paste a Discord webhook URL',
            d: 'In Discord open **Server Settings › Integrations › Webhooks**, copy a webhook link (`https://discord.com/api/webhooks/...`), and paste it into Ferrocast. The link stays in your computer’s secure storage and never leaves in backups or logs.',
          },
          {
            t: 'Customize the message and test',
            d: 'Edit **Message** (1 to 1,500 characters using `{name}`, `{platform}`, `{title}`, and `{url}`). Toggle **Post when I go live** and **Ping @everyone**, click **Save**, and test with **Send test**.',
          },
        ],
        note: 'Webhook posts wait at least 30 minutes per platform between alerts so a brief drop does not post twice.',
      },
      {
        id: 'discord-bot',
        title: 'Ferrocast bot for Discord',
        paras: [
          'Connect the Ferrocast bot to your Discord server to post live stream cards that update when your stream ends. It can also give supporter roles automatically. This is part of Ferrocast Pro.',
        ],
        steps: [
          {
            t: 'Connect your server',
            d: 'Under **Settings › Discord › Ferrocast bot**, press **Connect server**. Finish approving the bot in your browser within 10 minutes.',
          },
          {
            t: 'Pick a live channel and role rules',
            d: 'Pick an announcement channel so live posts edit automatically with peak viewers and end time and skip duplicate webhook posts. Copy your member link page (up to 5,000 linked viewers). Add up to 10 role rules for subs, YouTube memberships, or minimum tips (kept forever or 1 to 366 days).',
          },
        ],
        note: 'Limit 1 Discord server per subscription. In Discord’s Server Settings › Roles, move the Ferrocast role above any perk roles you want the bot to assign.',
      },
      {
        id: 'music-and-now-playing',
        title: 'Music and now playing',
        paras: [
          'Show the song title and artist in Music overlays and react to live audio beats in **Settings › Music**.',
        ],
        bullets: [
          '**Song from a music player.** Under **Song from**, pick **Off** or **Music player**. **Music player** reads Spotify or Music on Mac, the system media player on Windows, or supported media players on Linux.',
          '**Song from a text file.** Pick **Text file** to read a `.txt` file up to 4 KB written by Snip or Tuna. Line 1 is the title, and line 2 is the artist. Click **Browse** or enter a full path.',
          '**Beat from.** Pick an audio source from Studio (or OBS). **Now playing** and **Music level** react live.',
        ],
        note: 'Music overlays stay hidden on stream until a song plays or audio is loud enough to trigger a beat. On macOS, allow Automation access if prompted for Spotify or Music.',
      },
    ],
    faq: [
      {
        q: 'Does a guest or producer need a Ferrocast account or download?',
        a: 'No. Both guests and a producer open the link you send in a phone or computer web browser with nothing to install.',
      },
      {
        q: 'Can my guest or producer see my IP address?',
        a: 'Yes, when connected directly. Both guest calls and Producer Seat use direct browser connections. Guest calls fall back to an encrypted Cloudflare relay server on strict networks, while Producer Seat has no relay.',
      },
      {
        q: 'What is the difference between a paired phone and the free web dashboard?',
        a: 'Both are free with a Ferrocast account. You sign in to the web dashboard yourself. Pairing a phone with a QR code also lets you invite up to 10 moderators without sharing your account. Moderating while your PC is off needs the Pro cloud bot.',
      },
      {
        q: 'Why does the Oops step only appear on one automation trigger?',
        a: 'To prevent accidental cuts on stream, the Oops step only works with chat command triggers set to Mods only. It can run once per rule, with at least a 10-second cooldown.',
      },
      {
        q: 'Can I still use Stream Deck if I stream straight from Studio without OBS?',
        a: 'Yes. Studio includes its own built-in OBS WebSocket v5 server under Studio settings › Advanced › Remote control, as well as Local API keys.',
      },
    ],
    related: [
      {
        href: '/docs/pro-and-account/',
        label: 'Pro and account',
        text: 'What stays free, Pro cloud tools, billing, and account sign-in.',
      },
      {
        href: '/docs/api/',
        label: 'Local API reference',
        text: 'Scopes, rate limits, endpoints, and OBS WebSocket support.',
      },
      {
        href: '/docs/settings-and-help/',
        label: 'Settings and help',
        text: 'Every Settings page, backups, Safe Mode, and common fixes.',
      },
      {
        href: '/docs/studio/',
        label: 'Studio guide',
        text: 'Scenes, sources, filters, mixing, and recordings.',
      },
    ],
    cta: {
      title: 'Connect tools your way',
      text: 'All local guest cameras, shortcuts, automations, plugins, API keys, and Discord webhooks are free in the desktop app.',
      secondary: { href: '/docs/api/', label: 'Read the local API' },
    },
  },
}
