import type { DocArea } from './types'

export const alertsAndOverlays: DocArea = {
  slug: 'alerts-and-overlays',
  page: 'docAlerts',
  icon: 'bell-ringing',
  blurb: 'Set up alerts, templates, sounds, overlays, widgets, themes, and Store packs.',
  doc: {
    h1: 'Alerts and overlays',
    lede: 'Set up alert rules, messages, and looks. Build overlays with widgets and effects, install Store packs, and fix silent alerts.',
    sections: [
      {
        id: 'alert-rules',
        title: 'Alert rules',
        paras: [
          'Alert rules decide which live events show an alert on your stream. Open **Alerts** in the sidebar to toggle events per platform, pick designs, and make custom rules.',
        ],
        table: {
          caption: 'Alert events by platform in Ferrocast',
          head: ['Platform', 'Events shown in Alerts', 'Good to know'],
          rows: [
            [
              'Twitch',
              'Follow, Sub & Resub, Gifted subs, Bits, Raid, Channel points',
              'All six event types can trigger alerts.',
            ],
            [
              'YouTube',
              'Member, Gifted members, Super Chat & Stickers, Jewels',
              'No live new-subscriber alert from YouTube.',
            ],
            ['Kick', 'Follow, Sub, Gifted subs, KICKs', 'Four event types can trigger alerts.'],
            ['Tips', 'Tip (confirmed payments only)', 'Includes Paid Menu tips.'],
            ['Facebook', 'None (chat only)', 'Does not trigger alert rules.'],
          ],
        },
        bullets: [
          '**Alert event types.** Ferrocast supports eight event types: follows, subscriptions, gifted subs, platform gifts, Super Chats, tips, raids, and channel point redemptions. Gift batches play one alert for the gifter.',
          '**Design slots.** Alert Designs use twelve slots: **Follow**, **Sub**, **Resub** (2 or more months), **Gift**, **Member**, **Bits**, **KICKs**, **Jewels**, **Tip**, **Super Chat**, **Raid**, and **Redeem**. Unstyled slots fall back to **Sub**, **Bits**, or **Tip**.',
          '**Shared rules split on save.** Editing a shared starter rule saves a separate platform copy like “Follow (Kick)”. Other platforms stay untouched, and the first matching turned-on rule plays.',
          '**Custom rules.** Limit platforms under **Plays on**, keeping at least one checked. Tick **Interrupt the alert on screen** to jump ahead of waiting alerts.',
        ],
      },
      {
        id: 'variations-and-conditions',
        title: 'Variations and minimum amounts',
        paras: [
          'Variations let one rule show special messages, sounds, or looks for bigger tips, longer resubs, or gift tiers. Add and reorder them on the right side of **Alerts** or **Designs**.',
        ],
        steps: [
          {
            t: 'Keep “Normal look” as the fallback',
            d: 'Every event starts with a default **Normal look**. It plays whenever no special variation matches the event.',
          },
          {
            t: 'Add special variations',
            d: 'Click **Add a variation** to add a special case. Each Alert Design event holds up to 10 looks (9 variations plus **Normal look**), while custom rules support up to 20.',
          },
          {
            t: 'Set “Plays when” rules and minimums',
            d: 'Pick up to 10 rules that must all match. Use **Amount at least** to set minimum tips, Bits, KICKs, Super Chats, or gift counts, or match a tier, platform, or viewer.',
          },
          {
            t: 'Break ties with priority and weight',
            d: 'Higher-priority variations win first. When two matching variations tie, weight (0 to 1,000) sets how often each is picked at random.',
          },
        ],
        note: 'Rules imported with “any” (match-any) conditions open read-only unless you press **Simplify to match-all rule**.',
      },
      {
        id: 'text-templates-and-filters',
        title: 'Text templates and filters',
        paras: [
          'Templates mix plain text with placeholders in curly braces to show live names, amounts, and messages. Templates cap at 2,000 characters, and final output caps at 4,000 characters.',
        ],
        bullets: [
          '**Built-in placeholders.** Ferrocast gives you 18 placeholders: `{name}`, `{user}`, `{platform}`, `{amount}`, `{currency}`, `{message}`, `{months}`, `{months_text}`, `{tier}`, `{gifter}`, `{count}`, `{count_text}`, `{value}`, `{unit}`, `{viewers}`, `{viewers_text}`, `{reward}`, and `{cost}`.',
          '**Counters and custom fields.** Use `{count:<name>}` to show any counter from [Bot counters](/docs/chat-and-bot/#counters-and-quotes). You can also use custom fields defined in a custom HTML alert.',
          '**Built-in filters.** Add filters after `|` inside braces: `{name|upper}`, `{name|lower}`, `{name|title}`, `{message|truncate:80}` (counts characters accurately across scripts), and `{message|default:"Thanks!"}`.',
          '**Plurals and braces.** Writing `{months} months`, `{count} subs`, or `{viewers} viewers` handles singular 1 automatically. Type `{{` and `}}` to show curly braces, and missing placeholders stay blank.',
        ],
      },
      {
        id: 'visuals-sounds-and-motion',
        title: 'Sounds, media, and motion',
        paras: [
          'Each look controls layout, artwork, sound, animation speed, and beat sync without writing code. Changes preview live in the centre.',
        ],
        bullets: [
          '**Layouts and offsets.** Switch between **Image above**, **Image left**, **Image right**, **Text over**, **Text only**, or **Custom**. You can shift the position from -300 to 300 px sideways or up and down.',
          '**Built-in artwork.** Choose **Character** for 8 Spark and Sparky SVG graphics, **Event icon**, or **None**. Or pick **Image, GIF or video** from your [media library](/docs/alerts-and-overlays/#media-library).',
          '**Built-in sounds.** Set built-in sound volume from 0 to 100%. Pick from **Crystal** (**Sparkle**, **Glint**, **Cascade**, **Bloom**, **Lift**, **Tally**, **Halo**, **Droplet**), **Felt** (**Kalimba**, **Marimba**, **Glow**, **Ember**, **Pebble**, **Feather**, **Hearth**, **Wink**), or **Classic** (**Sparkle**).',
          '**Animations.** Pick from 10 modern or 11 simple entrances (or None) and 9 modern or 9 simple exits (or None). Choose from 16 modern or 5 simple text reveals, or None.',
          '**Loops and particle bursts.** Add 13 continuous letter loops or 7 idle card motions. Pick from 7 particle bursts: **Match the entrance**, **Confetti**, **Sparks**, **Petals**, **Coins**, **Embers**, or **Stars** (or **None**).',
          '**Timing.** Set alert duration from 2 to 60 seconds and text delay from 0 to 3,000 ms in the slider. Simple mode sets entrance and exit lengths from 150 to 1,500 ms.',
          '**Beat sync.** Turn on **Impact sounds** or **Land on the beat** (70 to 170 BPM) to lock motion to your sound. Use **Find your sound’s tempo** to match the beat.',
        ],
        note: 'Older sound names (“Chime”, “Coin”, “Whoosh”, “Boing”, “Bass hit”) switch to newer sounds automatically. Older designs never lose sound.',
      },
      {
        id: 'custom-html-and-css',
        title: 'Custom HTML and CSS',
        paras: [
          'Turn on **Use custom HTML & CSS** in an alert variation, or **Use custom code** on a widget. You can then write custom HTML, CSS, and editable fields on your PC.',
        ],
        bullets: [
          '**Code size limits.** Custom HTML holds up to 20,000 characters (80,000 bytes). Custom CSS holds up to 20,000 characters, and widgets allow 64 KB (65,536 bytes) of total settings.',
          '**Custom fields.** Add up to 32 custom fields with 1 to 80 character labels and up to 20 menu choices. Streamers can change colours or text without editing code.',
          '**Safe isolated runner.** Custom alert and widget code runs in a locked space. It blocks `<script>` tags, `@import` rules, internet requests, and outside web links, so use custom fields or uploaded media instead.',
          '**Edit on your PC.** Writing and editing custom HTML and CSS happens on your streaming PC, not in phone or web dashboards.',
        ],
      },
      {
        id: 'reading-alerts-aloud',
        title: 'Reading alert messages aloud',
        paras: [
          'Text-to-speech reads alert messages aloud when both your main voice rules and that alert’s speech setting allow it. Built-in voices on your PC work for free.',
        ],
        steps: [
          {
            t: 'Turn on speech per look',
            d: 'Open a variation in **Alerts** or **Designs** and switch on **Read the message aloud**. You can set **Only for amounts of at least** so only bigger tips or cheers speak.',
          },
          {
            t: 'Set global voice rules',
            d: 'Open **Settings › Voices and TTS** to set **Minimum amount** and **Longest message** (10 to 500 characters). You can also toggle **Read the sender’s name** and blocked word filtering.',
          },
          {
            t: 'Approve before speaking (optional)',
            d: 'Turn on **Ask me first** under **Settings › Voices and TTS**. Waiting lines stay on **Home** until you click **Read it** or **Skip**.',
          },
        ],
        after: [
          'With Ferrocast Pro, you can pick **Ferrocast voices** in Hindi, Indian English, and US English. That covers up to 20,000 characters a month and 300 characters per line. If that limit runs out, Pro ends, or the server is unreachable, your PC’s voice takes over. Muting alerts skips speech so no characters are spent.',
        ],
      },
      {
        id: 'alert-queue-and-testing',
        title: 'Alert queue and tests',
        paras: [
          'Incoming alerts play one at a time in priority order, with a 600 ms gap between alerts. Queue controls live on **Home** and **Chat**, while tests run from **Home**, **Alerts**, and **Overlays**.',
        ],
        bullets: [
          '**Queue controls.** Use **Pause alerts** or **Resume alerts** to hold or restart alerts. Click **Skip** to stop the active alert, or **Clear queue** (**Clear waiting alerts**) to empty waiting ones. Mute turns off sound effects and spoken alerts.',
          '**Queue limits.** The queue holds up to 200 waiting alerts. Items waiting longer than 3 minutes fold into an info notice so your stream stays current.',
          '**Home test button.** Click **Test alert** on **Home** to run any of 8 sample alert types locally. This works even while offline.',
          '**Editor preview.** In **Alerts** or **Designs**, switch between **Play once** and **Live**. Test long text with **Long name**, or enter a **Test amount**.',
          '**Live stream tests.** Click **Clear queue** to drop waiting tests. Click **Send to stream** to show the test alert inside connected overlays.',
        ],
        note: '**Send to stream** needs at least one connected streaming site or Tips provider. While an alert plays, Studio pauses any waiting card in [Sponsor Desk](/docs/tips-and-earning/#sponsor-desk) until it ends.',
      },
      {
        id: 'event-log-and-quiet-alerts',
        title: 'Event log and quiet alerts',
        paras: [
          'The live event list on **Home** keeps recent alerts and lets you check why any event played or stayed quiet. Ferrocast records reasons for the last 500 events in your session.',
        ],
        bullets: [
          '**Check any event.** Click **Why did or didn’t this alert?** on a row to see every decision Ferrocast made. Jump to its rule with **Open the alert rule**, or fire it again with **Replay alert**.',
          '**Payment not confirmed.** Tips only alert once the payment is confirmed (captured). Pending, authorised, refunded, or disputed tips stay out of the queue.',
          '**Old events on reconnect.** Events loaded during a reconnect appear marked **Feed only**. They stay out of the alert queue so old alerts do not flood your screen.',
          '**Tests off or non-alert events.** Events that cannot raise alerts (like Facebook comments) never enter the queue. Test alerts also stay silent if blocked in settings.',
          '**No matching active rule.** The rule for that site and event may be off, unmatched by variation filters, or from a removed Store pack.',
          '**Paused queue or held speech.** Alerts wait while **Pause alerts** is on. Spoken text waits on **Home** when **Ask me first** is on or Panic mode paused speech.',
        ],
      },
      {
        id: 'overlays-and-stream-links',
        title: 'Overlays and stream links',
        paras: [
          'An overlay is a web canvas holding widgets and graphics synced over a private link. Create and manage overlays from **Overlays** in the sidebar.',
        ],
        steps: [
          {
            t: 'Create an overlay',
            d: 'Click **New overlay** and pick a size (**1080p**, **1440p**, **720p**, **Vertical** at 1080x1920, **Match my Studio**, or **Custom** from 320x180 to 7680x4320). Start from **Empty board**, **Just alerts**, **Just chat**, **Everything**, **From a theme**, or **Copy one** (auto-scales widgets).',
          },
          {
            t: 'Arrange items in the editor',
            d: 'Click **Edit layout** to open the editor and add up to 40 widgets or layers. Preview over selectable backdrops and test with **Test** and **Send to stream** in the bottom bar.',
          },
          {
            t: 'Add to Studio or OBS',
            d: 'On **Overlays**, press **Add to Studio** to drop the overlay into your Studio scene. Or press **Add to OBS** to add it to OBS Studio with OBS audio control on and monitoring muted.',
          },
          {
            t: 'Protect or reset your Stream URL',
            d: 'Copy **Stream URL** from **Overlays** or the editor top menu to add a browser source by hand. If a link ever leaks on stream, click **New URL…** to cut off the old link right away.',
          },
        ],
      },
      {
        id: 'overlay-widgets',
        title: 'Widgets on your overlay',
        paras: [
          'Open **Add** in the overlay editor to insert live widgets. They share controls for font, colour, border, shadow, and motion.',
        ],
        bullets: [
          '**Alerts and chat.** Add **Alert box**, **Chat box** ([layout and filters](/docs/chat-and-bot/#chat-overlay)), and **Chat highlight**. Highlighted messages stay pinned until dismissed or after 5 to 3,600 seconds.',
          '**Emote wall.** Add **Emote wall** for 5 to 120 emotes at 24 to 128 px with a 1 to 20 second lifetime. Choose **Bounce**, **Rain**, or **Fountain**.',
          '**Events and goals.** Add **Event list** for 1 to 15 recent events. Add **Goal bar** and link a goal from **Community › Goals**.',
          '**Counters and viewers.** Add **Counter** for live followers or paid subs (total or per platform, with optional bar). Add **Viewer count** for total or per-platform viewers.',
          '**Stream label.** Reads 28 stats across **Latest**, **This stream**, **This month** (with timezone picker), **All time**, and **Hype train**. Hype train supports `{value}`, `{level}`, `{count}`, `{timer}`, `{contributors}`, and `{latest}`.',
          '**Hype train timer.** Tracks combo trains using **Window** (10 to 3,600 seconds) and **Grow** (1 to 600 seconds). Set **Max timer** up to 7,200 seconds and **Events to start** from 1 to 50.',
          '**Polls, giveaways, and credits.** **Poll** and **Giveaway** mirror live runs from **Community**. **End credits** scrolls up to 200 rows at 20 to 300 px/s across **Followers**, **Subscribers**, **Gifters**, **Bits & tips**, **Raiders**, and **Moderators**.',
        ],
        note: 'Ferrocast has no spin-wheel widget (use **Giveaway**). Live speech captions are a **Captions** source in **Studio**, and sponsor cards live in Studio’s [Sponsor Desk](/docs/tips-and-earning/#sponsor-desk).',
      },
      {
        id: 'overlay-layers-and-effects',
        title: 'Layers and overlay effects',
        paras: [
          'Alongside live widgets, **Add** includes static graphics, timers, music visuals, animated backgrounds, and sound effects. They all run directly inside your overlay.',
        ],
        bullets: [
          '**Text and socials.** **Text** shows fixed titles or headings. **Social rotator** cycles up to 8 social handle lines or your `{socials}` list.',
          '**Pictures and video.** Place uploaded images with **Picture** or looping clips with **Video**. Add an optional **Mac copy** (HEVC video) for transparent backgrounds on macOS.',
          '**Countdown timers.** Insert **Countdown**, **Ring timer**, or **Bar timer**. Choose from 7 clock looks: **Digital**, **Thin**, **Ring**, **Bar**, **Flip**, **Roll**, and **Words**.',
          '**Frames and shapes.** Frame cameras with **Webcam frame** (includes a Live tag) or **Frame**. Draw accents using **Box**, **Circle**, and **Line**.',
          '**Motion background.** Renders 15 animated presets: **Hex pulse**, **Night drive**, **Wasteland**, **Circuit**, **Neon tunnel**, **Night dunes**, **Lava forge**, **Arena lights**, **Code rain city**, **Orbit**, **Deep sonar**, **Confetti**, **Embers**, **Snow**, and **Sparkles**.',
          '**Music visualizer.** Shows **Wave** or **Heartbeat** visuals while song info from **Settings › Music** is playing.',
          '**Screen sound.** Plays short sounds (**Whoosh**, **Riser**, **Impact**, **Tick**, **Chime**, **Glitch**) or background loops (**Rain**, **Wind**, **Soft pad**, **City at night**) when a scene appears. Add optional last-10-second ticks and lower music volume while it plays.',
        ],
      },
      {
        id: 'goals',
        title: 'Stream goals',
        paras: [
          'Stream goals track progress toward follower, subscriber, tip, Bit, or custom targets live. Create and manage goals under **Community › Goals** in the sidebar.',
        ],
        steps: [
          {
            t: 'Create a goal',
            d: 'Choose a kind (**Follows**, **Subs**, **Tips**, **Bits**, or **By hand**) and enter a title up to 80 characters. Set starting and target amounts (plus currency for tip goals), and pick an optional end date.',
          },
          {
            t: 'How live events count',
            d: 'Matching live events add automatically while a goal is active. Gifted sub batches add the gifted count, KICKs count with Bits, and tip goals count confirmed payments in that currency. Test alerts and reconnected old events never count.',
          },
          {
            t: 'Show on stream',
            d: 'Add a **Goal bar** widget in any overlay and select your goal. For a public bar on your tip page updated by confirmed payments, set up the Pro [tip page goal](/docs/tips-and-earning/#tip-goal-page).',
          },
        ],
      },
      {
        id: 'themes-and-design-editor',
        title: 'Themes and the design editor',
        paras: [
          'Built-in themes and designs let you change the look of alerts, overlays, and widgets under **Designs** in the sidebar. You can also copy them into custom designs.',
        ],
        bullets: [
          '**Browse and filter.** Switch across **Themes**, **Alerts**, **Widgets**, and **My designs**. Filter by style (**Minimal**, **Bold**, **Retro**, **Playful**, **Tech**, **Cozy**) or motion (**Any motion**, **Calm**, **Lively**). Hover or tap any card to preview.',
          '**Use or Duplicate.** Click **Use** on a theme or alert design to apply it. Built-in designs stay locked with the Ferrocast mark until you click **Duplicate** to make an editable copy.',
          '**Import designs.** Open **Import** in **Designs** and click **Import a .ferrodesign**. Files hold up to 100 MB total, 10 designs, 300 items, and 50 MB per media file.',
          '**Other imports and exports.** You can also pick **StreamElements**, **Asset pack** (`.zip` up to 400 MB), or **Find in OBS**. Export any custom design as a `.ferrodesign` file with no scripts.',
          '**Styling widgets.** Built-in widget looks include **Molten**, **Daylight**, **Arcade**, **Minimal**, **Sticker**, **Clean glass**, **Solid minimal**, and **Bold streamer**. You can override styles per widget in the overlay editor.',
        ],
      },
      {
        id: 'store',
        title: 'The Store',
        paras: [
          'The **Store** lets you browse and install community-made themes, alert designs, widgets, overlays, and plugins inside Ferrocast. No manual file copying is needed.',
        ],
        bullets: [
          '**Filter by safety and fit.** Browse **All**, **Themes**, **Alerts**, **Widgets**, **Overlays**, **Plugins & Shaders**, **Installed**, and **Saved**. Filter by **Pure data** or **Sandboxed**, and check the **Runs smooth on this PC** badge before installing.',
          '**Checked before opening.** Ferrocast checks every Store download offline to verify the file is genuine and unchanged before opening it.',
          '**Install, Update, Uninstall, and Undo.** Manage packs from **Store**, and confirm before installing browser `ferrocast://` links. When a theme added overlays or changed your alert, **Undo** asks before removing those overlays and restoring your prior alert.',
          '**Removed packs.** If a Store pack is withdrawn for safety, its items stop firing alerts. Ferrocast shows a warning so you can uninstall it.',
        ],
        note: 'To share your own pack, follow the Store guide on the Ferrocast website or check the [API docs](/docs/api/).',
      },
      {
        id: 'light-and-dark-overlays',
        title: 'Light and dark overlays',
        paras: [
          'Ferrocast offers both light and dark widget styles. It also includes a **Light overlays** switch for lighter animations and steadier stream performance.',
        ],
        bullets: [
          '**Light vs dark themes.** Dark styles include **Molten**, **Arcade**, **Minimal**, **Solid minimal**, and **Bold streamer**. Light styles include **Daylight**, **Sticker**, and **Clean glass** to match bright games.',
          '**Editor backdrop preview.** In **Alerts**, **Designs**, and **Overlays**, use **Preview over** to check text contrast. Switch between **Mixed arena**, **Bright snow**, **Dark night**, **Checker**, or a local image (up to 10 MB).',
          '**Light overlays performance toggle.** Open **Settings › Going live** and turn on **Light overlays** if animations drop frames in OBS. Overlays fade with lighter motion on stream.',
        ],
      },
      {
        id: 'media-library',
        title: 'Your media library',
        paras: [
          'Your media library stores custom images, sounds, and videos on your PC so alerts and overlays load without the internet. Upload files inside any media picker in **Alerts**, **Designs**, or **Overlays**.',
        ],
        table: {
          caption: 'Supported custom media formats and upload limits',
          head: ['Media type', 'Allowed formats', 'Max size'],
          rows: [
            ['Images', 'PNG, JPEG, GIF, WebP (SVG uploads blocked)', '10 MB'],
            ['Sounds', 'MP3, OGG, WAV', '5 MB'],
            ['Videos', 'WebM, MP4 (plus optional HEVC MP4 Mac copy with transparency)', '50 MB'],
            ['Asset packs', 'ZIP file imported from Designs › Import › Asset pack', '400 MB'],
          ],
        },
        note: 'Ferrocast checks media files on upload and skips duplicate copies. The media picker has no Delete button yet.',
      },
    ],
    faq: [
      {
        q: 'Why does YouTube have no new-subscriber alert rule?',
        a: 'YouTube does not send live new-subscriber events to streaming apps. YouTube alert rules cover channel members, gifted memberships, Super Chat, Super Stickers, and Jewels.',
      },
      {
        q: 'Do individual viewers who receive gifted subs trigger separate alerts?',
        a: 'No. Only the gifter’s gift batch triggers an alert and counts toward goals. This stops large gift bombs from flooding chat and alerts.',
      },
      {
        q: 'Can I preview and edit alerts without going live or signing in?',
        a: 'Yes. Press Test alert on Home, or use Play once and Live in the alert designer offline. You only need a connected platform or Tips setup to use Send to stream on live overlays.',
      },
      {
        q: 'What happens if I use my own transparent WebM video on a Mac?',
        a: 'Add a Mac copy (an HEVC MP4 video with a transparent background) beside your WebM video in the media picker. That keeps transparency working on Safari and macOS overlays.',
      },
      {
        q: 'Why did clicking Reset or changing one rule not change Twitch and Kick together?',
        a: 'Starter rules begin shared. Once you edit a shared rule for one site, Ferrocast splits a copy for that site. The other site stays untouched.',
      },
      {
        q: 'How do I stop an overlay link if I accidentally showed it on stream?',
        a: 'Open Overlays, select New URL… on that overlay, and confirm. The old private link stops working right away, and you can update the source in Studio or OBS.',
      },
    ],
    related: [
      {
        href: '/docs/studio/',
        label: 'Studio',
        text: 'Add overlays, Captions, and audio sources inside Ferrocast Studio.',
      },
      {
        href: '/docs/chat-and-bot/',
        label: 'Chat and bot',
        text: 'Set up chat widgets, polls, giveaways, counters, and chat text-to-speech.',
      },
      {
        href: '/docs/tips-and-earning/',
        label: 'Tips and earning',
        text: 'Set up Razorpay, Ko-fi, Stripe, Paid Menu sounds, and Studio Sponsor Desk.',
      },
      {
        href: '/docs/pro-and-account/',
        label: 'Pro and Ferrocast account',
        text: 'Compare free local tools with optional Pro features like Ferrocast voices.',
      },
    ],
    cta: {
      title: 'Set up your stream alerts',
      text: 'Pick a built-in look, test alerts offline on Home, and add your overlay to Studio or OBS.',
      secondary: { href: '/docs/going-live/', label: 'Connect your platforms' },
    },
  },
}
