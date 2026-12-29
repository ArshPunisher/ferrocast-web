import type { DocArea } from './types'

export const goingLive: DocArea = {
  slug: 'going-live',
  page: 'docLive',
  icon: 'broadcast',
  blurb: 'Connect platforms, multistream, set stream quality, record, schedule, and use Oops.',
  doc: {
    h1: 'Going live and recording',
    lede: 'Connect Twitch, YouTube, Kick, and custom servers, multistream, and set stream quality. You can also use stream delay and Oops, record locally, and recover safely.',
    sections: [
      {
        id: 'connecting-platforms',
        title: 'Connecting platforms and stream keys',
        paras: [
          'Link your streaming accounts once under **Settings › Platforms**. Ferrocast handles stream keys for you without pasting keys into settings.',
        ],
        steps: [
          {
            t: 'Sign in through your platform',
            d: 'Choose **Connect** beside **Twitch**, **YouTube**, **Kick**, or **Facebook**. Twitch shows a short code to confirm in your browser. YouTube, Kick, and Facebook open their own sign-in window.',
          },
          {
            t: 'Let Ferrocast manage broadcasts and keys',
            d: 'Ferrocast gets stream keys straight from each platform safely, never as plain text. For YouTube, it reuses an open live or upcoming broadcast, or makes a new one when needed.',
          },
        ],
        note: 'To stream to custom servers, X, or Instagram, add them as custom destinations. Paste your server address and stream key there.',
      },
      {
        id: 'go-live-panel-and-multistream',
        title: 'Go live panel and multistream',
        paras: [
          'Turn platforms on or off from **Go live to** in Studio or the **Go live** screen. Drag rows to set priority order, and add or stop destinations while live.',
        ],
        steps: [
          {
            t: 'Toggle destinations before you start',
            d: 'Switch on each platform or custom server you want in your stream. Drag rows up or down so lower-priority ones sit at the bottom in case **Upload protection** pauses one.',
          },
          {
            t: 'Add or stop destinations mid-stream',
            d: 'Turn a platform switch on or off while live without cutting the rest of your stream. If a new destination needs a video setting that clashes with your running stream, Ferrocast warns you first.',
          },
        ],
        note: 'Turning off the last active destination warns you first because stopping it ends the live broadcast.',
      },
      {
        id: 'custom-destinations',
        title: 'Custom servers, SRT, RIST, WHIP',
        paras: [
          'Stream to up to 8 custom servers alongside your connected accounts. Use `RTMP`, `RTMPS`, `SRT`, `SRTLA`, `RIST`, or `WHIP`, or paste stream keys for **X**, **Instagram**, and **Facebook**.',
        ],
        bullets: [
          '**Protocols supported.** Enter `rtmp://`, `rtmps://`, `srt://`, `srtla://`, `rist://`, or `https://` WHIP addresses. Stream keys and secrets are saved in your computer’s keychain or secret store.',
          '**Passphrases, IDs, and tokens.** `SRT` destinations take an optional passphrase and stream ID, and `WHIP` takes an optional bearer token. `RIST` takes an optional passphrase or login password.',
          '**Combine network connections.** `rist://` and `srtla://` addresses can send over multiple network connections at once using **Send over**.',
          '**Test before going live.** Click **Test connection** on a custom server to test the connection and delay without going live publicly.',
        ],
        note: '`SRT`, `SRTLA`, `RIST`, and `WHIP` work from Ferrocast Studio’s main canvas only. They do not work in OBS mode or on the vertical canvas.',
      },
      {
        id: 'per-platform-stream-info',
        title: 'Titles, categories, tags, and thumbnails',
        paras: [
          'Set one shared **Everywhere** title, game, and tags inside **Stream info**. You can also edit each connected platform tab individually before or during your stream.',
        ],
        bullets: [
          '**Platform limits.** Titles hold up to 140 characters (100 on YouTube), with up to 10 tags and a stream language.',
          '**YouTube extras.** The **YouTube** tab adds a description box up to 5,000 characters. You can also upload a JPEG or PNG thumbnail up to 50 MB, with an option to shrink oversized files.',
          '**Presets and history.** Save reusable combinations as **Presets**, or reload recent titles and categories from **History** in one click.',
        ],
      },
      {
        id: 'vertical-destinations',
        title: 'Vertical destinations',
        paras: [
          'Stream tall portrait video to **YouTube** (Shorts live) and custom `RTMP` or `RTMPS` servers alongside your wide stream.',
        ],
        bullets: [
          '**Send the Studio vertical canvas.** Build a 1080x1920 layout in [Vertical canvas](/docs/studio/#vertical-canvas), or connect Aitum Vertical when using OBS. Then switch on vertical destinations under **Vertical** in Go live.',
          '**Cut automatically from your wide stream.** Ferrocast can cut the upright picture from your wide stream. Pick **Camera on top**, **Small camera**, **Half and half**, or **Game only**. Ferrocast downloads and verifies FFmpeg to crop and stack your wide feed live.',
        ],
        note: 'On YouTube, Ferrocast creates and reuses a separate vertical broadcast automatically rather than overwriting your main wide stream.',
      },
      {
        id: 'stream-quality-and-encoders',
        title: 'Quality, encoders, and live changes',
        paras: [
          'Pick a ready-made quality preset, or tune size, frame rate, bitrate, and encoder globally or per platform. You can also set up Twitch **Music-free VOD** audio tracks.',
        ],
        bullets: [
          '**Global quality presets.** Open **Studio settings › Stream quality**. Pick **Smooth** (720p at 4.5 Mbps), **Sharp** (canvas size at 6 Mbps), **Max** (canvas size at 12 Mbps), or **Your own**.',
          '**Custom stream settings.** With **Your own**, set bitrate (500 to 60,000 kbps), **Rate control** (**Steady** or **Varies**), and 96 to 320 kbps audio. Also set **Keyframe every** (1, 2, 4 seconds, or Auto), **Profile**, **Send at**, and **Scaling**.',
          '**Encoders and B-frames.** Pick hardware or software `x264`, plus `HEVC` or `AV1` where supported. **B-frames** appears on the Mac hardware encoder only.',
          '**Per-platform overrides.** Open any destination’s settings to keep **Match main**, or pick **Set my own** for size, fps, bitrate, and codec. Twitch (6,000 kbps) and Kick (8,000 kbps at 1080p) limits apply unless **Stream above platform bitrate limits** is turned on.',
          '**Extra qualities and live switching.** Turn on **Enhanced Broadcasting** on Twitch (starts on your next stream) or **Simulcast** on `WHIP` (adds a 720p stream). Changing one destination’s quality while live swaps within 3 seconds at the next keyframe without cutting other platforms.',
          '**Twitch VOD track.** Enable **Studio settings › Advanced › Music-free VOD** (track 2 or higher). Keep music on track 1 only so live viewers hear it without muting your Twitch VOD.',
        ],
      },
      {
        id: 'optimize-and-upload-test',
        title: 'Optimize and upload check',
        paras: [
          'Measure your computer’s encoder speed and internet upload headroom offline so Ferrocast can pick safe quality settings without guessing.',
        ],
        steps: [
          {
            t: 'Run Set up for me (Optimize)',
            d: 'Open **Optimize** (**Set up for me**) to test hardware and `x264` encoders at target sizes alongside your upload speed. It finishes in about 20 to 30 seconds completely offline from viewers.',
          },
          {
            t: 'Confirm with automatic rollback protection',
            d: 'When applied, a 30-second bar lets you **Keep** or undo the change. Ferrocast also watches your first minute live and offers an immediate undo if frames drop or lag.',
          },
          {
            t: 'Test upload speed alone',
            d: 'Use **Upload** for a quick ~8-second speed test, reserving 20% upload headroom. It uses Twitch bandwidth-test mode if Twitch is on, or Cloudflare otherwise.',
          },
        ],
      },
      {
        id: 'auto-quality-and-reconnect',
        title: 'Auto quality, protection, and reconnect',
        paras: [
          'Stay live during brief Wi-Fi dips or congestion with automatic bitrate scaling, destination pausing, backup servers, and fast reconnects.',
        ],
        bullets: [
          '**Auto quality.** On by default in Studio, it lowers bitrate in 15% steps down to 40% when upload struggles. Then it raises it by 10% every 30 calm seconds.',
          '**Upload protection triggers.** When two or more destinations are live, Ferrocast watches for slowdowns. It triggers if speed drops below 70% (50% to 95%). It also triggers if frames skip for 4 seconds (2 to 30 seconds).',
          '**Pausing and returning.** When triggered, Ferrocast pauses the bottom or chosen destination. It restores it after 10 calm seconds and a 60 to 600 second wait. The last live destination is never paused.',
          '**Reconnecting and backups.** Per-destination reconnects retry starting at 1 to 30 seconds up to 600 seconds. A **Backup** destination starts after the primary drops for 10 seconds and stops 10 seconds after recovery.',
          '**Global reconnect.** Global **Reconnect by itself** retries 1 to 10,000 times every 1 to 60 seconds. It switches network connections automatically unless you pin one.',
          '**Lighter stream.** An optional fallback scales `RTMP` streams to 720p (3,000 kbps max) over congested routes. It tests full quality again every 2 to 20 minutes.',
        ],
      },
      {
        id: 'stream-delay',
        title: 'Stream delay',
        paras: [
          'Hold live video and audio in memory for seconds or minutes before sending. That stops viewers from reacting to your screen right away.',
        ],
        steps: [
          {
            t: 'Enable Delay the stream',
            d: 'Open **Studio settings › Advanced › Stream delay** and turn on **Delay the stream**. Set **Delay by** from 1 to 1,800 seconds.',
          },
          {
            t: 'Set the memory limit',
            d: 'Choose **Memory limit** from 16 to 4,096 MB (default 256 MB). Changes take effect on your next stream.',
          },
        ],
      },
      {
        id: 'oops-button',
        title: 'The Oops button',
        paras: [
          'Hide an accidental moment before viewers see it. One press dumps the unsent delay buffer and holds a dark, silent screen until live video catches up.',
        ],
        steps: [
          {
            t: 'Turn on Oops before streaming',
            d: 'In **Studio settings › Advanced › Stream delay**, turn on **Oops button**. It needs at least 5 seconds of delay, and sets 8 seconds if yours is shorter. It also turns off B-frames and starts on your next stream.',
          },
          {
            t: 'Trigger Oops by button, hotkey, or chat',
            d: 'Press **Oops** in the Studio bar, or use the **Oops: take back the last seconds** global shortcut. You can also add an **Automations** rule using **Oops**. That works for mod or streamer chat commands with a 10-second minimum cooldown, one per rule.',
          },
        ],
        bullets: [
          '**What it hides.** Every buffered frame still inside the delay window on delayed destinations (up to the next keyframe). It counts down **Back in** seconds while live video catches up.',
          '**What it does not hide.** Anything older than your delay window that already reached viewers. Your local recording and Replay buffer on disk also keep the unedited footage.',
        ],
        note: 'The Oops button works in Ferrocast Studio only and is hidden when streaming with **Picture from** set to **OBS**.',
      },
      {
        id: 'recording-and-replay-buffer',
        title: 'Recording and replay buffer',
        paras: [
          'Save local video files and a rolling replay buffer at the same time while streaming. Record up to 6 separate audio tracks with crash-safe **MKV** files.',
        ],
        bullets: [
          '**Recording quality.** Under **Studio settings › Recording**, choose **Same as stream**, **High**, **Balanced**, **Lossless** (no quality loss, huge files), or **Your own**.',
          '**Sharing the live encoder.** **Same as stream** reuses the live encoder at almost no extra load. It uses a second encode for **Stream only**/**Recording only** visibility, Twitch **Music-free VOD** track 2+, or Oops B-frames.',
          '**Formats and audio tracks.** Record in **MP4**, **MOV**, or **MKV**. Convert **MKV** to **MP4** automatically when done, or later with **Remux a recording**. Record and name tracks 1 to 6 (**MP4**/**MKV**).',
          '**File splitting, naming, and controls.** Split files by minutes (0 to 1,440) or MB (0 to 1,000,000). Name files with tokens like `%CCYY`, `%MM`, `%DD`, `%hh`, `%mm`, `%ss`, `%FPS`, and `%CRES`. While recording, use **Pause**, **Resume**, **Add a chapter** (**MP4**/**MOV**), or **Start a new file**.',
          '**Replay buffer.** Keep the last 5 to 21,600 seconds rolling in memory (64 to 1,000,000 MB limit, **MP4**, **MKV**, or **MOV**). Save clips or run [Instant replay](/docs/studio/#instant-replay-and-freeze) without recording all day.',
        ],
      },
      {
        id: 'test-checks-and-health',
        title: 'Test checks, health, and viewers',
        paras: [
          'Test custom servers and upload headroom before going live. While on air, track per-platform bitrate, dropped packets, and combined live viewer counts.',
        ],
        bullets: [
          '**Pre-stream tests.** Click **Test connection** on custom servers to check connection and delay, or **Optimize** for offline encoder tests. Click **Upload** for an ~8-second speed test (uses Twitch bandwidth-test mode when Twitch is active). To test live privately, set YouTube visibility to **Private** or **Unlisted**.',
          '**Live health and viewers.** Each destination row shows live status, upload bitrate, and dropped-packet warnings. Top bar badges show each platform’s status and viewer count, and Home shows your combined total.',
        ],
      },
      {
        id: 'planned-streams-and-discord',
        title: 'Planned streams and Discord posts',
        paras: [
          'Create scheduled shows ahead of time across platforms, and post automatic go-live announcements to your Discord server.',
        ],
        bullets: [
          '**Planned streams.** Add up to 50 upcoming dates in **Schedule** (**Planned streams**). Ferrocast creates matching broadcasts on YouTube and Facebook (auto-start and auto-stop stay off). It also alerts you 1 to 1,440 minutes before airtime.',
          '**Discord go-live webhook.** Paste a Discord server webhook address under Discord settings (free, 30-minute cooldown per platform). Write up to 1,500 characters using `{name}`, `{platform}`, `{title}`, `{url}`, and optional `@everyone`, then click **Send test**.',
          '**Discord bot (Pro).** Turning on the **Discord** bot in **Ferrocast Pro** takes over go-live announcements automatically.',
        ],
      },
      {
        id: 'going-live-with-obs',
        title: 'Going live with OBS',
        paras: [
          'Keep your OBS scenes while using Ferrocast to multistream, protect uploads, manage titles, and send vertical streams. On the **Studio** page, set **Picture from** to **OBS**.',
        ],
        steps: [
          {
            t: 'Connect OBS WebSocket automatically',
            d: 'Ferrocast reads OBS’s local WebSocket settings automatically. It checks OBS health (Dropped %, Bitrate, CPU, and Disk free) every 5 seconds.',
          },
          {
            t: 'Point OBS at Ferrocast in one click',
            d: 'Click **Point OBS at Ferrocast** so OBS sends video through Ferrocast to Twitch, YouTube, Kick, and custom `RTMP` servers. Click **Restore** anytime to switch OBS back to its previous server. Ferrocast also detects **Aitum Multistream** and integrates with **Aitum Vertical**.',
          },
        ],
        note: 'Direct `SRT`, `SRTLA`, `RIST`, and `WHIP` servers, plus the **Oops** button, require Ferrocast Studio mode. They are turned off when running from OBS.',
      },
      {
        id: 'crash-recovery-and-ending',
        title: 'Crash recovery and ending streams',
        paras: [
          'Recover if Ferrocast closes unexpectedly while streaming, and end broadcasts safely with optional confirmation and delayed stop.',
        ],
        bullets: [
          '**After a crash.** Reopening Ferrocast loads your scenes and restarts active **Recording** and **Replay buffer** outputs. Choose **Start in Safe Mode** in Standby to skip that. Live streaming stays paused so you choose when to reconnect.',
          '**Ending a stream.** Enable **Ask first** in settings to confirm before cutting live outputs. On **Full show** schedules with a **Stop delay**, the status bar counts down. Click **Stop now** to end right away or skip the wait.',
        ],
      },
    ],
    faq: [
      {
        q: 'Do I have to paste Twitch, YouTube, or Kick stream keys?',
        a: 'No. Connect an account under **Settings › Platforms**. Ferrocast gets keys straight from the platform and keeps them out of plain text.',
      },
      {
        q: 'Can I turn a platform on or off while I am already live?',
        a: 'Yes. Toggle individual destinations in **Go live to** while streaming without stopping other platforms. If the new destination needs a different main video setting, Ferrocast warns you first.',
      },
      {
        q: 'Why is the Oops button greyed out or missing?',
        a: 'Oops requires Ferrocast Studio mode (not with **Picture from** set to **OBS**). Turn it on in **Studio settings › Advanced › Stream delay** before going live, with at least 5 seconds of delay. It starts working on your next stream.',
      },
      {
        q: 'Does Oops delete anything from my local recording?',
        a: 'No. Oops clears only the unsent stream delay buffer going out to live viewers. Your local recordings and Replay buffer keep the complete footage.',
      },
      {
        q: 'Does Ferrocast have a single simulated test stream for every platform?',
        a: 'No, there is no single test stream across all platforms. Use **Test connection** on custom servers or **Optimize** for offline encoder tests. Use **Upload** for a speed test (uses Twitch’s bandwidth-test mode when Twitch is active). You can also stream to a **Private** or **Unlisted** YouTube broadcast.',
      },
    ],
    related: [
      {
        href: '/docs/studio/',
        label: 'Studio setup',
        text: 'Build scenes, add sources and filters, set up Studio sound, and lay out the vertical canvas.',
      },
      {
        href: '/docs/clips-and-reels/',
        label: 'Clips and Reels',
        text: 'Turn saved replays and recordings into trimmed clips, captioned highlights, and vertical reels.',
      },
      {
        href: '/docs/chat-and-bot/',
        label: 'Chat and bot',
        text: 'Set up chat commands like `!clip` and mod triggers alongside automations.',
      },
      {
        href: '/docs/guests-and-control/',
        label: 'Guests and control',
        text: 'Add browser guests, Producer seat controls, automations, and global shortcuts.',
      },
    ],
    cta: {
      title: 'Turn broadcasts into highlights',
      text: 'Clip live moments and cut vertical videos in the Clips and Reels guide.',
    },
  },
}
