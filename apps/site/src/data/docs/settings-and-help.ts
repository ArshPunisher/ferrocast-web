import type { DocArea } from './types'

export const settingsAndHelp: DocArea = {
  slug: 'settings-and-help',
  page: 'docSettings',
  icon: 'gear-six',
  blurb: 'Install Ferrocast, adjust settings, back up setups, and fix common issues.',
  doc: {
    h1: 'Settings, backups, and help',
    lede: 'Install Ferrocast on Mac, Windows, or Linux, and learn every Settings page. Manage backups, privacy reports, Safe Mode, and common fixes.',
    sections: [
      {
        id: 'installing-ferrocast',
        title: 'Installing on Mac, Windows, Linux',
        paras: [
          'Download installers for macOS, Windows, and Linux from the Ferrocast download page (`ferrocast.clearcraftlabs.com/download/`).',
        ],
        bullets: [
          '**macOS install.** Download the `.dmg` file for Apple Silicon (M1 and later) or Intel Macs, and drag Ferrocast into Applications. Only the `.dmg` is on the download page, though a Homebrew cask exists in the source repository.',
          '**First Mac launch.** Because the app is not signed with Apple yet, macOS blocks it the first time. Open **System Settings › Privacy & Security** and choose **Open Anyway**.',
          '**Windows.** Works on 64-bit Windows 10 and 11 via the **Microsoft Store** or the `-setup.exe` installer. No admin rights are needed, and there is no winget package. If Windows SmartScreen warns you, choose **More info**, then **Run anyway**.',
          '**Linux (Beta).** Marked **Beta** on the download page (“Linux support is still being built, so you may run into some bugs”). Needs 64-bit x86_64 Linux (Ubuntu 22.04, Debian 12, Fedora 36, or newer).',
          '**Linux packages.** Pick `.AppImage` (run `chmod +x` first, requires `fuse3`), `.deb`, `.rpm`, or the terminal install script on the download page.',
        ],
        note: 'On Linux with X11, you capture a whole display. On Wayland, your desktop’s own picker shares a screen or a window, and needs GStreamer’s PipeWire plugin. There is no ARM build yet, and Virtual Camera needs `v4l2loopback` installed.',
      },
      {
        id: 'first-run-setup',
        title: 'First-run setup',
        paras: [
          'When Ferrocast opens on a new computer, a setup guide checks your hardware and sets picture quality. It can also import existing setups.',
        ],
        steps: [
          {
            t: 'Import or start fresh',
            d: 'Import a local scene collection from **OBS** or **Streamlabs**, or choose to start fresh.',
          },
          {
            t: 'Camera & mic check',
            d: 'Preview your camera feed, check live microphone levels, and turn on noise reduction if you want.',
          },
          {
            t: 'Pick your main use',
            d: 'Select **Streaming** (for platforms, alerts, and recording) or **Recording only** (skips platform connection at the end).',
          },
          {
            t: 'Picture size and smoothness',
            d: 'Matches your screen size up to 4K, 1440p, 1080p, or 720p, and picks 60 fps or 30 fps. It also picks a hardware encoder and target bitrate.',
          },
          {
            t: 'Connect platforms',
            d: 'Sign in to **Twitch**, **YouTube**, or **Kick** (or skip for later). Finishing setup creates a “Main” overlay with the default alert look.',
          },
        ],
      },
      {
        id: 'settings-pages',
        title: 'App Settings pages',
        paras: [
          'Open **Settings** from the left sidebar gear icon. All 12 pages are grouped into three sections with live search at the top.',
        ],
        bullets: [
          '**You › Account and Pro.** Plan status, Ferrocast account sign-in or sign-out, promo or restore codes, billing links, and **Cloud mode** sync.',
          '**You › Platforms.** Connect, reconnect, or disconnect **Twitch**, **YouTube**, **Kick**, and **Facebook**.',
          '**Streaming › Going live.** **OBS** connection setup, **Light overlays**, and **Main currency**.',
          '**Streaming › Voices and TTS.** Enable read-aloud TTS, filtering rules, computer or Pro voices, and chat TTS.',
          '**Streaming › Music.** Configure **Now playing** song tracking and live **Beat from** audio input.',
          '**Streaming › Automations.** Manage up to 50 “When X, do Y” rules.',
          '**Streaming › Discord.** Free go-live webhooks and the Pro Ferrocast Discord bot.',
          '**App › Appearance.** Dashboard themes, **Match system**, text size, row spacing, and accessibility.',
          '**App › Start and updates.** Version and updates, **Never update while I’m live**, login start, and **Keep running in the tray when the window closes**.',
          '**App › Other devices.** Home Wi-Fi links (**Make a link**), local network API keys toggle, and Pro phone or mod pairing.',
          '**App › Backups and data.** `.ferropack` export and import, local backups, Pro **Cloud backups**, **Crash reports**, and **Stream reports**.',
          '**App › Advanced.** Private **Support report** zips, **Local API keys**, and **Plugins**.',
        ],
      },
      {
        id: 'studio-settings-pages',
        title: 'Studio settings pages',
        paras: [
          'Click the gear icon inside **Studio** to open **Studio settings**. It holds settings for video encoding, audio, scenes, and global shortcuts.',
        ],
        bullets: [
          '**Stream quality.** Choose Hardware or Software (x264) encoder, video bitrate, rate control, key frames, profile, B-frames, a smaller size to send, and audio quality.',
          '**Audio.** Set monitoring output (**Hear sounds on**), Studio sample rate (48,000 Hz), **True peak meters**, and **Low latency sound**.',
          '**Picture.** Set canvas width and height, FPS, and color options.',
          '**Recording.** Pick recording folder, quality preset, file format or remuxing, replay buffer length, and chapter or split options.',
          '**Shortcuts.** Set up to 4 global keys per Studio action and search existing shortcuts.',
          '**General.** Control Studio warnings, prompts, and **Hide notifications**. Turning **Hide notifications** on hides banners and on-stream alerts.',
          '**Advanced.** Open **Auto setup**, click **Open the log**, set up **Remote control** (OBS WebSocket v5), and adjust advanced options.',
        ],
      },
      {
        id: 'appearance-and-accessibility',
        title: 'Appearance and accessibility',
        paras: [
          'Change your visual theme, text size, animations, and meter colors in **Settings › Appearance**. Changes apply right away and save per browser or app window on your PC.',
        ],
        bullets: [
          '**Dashboard themes.** Turn on **Match system** (**Slate** when dark, **Daylight** when light), or pick from 10 built-in themes. Choose 6 dark (**Graphite**, **Slate**, **Moonlight**, **Forest**, **Ember**, **Obsidian**) or 4 light (**Daylight**, **Mist**, **Linen**, **High contrast**).',
          '**Size and spacing.** Slide **Text size** from 90% to 130% (in 5% steps) and pick **Row spacing** (**Compact**, **Normal**, or **Roomy**) for Studio lists.',
          '**Reduce motion.** Turns off sliding and fading animations across the app. It also follows your computer’s setting automatically.',
          '**Meter colours.** Choose **Normal**, **Colour-blind** (easier to tell apart for red-green color blindness), or **Your own** colors for **Normal**, **Loud**, and **Clipping** zones.',
          '**Selection colour.** Customize **Selection colour** or click **Reset all** to restore defaults.',
        ],
      },
      {
        id: 'currency-and-languages',
        title: 'Currency and stream languages',
        paras: [
          'Set your **Main currency** under **Settings › Going live › On stream**. Ferrocast shows tips in the currency sent without conversion. Minimum amounts in TTS and alerts follow your **Main currency**.',
        ],
        bullets: [
          '**Available currencies.** Includes INR, USD, EUR, GBP, BRL, CAD, AUD, NZD, JPY, KRW, and 14 more currencies.',
          '**App menu language.** Ferrocast’s own menus and settings screens are in English only. There is no app menu language switcher.',
          '**Stream and caption languages.** Set your stream **Language** in **Go live › Stream info** (works on Twitch and YouTube, not Kick). Also set your speech language in **Live captions**.',
          '**Sponsor and voice languages.** Pick a disclosure language in **Sponsors**. Choose **Hindi**, **Indian English**, or **US English** voices in **Settings › Voices and TTS**.',
        ],
      },
      {
        id: 'backups-export-new-pc',
        title: 'Local backups, export, and moving',
        paras: [
          'Ferrocast saves backups on your disk automatically. You can also export a `.ferropack` file to move to another PC without Pro.',
        ],
        steps: [
          {
            t: 'Automatic and manual local backups',
            d: 'Open **Settings › Backups and data › Backups on this PC**. Ferrocast backs up daily, before updates (blocking an update if backup fails), before data upgrades, and before imports. It keeps the newest 7 daily and 10 other backups. Press **Back up now** anytime, or **Restore** to back up your setup and swap data on restart.',
          },
          {
            t: 'Export from your old PC',
            d: 'Under **Settings › Backups and data › Move your setup**, click **Export everything › Export**. This saves a `.ferropack` file with your overlays, media, alerts, commands, timers, goals, points, and viewers.',
          },
          {
            t: 'Import onto a new PC',
            d: 'On the new PC, open **Settings › Backups and data › Bring your setup › Ferrocast file**. Pick your `.ferropack` file (up to 2 GB), then sign back in under **Settings › Platforms**.',
          },
        ],
        note: 'For security, stream keys, platform login tokens, OBS passwords, and Discord webhooks are never included in `.ferropack` exports or Pro Cloud backups.',
      },
      {
        id: 'importing-other-apps',
        title: 'Importing from OBS, Streamlabs, StreamElements',
        paras: [
          'Bring scenes from OBS Studio or Streamlabs Desktop into Studio. You can also import commands, timers, points, and tip records from StreamElements or Streamlabs without changing your other tools.',
        ],
        bullets: [
          '**OBS and Streamlabs Desktop scenes.** Use **First-run setup › Import** or **Studio › Collections › Import scenes**. Ferrocast adds the imported scenes as a new collection so you can switch back anytime.',
          '**Imported sources.** Browser sources and widgets become Studio web pages. When moving Windows collections, pick your cameras, windows, and audio devices again.',
          '**StreamElements login and preview.** Open **Settings › Backups and data › Bring your setup › From StreamElements or Streamlabs**. Paste your temporary StreamElements **JWT token** from **Account › Channels › Show secrets** (used once read-only and never stored).',
          '**StreamElements items.** Click **Preview** and pick **Keep existing** or **Replace** for conflicts. Import custom commands (`${user}` variables convert automatically, while unknown ones import turned off), timers, points, bonuses, and tip history.',
          '**Streamlabs points and tip sheets.** On the same screen, upload a Streamlabs Chatbot currency or tip export (CSV or `.xlsx`). Files can be up to 10 MB and 200,000 rows. Review conflicts and import.',
        ],
        note: 'Every StreamElements or Streamlabs import takes a local backup first. YouTube balances that only carry display names are listed for manual matching on viewer cards instead of auto-crediting.',
      },
      {
        id: 'updates-and-beta',
        title: 'Updates and the beta channel',
        paras: [
          'Ferrocast checks for updates every few hours. It never interrupts a stream when **Never update while I’m live** is on in **Settings › Start and updates**.',
        ],
        bullets: [
          '**Installing updates.** Open waiting updates from the bottom of the sidebar or press **Check for updates** in **Settings › Start and updates**. Ferrocast backs up first. Updates wait during streams, recordings, or replay buffer runs if **Never update while I’m live** is on.',
          '**Beta and stable channels.** There is no beta switch in Settings because your installed build sets the channel. Stable builds (**Stable version**) get stable releases only. Prerelease beta builds (**Beta version**) get beta updates and newer stable releases too.',
          '**Mac and Windows updates.** Mac `.dmg` and Windows installer copies update inside the app. **Microsoft Store** copies update through **Microsoft Store › Downloads › Get updates**.',
          '**Linux updates.** Linux `.AppImage` updates inside the app. Linux `.deb` and `.rpm` installs update from the download page.',
          '**Startup and system tray.** Turn on **Start Ferrocast when I log in** or **Keep running in the tray when the window closes**. With tray mode on, closing the window leaves chat, alerts, and shortcuts running (some Linux desktops lack a tray icon).',
        ],
      },
      {
        id: 'privacy-and-reports',
        title: 'Privacy, crash reports, stream reports',
        paras: [
          'Your scenes, recordings, local database, overlays, and secrets stay on your computer by default. Logins stay in Windows Credential Manager, Linux keyring, or a local macOS data file (to avoid repeated Keychain prompts while unsigned).',
        ],
        bullets: [
          '**What only leaves when you ask.** Ferrocast connects to its servers only when you ask. That happens for Guest links, Kick or Facebook sign-in, a Ferrocast account, Pro, or crash and stream reports.',
          '**Crash reports (Settings › Backups and data › Crash reports).** Pick **Ask** (default, shows a preview for 7 days), **Always** (sends on restart), or **Never** (saves nothing and deletes waiting reports). With **Ask**, you approve or discard the report first.',
          '**What crash reports remove.** Stored up to 90 days, and `.dmp` memory dumps are never sent. Stream keys, tokens, passwords, emails, IP addresses, and computer path usernames are removed first.',
          '**Stream reports (Settings › Backups and data › Stream reports).** Off until you agree (asked once after a stream ends, never while live). Kept 90 days, and turning **Share how streams run** off deletes sent reports and erases your local reporter ID.',
          '**What stream reports include.** Open **See what’s sent** to inspect app, OS, graphics, encoder, drop counts, reconnects, and error codes. Names, channel titles, chat, and keys are never sent.',
        ],
      },
      {
        id: 'support-safe-mode-logs',
        title: 'Support report, Safe Mode, logs',
        paras: [
          'When something crashes or acts strangely, use Ferrocast’s support tools, logs, and Safe Mode to find or share the issue.',
        ],
        bullets: [
          '**Support report (Settings › Advanced › Support report).** Check **Likely causes** (ranked Critical, Warning, and Note) right in Settings. Click **Create support report** to save `ferrocast-support-YYYYMMDD-HHMMSS.zip`.',
          '**Inside the support zip.** It holds `SUMMARY.txt`, `report.json`, cleaned logs, and crash dumps. Stream keys, login tokens, passwords, emails, IP addresses, and computer usernames are removed automatically.',
          '**Log files.** Open **Studio settings › Advanced › Open the log** to filter **All** or **Problems**, search lines, and copy cleaned text. Or click **Help › Show Log Files** to open `<data>/logs/ferrocast.log` (under 5 MB with one backup `ferrocast.1.log`).',
          '**Safe Mode.** Launches automatically after a crash or forced shutdown, or choose **Help › Restart in Safe Mode…** (or launch with `--safe-mode`). Holds back third-party **plugins**, **VST3 audio filters**, **auto-start** recording or replay buffer, and **saved scenes**. Click **Load my scenes** or **Start normally** when ready.',
        ],
      },
      {
        id: 'trouble-black-preview',
        title: 'Fix: Black preview',
        paras: [
          'Studio’s **Ready check** and bottom status bar watch for empty scenes, hidden sources, and missing capture picks. They also warn if a capture stays black for 5 seconds on air.',
        ],
        steps: [
          {
            t: 'Check Ready check and scene items',
            d: 'Open **Ready check** if shown and click **Fix** (**Show it**) for hidden sources. Make sure your active scene has a camera, display, or window source, and **Fade to black** is off.',
          },
          {
            t: 'Inspect the source settings',
            d: 'If Studio warns a source has no picture, open its settings and pick the window, screen, or camera again. If a camera says waiting, wait a moment or close other apps using that webcam.',
          },
          {
            t: 'Switch blocked windows to Display Capture',
            d: 'If a capture stays black after 5 seconds (“the window may be minimised or covered, or the game blocks capture”), unminimize the window. Or replace Window Capture with **Display Capture**. On Linux with Wayland, add the screen again and pick it in your desktop’s own window.',
          },
        ],
      },
      {
        id: 'trouble-mac-screen-recording',
        title: 'Fix: Mac screen permission',
        paras: [
          'If a macOS display or window capture stays blank, macOS may block screen recording. Grant Screen Recording permission and restart Ferrocast.',
        ],
        steps: [
          {
            t: 'Trigger the Mac permission prompt',
            d: 'Inside **Add a source** click **Ask again** (or click **Allow** in the Studio status bar warning) to open macOS **System Settings**.',
          },
          {
            t: 'Enable Ferrocast in Privacy & Security',
            d: 'Under **Screen & System Audio Recording**, switch **Ferrocast** on.',
          },
          {
            t: 'Reopen Ferrocast',
            d: 'Click **Reopen Ferrocast** (or quit and reopen the app) so macOS applies the permission.',
          },
        ],
        note: 'After some updates, macOS can show the toggle on for an older build. Toggle Ferrocast off and back on (or remove and re-add it in System Settings), then restart Ferrocast.',
      },
      {
        id: 'trouble-no-sound',
        title: 'Fix: No sound',
        paras: [
          'Ready check, live warnings, and Support report check for muted mics, turned-down volume, and unplugged inputs. They also check quiet mics, sample rate mismatches, and track settings.',
        ],
        bullets: [
          '**Muted or turned-down mic.** If **Ready check** flags a muted or quiet mic (“Nobody will hear you”), press **Fix** (**Unmute**). Or drag the audio mixer slider back toward 0 dB.',
          '**Silent mic for 3 seconds.** If Ready check or live alerts report no sound (below -60 dB), check your USB cable and hardware mute switch. Open the mic source settings to check the input device and make sure **Tracks** includes the stream track.',
          '**Quiet microphone warning.** When a live warning says your mic is too quiet, click **Raise**. This moves the slider toward 0 dB or adds a **Gain** filter boost up to +20 dB.',
          '**Monitoring and sample rate.** Check **Hear sounds on** under **Studio settings › Audio** to hear audio in headphones (**Monitor** per source). Match device sample rates to Studio’s **Sample rate** (48,000 Hz) if **Support report** warns of a mismatch.',
        ],
      },
      {
        id: 'trouble-dropped-frames',
        title: 'Fix: Dropped or late frames',
        paras: [
          'Ferrocast’s bottom status bar and **Stats** watch the last 60 seconds. They show whether misses come from your upload, video encoder, or scene drawing.',
        ],
        bullets: [
          '**Upload dropping frames.** Click **Lower bitrate** in the status bar warning (lowers bitrate by 25% in 250 kbps steps, down to 2500 kbps). You can also use wired Ethernet, **Go live › Optimize**, or **Upload protection**.',
          '**Encoder overloaded (skipped frames).** Click **Use the graphics card** in the status bar (switches Software x264 to hardware encoding), click **Send 720p**, or click **Lower bitrate**.',
          '**Drawing lag on screen.** Click **Use 30 fps** in the status bar, lower game graphics settings, or remove heavy animated browser or filter sources.',
          '**Save computer power.** Pause the Studio preview with **Performance mode**, or turn on **Light overlays** in **Settings › Going live** if OBS stutters.',
        ],
      },
      {
        id: 'trouble-alert-missing',
        title: 'Fix: Alert did not show',
        paras: [
          'If a follow, sub, or tip alert does not appear on stream, check the settings that pause, hide, or filter alerts.',
        ],
        steps: [
          {
            t: 'Check Mini Feed and Studio General settings',
            d: 'Check the **Mini Feed** alert toolbar to make sure **Pause alerts** (and **Mute alert sounds**) is off. Also open **Studio settings › General** and make sure **Hide notifications** is switched off.',
          },
          {
            t: 'Verify rules and test locally',
            d: 'Open **Alerts** and check that rules exist, the event switch on the left is **On**, and the amount meets any **Minimum amount** filter. Click **Send a test alert** or **Test alert** to test.',
          },
          {
            t: 'Confirm an Alerts overlay is visible in your scene',
            d: 'Open **Overlays** and find an overlay with an **Alerts** widget. Make sure it is in your active Studio scene (or added to OBS via **Add to OBS**) and visible.',
          },
        ],
      },
      {
        id: 'trouble-platform-connect',
        title: 'Fix: Platform will not connect',
        paras: [
          'The top status strip and **Settings › Platforms** show exact states like **Sign in again** or **Needs permission** when an account disconnects.',
        ],
        bullets: [
          '**Reconnect expired or missing permissions.** Click **Reconnect** next to the platform in **Settings › Platforms** and approve every permission asked.',
          '**Browser did not open.** In the sign-in dialog, click **Open the sign-in page** or **Copy link** and paste it into your browser. For Twitch device codes, copy the code and visit `twitch.tv/activate`.',
          '**Firewall or keychain blocked sign-in.** Allow Ferrocast to receive the sign-in reply on `127.0.0.1` in your firewall. On macOS or Linux, make sure your system keychain or keyring is unlocked.',
        ],
      },
      {
        id: 'trouble-stream-key',
        title: 'Fix: Stream key rejected',
        paras: [
          'If **Go live** or **Stream reports** fails with Wrong stream key, refresh your login or re-enter the key. Do the same if a destination’s key is missing.',
        ],
        bullets: [
          '**Connected platforms (Twitch, YouTube, Kick).** Open **Settings › Platforms**, disconnect, and **Reconnect** the affected platform so Ferrocast fetches a fresh stream key and broadcast setup.',
          '**Custom RTMP, SRT, or WHIP servers.** In **Go live**, remove the custom server destination and add it again. Paste the exact stream key with no extra spaces or line breaks.',
        ],
      },
      {
        id: 'trouble-obs-connect',
        title: 'Fix: OBS will not connect',
        paras: [
          'When streaming or sending overlays to OBS Studio (OBS 28 or newer), Ferrocast reads OBS’s local WebSocket settings automatically. This stops once you enter custom details.',
        ],
        steps: [
          {
            t: 'Turn on WebSocket server in OBS',
            d: 'In OBS, open **Tools › WebSocket Server Settings** and tick **Enable WebSocket server**. The **Status** row in **Settings › Going live** tells you if OBS’s server is switched off.',
          },
          {
            t: 'Use auto-detected details',
            d: 'If **Settings › Going live** shows **Found OBS on this computer**, press **Use these**. That syncs the port and password from OBS automatically.',
          },
          {
            t: 'Fix password mismatch or remote OBS',
            d: 'If OBS refused the password, click **Show Connect Info** in OBS’s WebSocket Server Settings. Paste it into **Settings › Going live › Password**. For OBS on another PC, enter its local network IP under **Address** and matching **Port** (default 4455).',
          },
        ],
      },
    ],
    faq: [
      {
        q: 'Do I lose my setup if I move to a new computer without Ferrocast Pro?',
        a: 'No. Export a .ferropack file under Settings › Backups and data › Move your setup. Then import it on your new PC and reconnect your streaming platforms.',
      },
      {
        q: 'Can I turn Stream reports or Crash reports off after enabling them?',
        a: 'Yes. Set Send crash reports to Never, or switch Share how streams run off in Settings › Backups and data. Switching Stream reports off also deletes sent stream reports from Ferrocast servers.',
      },
      {
        q: 'Why is there no beta switch in Start and updates?',
        a: 'The update channel follows the build you installed. Stable builds stay on stable releases. Beta builds follow beta releases and land back on newer stable releases automatically.',
      },
      {
        q: 'Does a Support report zip include my stream keys or login tokens?',
        a: 'No. Ferrocast automatically removes stream keys, login tokens, passwords, email addresses, IP addresses, and computer usernames before writing SUMMARY.txt, report.json, logs, or crash files.',
      },
      {
        q: 'Why does Mac keep asking for Screen Recording permission after updating?',
        a: 'Because release builds are not signed with Apple yet, macOS can link an old permission to the older app version. Press Ask again, then open System Settings › Privacy & Security › Screen & System Audio Recording. Toggle Ferrocast off and back on (or remove and re-add it), then click Reopen Ferrocast.',
      },
    ],
    related: [
      {
        href: '/docs/guests-and-control/',
        label: 'Guests and control',
        text: 'Guest cameras, Producer Seat, phone control, shortcuts, and plugins.',
      },
      {
        href: '/docs/pro-and-account/',
        label: 'Pro and account',
        text: 'Encrypted cloud backups, Pro plans, accounts, and cloud features.',
      },
      {
        href: '/docs/studio/',
        label: 'Studio guide',
        text: 'Adding sources, mixing audio, filters, and Studio settings.',
      },
      {
        href: '/faq/',
        label: 'FAQ',
        text: 'Quick answers about system support, privacy, and licensing.',
      },
    ],
    cta: {
      title: 'Need a hand fixing an issue?',
      text: 'Create a private support report in Settings › Advanced and check Likely causes right inside the app.',
      secondary: { href: '/faq/', label: 'Read the FAQ' },
    },
  },
}
