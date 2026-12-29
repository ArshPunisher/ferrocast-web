import type { DocArea } from './types'

export const studio: DocArea = {
  slug: 'studio',
  page: 'docStudio',
  icon: 'monitor-play',
  blurb: 'Build scenes, sources, filters, sound, transitions, captions, and vertical layouts.',
  doc: {
    h1: 'Set up your Studio',
    lede: 'Arrange panels, add cameras and overlays, clean up sound, and switch scenes live. Build wide and upright streams in one Studio.',
    sections: [
      {
        id: 'desk-standby-and-safe-mode',
        title: 'Start the Studio',
        paras: [
          'Studio starts in Standby. Check your mic, camera, free disk space, and scene collection before the video engine starts.',
        ],
        steps: [
          {
            t: 'Review Quick checks',
            d: 'Standby shows your last scene beside status badges for **Mic**, **Camera**, **Disk**, and **Connections**. It also lists **Recent recordings** with an **Open clips** link.',
          },
          {
            t: 'Pick how to start',
            d: 'Choose **Load my scenes** (or **Start normally**), or pick **Blank canvas** for an empty scene collection. Pick **Start in Safe Mode** if a source or plugin caused a crash.',
          },
        ],
        note: 'To stop the video engine without closing Ferrocast, open **Layout** in the Studio bar and select **Turn the Studio off**.',
      },
      {
        id: 'desk-layout-and-panels',
        title: 'Desk layout and panels',
        paras: [
          'Organise Studio around built-in panels for **Scenes**, **Sources**, **Audio**, **Go live to**, **Chat**, and **Events**. You can also add custom web panels.',
          'Move any panel to the left, bottom, or right dock, group panels into tabs, or hide them. In the desktop app, you can pop any panel out into its own window.',
        ],
        bullets: [
          '**Presets and lock.** Open **Layout** to switch between **Classic**, **Side**, and **Wide preview**. You can also tick visible panels, **Lock layout**, or **Reset layout**.',
          '**Move and pop out.** Drag a panel handle to another edge or tab group. Or use a panel menu for **Move to the left**, **Move to the bottom**, or **Move to the right**. You can also pick **Pop out** or **Hide this panel**.',
          '**Resize panels.** Drag dividers between panels to resize them. Or press arrow keys on a divider, holding `Shift` for 48 px steps.',
          '**Custom web panels.** Choose **Layout › Add a web panel…** and paste an HTTP or HTTPS web address. In the desktop app, sites that block showing inside another app offer **Open window** instead.',
        ],
        note: 'Narrow windows switch to a compact layout below 900 px, and show one panel at a time below 640 px.',
      },
      {
        id: 'scenes-and-collections',
        title: 'Scenes and scene collections',
        paras: [
          'Scenes hold separate layouts for each part of your stream, such as Gameplay, Just Chatting, and Breaks. Scene collections save groups of scenes, and profiles save encoder and stream settings.',
        ],
        steps: [
          {
            t: 'Add and switch scenes',
            d: 'Press `+` in **Scenes** to add a scene, and click a scene to put it on air. Switch between list and grid views (grid previews update every 2.5 seconds in the desktop app).',
          },
          {
            t: 'Reorder, copy, or pin a top layer',
            d: 'Drag scenes or press `Alt` with arrow keys to reorder, and rename with `F2`. Right-click a scene for **Duplicate**, **Order**, **Transition override**, **Screenshot**, **Projector**, and **Filters**. Turn on **Show over every scene** to pin a scene over all scenes on the main canvas.',
          },
          {
            t: 'Manage collections and profiles',
            d: 'Use **Scene collection** and **Profile** in the top bar to **Switch**, create **New…**, **Duplicate**, **Rename**, **Export**, or **Remove**. Choose **Import a file** to load a `.json` file up to 20 MB.',
          },
        ],
        note: 'You cannot switch scene collections or profiles while live, recording, or running the replay buffer. Switching also locks during `NDI`, Virtual camera, or a scheduled show.',
      },
      {
        id: 'add-a-source',
        title: 'Add a source',
        paras: [
          'Sources add cameras, screens, audio devices, overlays, media files, and text to the active scene. Reuse existing sources across scenes, or drop image and media files straight onto the canvas.',
        ],
        bullets: [
          '**Video device and Guest.** **Video device** adds cameras and capture cards with Size, Frame rate, and **With its sound** for capture-card audio. Reused devices share one feed. **Guest** adds a browser camera link.',
          '**Screen.** Capture a full display with **Show cursor**. On Mac, use **Leave out** to hide chosen apps. On Linux, pick your screen in the Wayland system picker.',
          '**Window or game.** On Mac, capture **One window** with window audio or **One app** on a chosen display. Windows captures games or windows. On Linux this needs a Wayland desktop.',
          '**Sound.** Add **Microphone** or **Desktop sound**. Turn on **Every scene** to share up to 2 global desktop slots and 4 global mic slots. **App sound** works on macOS and Windows only, not Linux.',
          '**Ferrocast.** **Your overlays** adds any alert box, widget, or scene overlay fitted to the canvas. Its audio defaults to **Me and the stream**.',
          '**Image and Video.** **Image** includes **Free when hidden** and **Linear see-through**. **Video** plays local files or stream addresses with Format, Loop, **Restart on show**, and Hardware decoding. Set Reconnect after from 1 to 60 seconds and Speed from 1% to 200%.',
          '**Slideshow and Instant replay.** **Slideshow** plays pictures with slide duration in ms, Fade or Cut, Loop, and Shuffle. **Instant replay** works on macOS and Windows only.',
          '**Browser.** Load a web address or local HTML file (1 to 8,192 px wide or tall, 1 to 60 fps). Add **Your own CSS** and **Control audio in Ferrocast**. Works on macOS and Windows only, not Linux.',
          '**Text, Colour, and Scene.** **Text** shows file or typed text with gradient, outline, shadow, background box, and 0 to 4,096 px wrap width. **Colour** adds a solid fill. **Scene** puts another scene inside this one.',
          '**Countdown and Web text.** **Countdown** counts minutes or to a time like `21:30`. **Web text** reads text from a web address every 5 to 3,600 seconds using a `{}` template.',
          '**Keys on screen, Sound bars, Copy, and More.** **Keys on screen** has 4 presets or a 24-key layout, hiding in Mac Secure Input and classic Windows password fields. **Sound bars** shows 8 to 64 bars tied to a source or the air mix. **Copy of a source** clones a picture or scene, and **More** adds extras like **NDI Source** and **VLC Video Source**.',
        ],
        after: [
          'Drop image, video, or sound files onto the Studio canvas to add them. Supported file types: `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.bmp`, `.tga`, `.psd`, `.jxr`, `.mp4`, `.mov`, `.mkv`, `.webm`, `.m4v`, `.avi`, `.flv`, `.ts`, `.mts`, `.m2ts`, `.mpg`, `.mpeg`, `.mp3`, `.wav`, `.aac`, `.m4a`, `.ogg`, `.opus`, and `.flac`.',
        ],
      },
      {
        id: 'canvas-position-and-crop',
        title: 'Positioning, guides, and cropping',
        paras: [
          'Move, resize, crop, and line up sources on the preview canvas or with exact pixel numbers. Guides snap edges and centres as you drag.',
        ],
        bullets: [
          '**Select and nudge.** Click to select, drag empty space to box-select, or `Cmd/Ctrl`-click to add items. Nudge by 1 px with arrow keys, or hold `Shift` for 10 px.',
          '**Resize and crop on canvas.** Hold `Alt` while dragging handles to crop. Hold `Shift` on handles (or toggle **Free stretch**) to resize freely. Hold `Alt` while dragging to turn off snapping.',
          '**Position tab.** Double-click a source, right-click **Edit transform**, or press `Cmd/Ctrl+E` to open **Position**. Set X and Y coordinates, sizes, 9-point **Snap to**, **Fit the picture**, and **Fill the picture**.',
          '**Rotate, crop, and copy.** In **Position**, set **Turn** (0°, 90°, 180°, 270°), **Flip**, bounding **Box** modes, and pixel **Crop** numbers. Use **Copy transform** and **Paste transform** to copy settings.',
          '**Guides, Arrange, and Projectors.** Open **Guides** for **Action safe** (93%), **Title safe** (90%), and **Centre cross**. Use **Arrange** to align or space selected items. Open **Projectors** (**On air** or **Multiview**) on any display in the desktop app.',
        ],
      },
      {
        id: 'sources-and-groups',
        title: 'Sources and groups',
        paras: [
          'Use **Sources** to control layer order, hiding, locking, and grouping. You can also set blending and choose if a source shows on stream, in recordings, or both.',
        ],
        bullets: [
          '**Order and visibility.** Drag items up or down, toggle the eye icon to show or hide, or lock against accidental clicks. Select multiple sources for **Group selected items**, **Hide all**, and **Lock all**.',
          '**Groups.** Right-click to make a **New group**, **Move into** an existing group, pull out with **Not in a group**, or **Ungroup**. Groups move and toggle visibility together.',
          '**Stream or recording look.** Set **Shown in** to **Both**, **Stream only**, or **Recording only**. Pick **Blending** (Normal, Add, Subtract, Screen, Multiply, Lighten, Darken, or sRGB off), **Scaling**, **Deinterlacing**, and **Show** or **Hide** transitions.',
          '**Size and separate recording.** Right-click a source to **Resize canvas to this source** or take a **Screenshot**. Pick **Record on its own** to record that source by itself.',
        ],
      },
      {
        id: 'filters-effects-and-vst',
        title: 'Picture and sound filters',
        paras: [
          'Filters change colours, shape cameras, add effects, and tune mic sound without changing hardware settings. Apply filters to **This picture only** or **Everywhere this source is used**, and copy or paste filter lists.',
        ],
        bullets: [
          '**Background and shape.** Use **Green screen**, **Remove background**, **Crop**, **Rounded corners** (0 to 1,000 px), and **Border** (0 to 200 px). Add **Shadow and glow** (-200 to 200 px offset, 0 to 200 px blur, optional **Keep its size**).',
          '**Masks and blur.** Pick **Shape** (Circle, Hexagon, Diamond, Star, or Heart), **Shape or mask**, or **Blur or pixelate an area**.',
          '**Colour and sharpness.** Use **Adjust colour** (Exposure -3 to +3 EV, Contrast, Highlights, Shadows, Saturation, Warmth, Vibrance, Tint). Try **Colour look** (Warm, Cool, Teal and orange, Black and white, Vintage, Punchy, Soft fade), **OBS colour correction**, or **Sharpen**.',
          '**Effects, motion, and delay.** Pick **Scroll**, **Freeze**, or **Video delay** (0 to 20,000 ms, optional audio sync). **Effects** offers **CRT screen**, **Pixelate**, **Vignette**, **Colour split**, **Glitch**, **Wave**, **Old film**, **Night vision**, and custom effects. **More** has Colour Key, Luma Key, and Apply LUT (`.png` or `.cube`).',
          '**Noise removal and plugins.** **Remove background noise** cleans steady fans and hum. **Strong noise removal** handles louder rooms and needs a 48 kHz sample rate. **VST plugin** runs `.vst3` plugins on macOS only, kept separate so a crash will not stop your stream.',
          '**Gates, boost, and limiting.** **Cut silence** mutes quiet gaps. **Make it louder** adds -30 to +30 dB, and **Stop clipping** sets a -60 to 0 dB ceiling. **Even out loud moments** evens peaks and can **Duck under** another source.',
          '**Tone and room control.** **Bass, mid and treble** adjusts 3 bands from -20 to +20 dB. **Quieten the room** runs Expander 2:1 or Gate 10:1. **Lift quiet sounds** boosts soft speech, and **More** includes Invert Polarity.',
        ],
      },
      {
        id: 'background-removal',
        title: 'Background removal',
        paras: [
          'Remove or blur the room behind you without a green screen, or remove a solid green or blue backdrop.',
        ],
        steps: [
          {
            t: 'Choose Remove background or Green screen',
            d: 'Open your camera drawer under **Filters**, click `+`, and pick **Remove background** for a normal room. Pick **Green screen** if you use a lit backdrop.',
          },
          {
            t: 'Tune the edge and backdrop',
            d: 'For **Remove background**, pick **Remove it** or **Blur it** (2 to 100 px), and set **Soft edge** (0% to 40%). For **Green screen**, sample the cloth colour with **Colour**, then adjust similarity, smoothness, and spill.',
          },
        ],
        note: '**Remove background** runs on macOS and Windows only (not Linux). Green screen works on all three systems.',
      },
      {
        id: 'sound-mixer-and-clean-mic',
        title: 'Sound mixer and Clean mic',
        paras: [
          'Balance voice, game audio, alerts, and music in **Audio**. Set up headphone listening, push-to-talk keys, and **Clean up my mic**.',
        ],
        bullets: [
          '**Views and faders.** Switch between **This scene** and **All**, or toggle between **Rows** and mixing-desk **Columns**.',
          '**Volume meters.** Meters run from -60 to 0 dB, turning red at -0.5 dB or higher. Set **True peak meters** and Fast, Medium, or Slow **Meters fall** in **Studio settings › Audio**.',
          '**Headphone listening.** Set **Hear it** per channel to **Stream only**, **Only me**, or **Me and the stream**. Pick your headphones under **Studio settings › Audio**.',
          '**Delay, balance, and tracks.** Adjust audio **Delay** (-950 to 20,000 ms) and left/right **Balance**. Turn on **Mono** to combine channels, and assign audio **Tracks** (1 to 6).',
          '**Push to talk and ducking.** Turn on **Push to talk** or **Push to mute** with up to 5,000 ms release delay. Bind keys in **Shortcuts**. Enable **Lower when I talk** (or **Music quieter when you talk**) at -6, -12, or -18 dB. Turn on **Steady loudness** (-14 LUFS) too.',
          '**Clean up my mic presets.** Pick a **Voice** preset (**Natural**, **Warm radio**, or **Clear podcast**) and turn on **Clean up my mic**. It raises quiet speech up to +15 dB toward -12 dB and removes background noise.',
          '**How Clean up my mic shapes sound.** It lowers room sound between words and evens out loud moments (with optional +9 dB **Auto boost**). A -3 dB limiter stops clipping.',
        ],
      },
      {
        id: 'transitions-and-studio-mode',
        title: 'Transitions, Studio Mode, and T-bar',
        paras: [
          'Control how scenes switch on air with saved transitions and scene rules. Use **Studio Mode** for a two-screen preview with a manual **T-bar** slider.',
        ],
        steps: [
          {
            t: 'Pick or customise a transition',
            d: 'Choose **Fade**, **Cut**, **Swipe**, **Slide**, **Fade to colour**, **Wipe**, **Stinger**, or **Move** from 0 to 20,000 ms. Open **Transitions and matrix** to save presets and set **From → To**, **Any → To**, and **From → Any** rules.',
          },
          {
            t: 'Enable Studio Mode to stage scenes',
            d: 'Toggle **Studio Mode** to place an editable **Preview** next to **Program**. Select scenes and adjust layouts in Preview without touching what viewers see.',
          },
          {
            t: 'Cut live with buttons or the T-bar',
            d: 'Press **Transition** (or up to 10 quick-transition buttons), **Swap** to trade Preview and Program, or **Fade to black**. Or drag the **T-bar** manually. Letting go past 10% or 90% finishes the switch.',
          },
        ],
      },
      {
        id: 'instant-replay-and-freeze',
        title: 'Instant replay and Freeze',
        paras: [
          'Play saved highlights right back onto your live canvas using **Instant replay**. Or hold any camera or capture frame still with the **Freeze** filter.',
        ],
        bullets: [
          '**Instant replay.** Add **Add a source › Media › Instant replay** (needs the [Replay buffer](/docs/going-live/#recording-and-replay-buffer) in Recording settings). Trigger **Save replay** to play the clip in your scene. Enable **Show its scene while it plays** to cut there automatically. Works on macOS and Windows only.',
          '**Freeze.** Add **Filters › Freeze** to any picture source. Switch it on to hold the current frame while sound keeps playing. Switch it off to return to live video.',
        ],
      },
      {
        id: 'follow-face',
        title: 'Follow face',
        paras: [
          'Keep your face or main movement centred inside a cropped or vertical camera frame as you move around your desk.',
        ],
        steps: [
          {
            t: 'Open Position on a video source',
            d: 'Select your camera or picture source and open its **Position** tab (`Cmd/Ctrl+E`).',
          },
          {
            t: 'Pick a Follow mode',
            d: 'Set **Follow** to **My face** to pan toward your face, **The action** to follow movement, or **Off** to lock framing.',
          },
        ],
        note: '**Follow** tracks your face or movement automatically and works on macOS only.',
      },
      {
        id: 'live-captions-and-voice-commands',
        title: 'Live captions and voice commands',
        paras: [
          'Show live captions on a **Captions** text source on your stream without sending audio to the cloud. You can also trigger voice commands and save a searchable transcript.',
        ],
        steps: [
          {
            t: 'Pick an engine and language',
            d: 'Open **Studio › Show › Live captions** and pick your Studio mic. Choose **This Mac** (built-in macOS speech recognition) or **Whisper** (download a speech model on macOS, Windows, or Linux). Pick **Any (it works it out)** or one of 12 languages: English, Hindi, Spanish, Portuguese, French, or German. It also supports Japanese, Korean, Russian, Arabic, Indonesian, and Turkish, plus **Captions in English**.',
          },
          {
            t: 'Turn on hands-free voice actions',
            d: 'Say “clip that” (at most once every 20 seconds), “be right back”, or “I’m back”. You can also say “switch to `<scene>`”, “start recording”, or “stop recording”. Turn on **Keep a transcript** to search your spoken log later.',
          },
        ],
      },
      {
        id: 'vertical-canvas',
        title: 'Vertical canvas',
        paras: [
          'Build a tall 1080x1920 broadcast alongside your wide 16:9 stream. Phone viewers see framed gameplay and camera layers instead of cropped sidebars.',
        ],
        steps: [
          {
            t: 'Turn on the vertical preview',
            d: 'Click **Vertical** in the canvas toolbar and pick **Wide**, **Both**, or **Vertical**. Click either canvas to focus it. **Scenes**, **Sources**, and **Audio** switch to that canvas while the other dims.',
          },
          {
            t: 'Arrange vertical scenes and sound',
            d: 'Vertical scenes share your cameras, mics, and game captures without reopening devices, while keeping their own positions and crops. In **Audio**, keep **Link** on (**Follows the main mix**), or unlink a channel for separate vertical volume and mute.',
          },
        ],
        after: [
          'Send the upright canvas live, or use the layouts that cut it from your wide stream, in [Vertical destinations](/docs/going-live/#vertical-destinations).',
        ],
      },
      {
        id: 'theme-screens-and-music',
        title: 'Theme screens and Music',
        paras: [
          'Add matching **Starting soon**, **Be right back**, **Ending**, **In game**, and **Just chatting** scenes from **Designs**. You can also run timed show segments and connect live track info.',
        ],
        bullets: [
          '**Show controls.** In **Studio › Show**, pick **Just go live**, **Countdown first**, or **Full show**. Set a **Starting scene**, a **Countdown**, actions **At zero**, a **Live scene**, and an **Ending scene**.',
          '**Theme screens.** Applying a theme to Studio creates matching break, starting, live, and ending scenes. Their timers and alerts are wired in automatically.',
          '**Music settings.** Under **Settings › Music**, set **Now playing** to **Music player** to read your desktop player. Or point it at a `.txt` file from tools like Snip or Tuna. Pick a **Beat from** audio source so theme motion backgrounds pulse with your track.',
        ],
      },
      {
        id: 'import-obs-and-packs',
        title: 'Import OBS and theme packs',
        paras: [
          'Bring in existing OBS Studio or Streamlabs Desktop scene collections, or install `.overlay` theme packs without rebuilding scenes by hand.',
        ],
        steps: [
          {
            t: 'Import from OBS or Streamlabs',
            d: 'Open **Scene collection › Import scenes from OBS**, choose **OBS** or **Streamlabs**, pick your collection folder, and click import. Browser sources and Streamlabs widgets become Web page sources on a Mac. Windows device inputs must be re-picked, and Ferrocast lists unsupported source kinds.',
          },
          {
            t: 'Import a `.overlay` theme pack',
            d: 'Open **Scene collection › Import a theme pack** for `.overlay` files up to 150 MB. Preview scenes and media, and choose whether to fetch bundled fonts automatically. You can undo the whole import.',
          },
        ],
      },
      {
        id: 'missing-files',
        title: 'Missing files',
        paras: [
          'If an imported scene or moved drive breaks a link, **Missing files** lists every missing item. It tracks images, videos, colour files, and stingers.',
        ],
        steps: [
          {
            t: 'Open Missing files',
            d: 'Click the missing-files warning or open **Missing files** from the **Scene collection** menu.',
          },
          {
            t: 'Relink individually or scan a folder',
            d: 'Pick a replacement file for a single row. Or choose a root folder so Ferrocast searches subfolders by file name and repairs every match at once.',
          },
        ],
      },
      {
        id: 'ready-check-and-doctor',
        title: 'Ready check and Doctor',
        paras: [
          'Before you go live, **Ready check** looks for silent mics, blank or disconnected captures, and scene warnings. It also flags low disk space and crash notices. **Doctor** pairs problems with one-click fixes.',
        ],
        bullets: [
          '**Automatic checks.** Samples live mic levels for 3 seconds, flagging channels below -60 dB. Also watches video captures for blank frames over 5 seconds. It checks connected scenes, permissions, and storage too.',
          '**Doctor fixes.** When encoding falls behind or captures fail, **Doctor** suggests safe one-click fixes. These include switching to a hardware encoder, scaling to 720p, lowering frame rate, or dropping bitrate toward 2,500 kbps.',
        ],
      },
      {
        id: 'stats-and-performance',
        title: 'Stats and performance panel',
        paras: [
          'Watch CPU and GPU load, frame drawing time, missed and skipped frames, and remaining recording time. Open **Stats** from the top bar to see them and your heaviest GPU sources.',
        ],
        bullets: [
          '**System load and memory.** Shows CPU and GPU load (with a 60-second graph and an overload warning above 80%). Also shows **Drawing a frame** time against your frame-rate budget, and **Memory**.',
          '**Frames and outputs.** Tracks **Missed** and **Skipped** frames (last 60 seconds and total since launch), **Frame rate**, and **Busiest sources**. Shows each output’s bitrate, size, and dropped frames.',
          '**Remaining disk time.** Estimates how long your current bitrate can keep recording in the free space on your recording drive.',
          '**Performance mode.** Toggle **Performance** over the canvas to pause preview drawing in the UI during heavy games. Your stream, recording, and Virtual camera stay unaffected.',
        ],
      },
      {
        id: 'virtual-camera',
        title: 'Virtual camera',
        paras: [
          'Send your Studio picture or one source to Zoom, Discord, or Google Meet. It shows up as a webcam named “Ferrocast Camera”.',
        ],
        steps: [
          {
            t: 'Install driver support if needed',
            d: 'On Windows, run **Camera in every app** once in **Settings**. This needs Windows admin approval and is not on Windows Store builds. On Linux, ensure `ffmpeg` is installed and load `v4l2loopback` with `sudo modprobe v4l2loopback exclusive_caps=1 card_label="Ferrocast Camera"`.',
          },
          {
            t: 'Start Virtual camera',
            d: 'Open **More outputs › Virtual camera** in the Studio bar, or right-click a source to send that source alone.',
          },
        ],
        note: 'Virtual camera works on Windows and Linux only. macOS does not support Virtual camera yet. It needs a signed Mac camera extension.',
      },
      {
        id: 'undo-shortcuts-and-remote',
        title: 'Undo, shortcuts, and remote control',
        paras: [
          'Undo or redo edits across scenes, positions, filters, and faders with **Undo** (`Cmd/Ctrl+Z`) and **Redo** (`Cmd/Ctrl+Shift+Z`). You can also bind global shortcuts or connect Stream Deck tools.',
        ],
        bullets: [
          '**History menu.** Open the **History** dropdown beside Undo to see recent edits and jump back safely.',
          '**Global shortcuts.** Under **Studio settings › Shortcuts**, set combos of up to 4 keys. Assign them to switch scenes, mute sources, start/stop streaming or recording, trigger transitions, replay buffer, and Oops.',
          '**Remote control.** Turn on **Studio settings › Advanced › Remote control** for external hardware and scripts. It opens an OBS-compatible WebSocket server on ports 1,024 to 65,535.',
        ],
      },
    ],
    faq: [
      {
        q: 'Which Studio features only work on Mac, Windows, or Linux?',
        a: '**Remove background**, **Browser** sources, **App sound**, and **Instant replay** work on macOS and Windows only (not Linux). **Follow** (**My face** and **The action**) and `.vst3` **VST plugin** filters work on macOS only. **Virtual camera** works on Windows and Linux (with `v4l2loopback`), not macOS. **Window or game** capture on Linux works on Wayland only, not X11.',
      },
      {
        q: 'Why can’t I switch scene collections or profiles while live?',
        a: 'Collections and profiles change canvas resolution, encoders, and active scenes. Ferrocast blocks switching while streaming, recording, running Replay buffer, `NDI`, Virtual camera, or a timed Show.',
      },
      {
        q: 'What does Strong noise removal need in order to run?',
        a: 'Set your project sample rate to 48 kHz under **Studio settings › Audio**. **Strong noise removal** only runs cleanly at 48 kHz.',
      },
      {
        q: 'Does Performance mode affect what viewers see?',
        a: 'No. Pausing the preview stops the dashboard from drawing the preview window locally to save GPU load. Your stream, local recordings, and Virtual camera continue at full quality.',
      },
      {
        q: 'How is Studio sound kept separate on the Vertical canvas?',
        a: 'Each channel has a **Link** toggle in the Vertical canvas **Audio** panel. Keep it on to follow the main mix. Or turn it off for separate vertical volume and mute.',
      },
    ],
    related: [
      {
        href: '/docs/going-live/',
        label: 'Going live',
        text: 'Connect platforms, set bitrates, multistream, use Oops delay, and record.',
      },
      {
        href: '/docs/clips-and-reels/',
        label: 'Clips and Reels',
        text: 'Save replays, add captions, cut vertical reels, and export highlights.',
      },
      {
        href: '/docs/guests-and-control/',
        label: 'Guests and control',
        text: 'Invite browser guests, hand controls to a Producer seat, or pair phones.',
      },
      {
        href: '/docs/alerts-and-overlays/',
        label: 'Alerts and overlays',
        text: 'Build custom overlays and themes that plug straight into Studio scenes.',
      },
    ],
    cta: {
      title: 'Ready to go live?',
      text: 'Connect your channels and set stream quality in the Go live guide.',
    },
  },
}
