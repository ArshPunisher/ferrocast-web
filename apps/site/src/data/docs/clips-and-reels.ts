import type { DocArea } from './types'

export const clipsAndReels: DocArea = {
  slug: 'clips-and-reels',
  page: 'docReels',
  icon: 'film-strip',
  blurb: 'Save live clips, find highlights, edit reels, add captions, and export.',
  doc: {
    h1: 'Clips, highlights, and Reels',
    lede: 'Save replays while live, track stream moments, and edit upright reels on a timeline. Install free packs, add word captions, and export.',
    sections: [
      {
        id: 'saving-clips-while-live',
        title: 'Saving clips while live',
        paras: [
          'Save the last minutes of stream video straight to disk while live or testing without interrupting your recording.',
        ],
        bullets: [
          '**Studio button and hotkey.** Turn on the [Replay buffer](/docs/going-live/#recording-and-replay-buffer) (5 to 21,600 seconds). Click **Save replay** in Studio or press your **Save replay** global shortcut.',
          '**Chat and voice triggers.** Streamers and moderators can type `!clip` in chat (within your cooldown). Or say “clip that” into a mic with [Live captions](/docs/studio/#live-captions-and-voice-commands) (at most once every 20 seconds).',
          '**PC only.** Saving, editing, compiling, and uploading clips work on the desktop app and local computer browser only, not from paired phones.',
        ],
      },
      {
        id: 'clip-library-and-compile',
        title: 'Clips library and Compile',
        paras: [
          'Browse saved replays and recordings under **Clips**. Open any clip to trim and publish it, or join multiple clips together with **Compile**.',
        ],
        steps: [
          {
            t: 'Choose 2 to 20 clips to compile',
            d: 'Open **Compile** in the Clips view, pick 2 to 20 clips, and drag them into playback order.',
          },
          {
            t: 'Pick crossfade and loudness',
            d: 'Choose an optional **Crossfade** from 0 to 3 seconds (each clip must be longer than twice the fade). Turn on **Even out the loudness** so quiet clips match loud ones.',
          },
        ],
      },
      {
        id: 'clip-window-trim-and-captions',
        title: 'The Clip window',
        paras: [
          'Open any replay or recording in the **Clip** window to rename it or trim dead air on a filmstrip. You can also make `.srt` captions locally or inspect file details.',
        ],
        bullets: [
          '**Rename and trim.** Edit the clip name (up to 120 characters) and drag **Start** and **End** handles (keeping at least 0.2 seconds). With **Exact cut** off, Ferrocast copies keyframes fast without re-encoding. With it on, it cuts at any frame.',
          '**Captions.** Make timed captions offline with your computer’s speech model. Or write up to 2,000 cues (300 characters each) with find and undo. Click **Export .srt** to save a subtitle file, or **Burn into a copy** to render captions onto a new video.',
          '**Details and files.** Under **Details**, open the file location with **Show in folder**. Click **Move to Trash** to remove clips and matching `.srt` files.',
          '**Volume note.** The Clip window has no per-clip volume slider. Use **Even out the loudness** in **Compile** or the audio mixer in **Reels**.',
        ],
      },
      {
        id: 'upload-clips-to-youtube',
        title: 'Uploading clips to YouTube',
        paras: [
          'Upload trimmed clips or exported reels straight from Ferrocast to your connected YouTube channel. Background uploads can resume if interrupted.',
        ],
        steps: [
          {
            t: 'Set video details and visibility',
            d: 'Open the **YouTube** tab in the Clip window. Enter a title (up to 100 characters), description (up to 5,000 characters), and up to 30 tags. Pick **Private**, **Unlisted**, or **Public**, and choose **Made for kids**.',
          },
          {
            t: 'Send as a Short or standard upload',
            d: 'Tick **Send as a Short** for square or tall clips up to 3 minutes long (this adds `#Shorts` for YouTube). Click upload to send in 8 MB chunks toward the default 100 uploads per day limit.',
          },
        ],
      },
      {
        id: 'moments-and-markers',
        title: 'Moments, highlights, and markers',
        paras: [
          'Track big tips, gifted subs, raids, first-time chatters, and voice triggers in **Don’t miss**. Export saved timestamps as markers or chapters.',
        ],
        bullets: [
          '**Highlight alerts.** Set minimum amounts for tips, gift values, gifted subs, raids, and first-time chatters. Pick an alert sound (**Chime**, **Coin**, **Bell**, or **None**).',
          '**Markers and chapters.** Export markers as **CSV**, **TXT**, or **YouTube chapters**. Turn on automatic Twitch stream markers where supported, and enable **Add chapters to the YouTube video** on uploads.',
        ],
      },
      {
        id: 'transcript-and-cut-by-text',
        title: 'Transcript and cutting by text',
        paras: [
          'Search everything said on stream in your local **Transcript**. Cut video by selecting and deleting words inside the **Reels** editor.',
        ],
        bullets: [
          '**Live stream transcript.** Turn on **Keep a transcript** under [Live captions](/docs/studio/#live-captions-and-voice-commands) to save searchable spoken lines with timestamps on your computer.',
          '**Cutting video by text.** Inside the **Reels** editor, open **Captions › Text**. Select words (`Shift`-click for ranges, `Cmd/Ctrl`-click for separate words). Click **Cut** or press `Delete` to cut those words and video out.',
        ],
      },
      {
        id: 'reels-find-moments-and-review',
        title: 'Reels: find moments and review',
        paras: [
          'Turn long stream recordings into portrait highlights. Ferrocast scans recordings on your computer, scores up to 10 peak moments, and lets you review each one.',
        ],
        steps: [
          {
            t: 'Scan a recording with Find moments',
            d: 'Open **Reels**, pick a stream recording, and click **Find moments**. Ferrocast scores up to 10 moments from chat spikes, big tips, raids, gifted subs, and “clip that”. It also checks loud audio, laughter, spoken keywords, and busy scenes.',
          },
          {
            t: 'Review, restyle, Keep, or Skip',
            d: 'Play each clip (`Space`). Swap **Layout** (**Cam and game**, **Big face**, **Corner cam**, **Full game**) or **Captions** (**Punch**, **Hype**, **Clean**, **Plate**). Press **Skip** (`Left arrow`), **Keep** (`Right arrow`), **Undo** (`U` or `Cmd/Ctrl+Z`), or **Edit** (`E`), or batch **Export** kept reels.',
          },
        ],
        note: '**Reels** runs on desktop and local computer browsers only (requires verified local FFmpeg).',
      },
      {
        id: 'smart-title-ideas',
        title: 'Title ideas in Reels',
        paras: [
          'Generate short title ideas and hashtags from your reel’s spoken transcript and scene right inside Review or the Editor. This is part of Ferrocast Pro.',
        ],
        steps: [
          {
            t: 'Ask for title ideas',
            d: 'Click **Smart** beside the title box on the **Review** screen or inside the **Titles** tool in the **Reels** editor.',
          },
          {
            t: 'Pick or edit a title and tags',
            d: 'Click any suggested title to apply it, edit tags under **Titles**, or write your own heading up to 100 characters.',
          },
        ],
        note: 'Smart title generation includes up to 15 requests per day.',
      },
      {
        id: 'reels-canvas-and-layouts',
        title: 'Canvas shapes and camera layouts',
        paras: [
          'Frame gameplay and facecam for 9:16 upright (1080x1920), 1:1, 4:5, or 16:9 canvases. Set where your camera sits in wide footage and save framing per clip.',
        ],
        bullets: [
          '**Canvas and safe areas.** With nothing selected, the **Reel** panel sets **Canvas** shape (9:16, 1:1, 4:5, or 16:9). Also pick **Frame rate** (30 or 60 fps) and **Even loudness** (-14 LUFS). Toggle **Safe areas** above the preview.',
          '**Layout presets and share.** In **Layout**, pick **Cam and game**, **Big face**, **Corner cam**, or **Full game**. Drag **Camera share** or click **Swap top and bottom**.',
          '**Camera spot and look.** Pick a **Camera spot** (Top left, Top right, Bottom left, or Bottom right). Choose a **Camera shape** (Square, Round, or Circle). Set **Corners** (0 to 200 px), **Gap** (0 to 64 px), and **Background** (Colour or Blur).',
          '**Camera area and crop.** Click **Set camera area** to draw a box around your facecam in the wide recording. Or turn on **Crop picture** to reframe on the stage.',
        ],
      },
      {
        id: 'reels-timeline-and-shortcuts',
        title: 'The Reels timeline',
        paras: [
          'Arrange video clips, captions, overlays, text, detached voice, sound effects, and music across up to 80 tracks. Edit linked picture and sound together with a live fader mixer.',
        ],
        bullets: [
          '**Tools and splitting.** Switch between **Select** (`A` or `V`), **Blade** (`B`), and **Trim** (`T` for ripple, roll, and slip). Toggle **Snapping** (`N`) and split clips with `S` or `Cmd/Ctrl+B`.',
          '**Linking picture and sound.** Keep linked voice aligned using **Chain** (`Cmd/Ctrl+Shift+L`). Right-click a clip to **Take sound out**, **Put back in sync**, or **Link to selected video** (`Cmd/Ctrl+Option/Alt+L`).',
          '**Tracks and markers.** Double-click any track header to rename it (up to 40 characters), or click **Mute**, **Solo**, **Hide**, or **Lock**. Drag track bottom edges (`Alt`-drag to resize matching tracks). Press `M` to add up to 100 markers (Orange, Grey, Navy).',
          '**Timeline Mixer.** Open **Mixer** on the toolbar for vertical dB faders and a live master meter.',
          '**Zoom and scroll controls.** Click **Fit timeline** (`Shift+Z`), **Zoom out**, **Timeline zoom** slider, or **Zoom in**, or right-click **Zoom to single frames**. Hold `Cmd/Ctrl/Alt` and scroll (or pinch) to zoom. Hold `Shift` and scroll to resize tracks, or scroll normally to pan sideways.',
        ],
        table: {
          caption: 'Reels timeline keyboard shortcuts (`?` opens this list in the editor)',
          head: ['Action', 'Mac shortcut', 'Windows and Linux shortcut'],
          rows: [
            ['Play or pause', '`Space`', '`Space`'],
            ['Reverse, stop, fast forward', '`J` / `K` / `L`', '`J` / `K` / `L`'],
            [
              'Step 1 frame / Jump 1 second',
              '`Left`/`Right`, `Shift+Left/Right`',
              '`Left`/`Right`, `Shift+Left/Right`',
            ],
            ['Previous or next cut', '`Up` / `Down`', '`Up` / `Down`'],
            ['Start or end of reel', '`Home` / `End`', '`Home` / `End`'],
            ['Select, Blade, Trim tools', '`A` / `B` / `T`', '`A` / `B` / `T`'],
            ['Toggle snapping', '`N`', '`N`'],
            ['Toggle chain linked clips', '`Cmd+Shift+L`', '`Ctrl+Shift+L`'],
            ['Link or unlink selected clips', '`Cmd+Option+L`', '`Ctrl+Alt+L`'],
            ['Split at playhead', '`S` or `Cmd+B`', '`S` or `Ctrl+B`'],
            ['Trim start or end to playhead', '`Shift+[` / `Shift+]`', '`Shift+[` / `Shift+]`'],
            [
              'Nudge selected 1 / 10 frames',
              '`,` / `.` (`Shift` for 10)',
              '`,` / `.` (`Shift` for 10)',
            ],
            ['Add transition at nearest cut', '`Cmd+T`', '`Ctrl+T`'],
            ['Delete selected', '`Delete` / `Backspace`', '`Delete` / `Backspace`'],
            [
              'Copy, cut, paste, duplicate, select all',
              '`Cmd+C`/`X`/`V`/`D`/`A`',
              '`Ctrl+C`/`X`/`V`/`D`/`A`',
            ],
            ['Undo / Redo', '`Cmd+Z` / `Cmd+Shift+Z`', '`Ctrl+Z` / `Ctrl+Shift+Z`'],
            [
              'Add marker / Prev or next marker',
              '`M` / `Shift+Up`/`Down`',
              '`M` / `Shift+Up`/`Down`',
            ],
            [
              'Zoom in or out / Fit reel in view',
              '`Cmd++`/`-` / `Shift+Z`',
              '`Ctrl++`/`-` / `Shift+Z`',
            ],
            [
              'Context menu / Clear / Shortcuts list',
              '`Shift+F10` / `Esc` / `?`',
              '`Shift+F10` / `Esc` / `?`',
            ],
          ],
        },
        note: 'A reel holds up to 3 minutes (180,000 ms). It supports up to 200 segments, 300 overlay/text/sound items, 2,000 caption words, and 80 tracks.',
      },
      {
        id: 'reels-zooms',
        title: 'Zooms and punch zooms',
        paras: [
          'Zoom closer on plays or reactions on any clip, or add punch zooms automatically on the loudest words.',
        ],
        steps: [
          {
            t: 'Add manual or automatic zooms',
            d: 'Open the **Effects** tool and click **Auto punch zooms** to place zooms on peak moments. Or add a zoom in the segment inspector.',
          },
          {
            t: 'Adjust strength, timing, and focal target',
            d: 'Set **Strength** (105% to 400%) and **Ease** (Linear, Out, In-Out, or Hold). Set **Start**, **Duration** (at least 200 ms), **Ease in**, and **Ease out**. Click the crosshair picker, then click the zoom centre on the preview.',
          },
        ],
      },
      {
        id: 'reels-captions',
        title: 'Reels captions and pause cuts',
        paras: [
          'Create animated word captions on your computer and cut silent pauses in one click. You can fix spellings, adjust line breaks, and save caption styles.',
        ],
        bullets: [
          '**Generate and clean up.** In **Captions**, click **Make captions** (downloads the local speech model on first run and detects the language automatically). Use **Cut the pauses** to trim silent gaps across clips.',
          '**Edit words and lines.** On the **Text** tab, search words or double-click any word to fix spelling. Mark emphasis words with **Key word**, or adjust breaks with **Split line**, **Merge line**, **Split word**, and **Merge word**. Select words and click **Cut** to remove both the text and video.',
          '**Caption presets and size.** On the **Style** tab, choose **Punch**, **Hype**, **Clean**, **Plate**, **Sticker**, **Desi**, or **Build**, and pick any installed font. Set **Size** (36 to 220 px) and **Words** (1 to 5 per line).',
          '**Animation and colours.** Pick **Mode** (Word, Pop, Plate, or Build), **Capitals**, and screen position. Set colours for **Text**, **Spoken**, **Key word**, **Outline**, and **Shadow**.',
        ],
      },
      {
        id: 'reels-text-styles-and-animations',
        title: 'Text titles, animations, and Styles',
        paras: [
          'Drop styled headings or notes anywhere on the timeline and animate how words enter and leave. Save whole reel templates in **Styles**.',
        ],
        bullets: [
          '**Text and Titles.** Click **Text** (or `+` on the timeline toolbar) to add plain text or title cards up to 500 characters. Pick custom fonts, uppercase, alignment, outlines, shadows, and background plates.',
          '**14 text animations.** Set **Enter** and **Exit** lengths from 60 to 2,000 ms. Pick **Enter** and **Exit** styles from None, Fade, Pop, Bounce, Zoom, Blur, and Rise. Also pick Drop, Slide L, Slide R, Type, Flip, Wipe, or Spin.',
          '**Saved Styles.** Open **Styles** to save your layout, caption styling, colour look, and cut transition into up to 50 reusable styles.',
        ],
      },
      {
        id: 'stickers-overlays-and-keyframes',
        title: 'Stickers, overlays, and keyframes',
        paras: [
          'Layer emojis, vector shapes, see-through video effects, and your own graphics over clips. Animate size, position, rotation, or fade over time with keyframes.',
        ],
        bullets: [
          '**Add and align.** Add items from **Stickers**, **Effects**, or uploaded graphics. Align left, centre, right, top, middle, or bottom in the inspector, and set layer order.',
          '**Size, spin, and fade.** Set **X**/**Y**, **Overlay size** (15% to 400%), **Overlay rotation** (-180° to 180°), **Opacity** (0% to 100%), and **Fade in**/**Fade out**. Use **Copy look** and **Paste look** to copy settings.',
          '**Keyframes.** Add up to 100 keyframes per reel across overlays to glide, pop, spin, or fade graphics over time. Choose Linear, Out, In-Out, or Hold easing.',
        ],
      },
      {
        id: 'transitions-sound-and-looks',
        title: 'Transitions, sound, and colour looks',
        paras: [
          'Smooth cuts between segments with 44 transitions. Balance music and sound effects with voice ducking, and apply `.cube` colour grades.',
        ],
        bullets: [
          '**44 transitions.** Add cuts from **Fades**, **Slides**, **Wipes**, **Shapes**, and **Digital** under **Effects**. Press `Cmd/Ctrl+T` to apply the last transition at the nearest cut.',
          '**Sound effects and music.** Add sound effects or looping music beds under **Sounds**, and preview before dropping. Set **Mute**, **Volume** (-60 to +6 dB), **Fade in**/**Fade out**, and **Start in file** in the Audio inspector.',
          '**Speed, looping, and ducking.** In the Audio inspector, turn on **Loop** or set **Speed** (0.25x to 4x when not looping). Turn on **Duck under speech** so sound lowers when you talk.',
          '**Colour and looks.** In **Looks**, pick any installed 3D `.cube` look (Amount 0% to 100%). Adjust **Brightness**, **Contrast**, **Saturation**, and **Warmth** (-100 to 100), and click **All clips** to match segments.',
        ],
      },
      {
        id: 'resource-packs-and-imports',
        title: 'Resource packs and uploaded files',
        paras: [
          'Install optional free font, sound, sticker, overlay, and colour packs from **Resources**. Or upload your own media and fonts under **Yours**.',
        ],
        table: {
          caption: 'Downloadable Reels resource packs',
          head: ['Pack', 'Size', 'What is inside'],
          rows: [
            ['Essentials', '2.48 MB', '10 caption fonts, 24 sound effects, 24 stickers and shapes'],
            [
              'Latin Fonts',
              '5.09 MB',
              '81 display, sans, serif, handwritten, gaming, and monospace fonts',
            ],
            [
              'Indian Script Fonts',
              '5.29 MB',
              '42 fonts across Devanagari, Gurmukhi, Tamil, Telugu, Bengali, Gujarati, Kannada, Malayalam',
            ],
            [
              'Sound Effects',
              '13.19 MB',
              '410 royalty-free WAV sound effects (whooshes, risers, impacts, foley, jingles)',
            ],
            [
              'Background Music Loops',
              '13.52 MB',
              '30 looping stereo M4A music tracks tagged with mood and BPM',
            ],
            [
              'Stickers & Shapes',
              '19.29 MB',
              '530 3D emoji PNGs plus 70 vector shapes, arrows, badges, and callouts',
            ],
            ['Animated Stickers', '33.93 MB', '60 looping animated emoji sprite sheets'],
            [
              'Video Overlays',
              '31.83 MB',
              '40 transparent borders, vignettes, leaks, weather, and looping overlays',
            ],
            [
              'Video Overlays Vol. 2',
              '22.25 MB',
              '40 extra borders, gaming HUDs, weather effects, ripples, and end screens',
            ],
            [
              'Colour Looks',
              '28.50 MB',
              '80 3D `.cube` colour grades across cinema, warm, cool, noir, vintage, pastel, neon, game, and portrait groups',
            ],
          ],
        },
        after: [
          'Open **Resources** in the top bar (or inside **Text**, **Captions**, **Stickers**, **Sounds**, **Effects**, or **Looks**), then click install. Under **Yours** or **Resources**, upload your own files (up to 1 GB per file, 200 imported files max per reel). Supported types: `.mp4`, `.mov`, `.png`, `.jpg`, `.webp`, `.gif`, `.mp3`, `.m4a`, `.wav`, `.ogg`, `.flac`, `.ttf`, and `.otf`.',
        ],
      },
      {
        id: 'exporting-and-uploading-reels',
        title: 'Exporting and uploading Reels',
        paras: [
          'Save finished reels locally as MP4 files with balanced loudness. Then review or publish them straight from your Clips library.',
        ],
        steps: [
          {
            t: 'Choose export size and frame rate',
            d: 'Turn **Even loudness** (-14 LUFS) on or off in the **Reel** panel and click **Export**. Enter a **File name** and choose **Size** (1080p / 1,920 px tall or 720p / 1,280 px tall). Pick **Frame rate** (30 fps or 60 fps).',
          },
          {
            t: 'Save and upload',
            d: 'You can also export all **Kept** reels in one batch from the **Review** header. Completed exports appear in your Clips library ready to upload to YouTube Shorts or share elsewhere.',
          },
        ],
      },
    ],
    faq: [
      {
        q: 'Can I edit or save clips and reels from my phone?',
        a: 'No. Saving replays, trimming clips, scanning highlights, and installing packs work only on the desktop computer running Ferrocast. Editing and exporting Reels also run there.',
      },
      {
        q: 'Why does the Clip window have no volume slider?',
        a: 'The Clip window focuses on trimming, burning captions, and YouTube upload. To balance sound across clips, turn on **Even out the loudness** in **Compile**. Or open the clip in **Reels** where each track has faders, fades, speed, and **Duck under speech**.',
      },
      {
        q: 'Can I choose the caption language in Reels?',
        a: 'Reels captioning uses the local speech model with automatic language detection rather than a language dropdown. Double-click any word on the **Text** tab to fix spellings or split words manually.',
      },
      {
        q: 'What is included in Ferrocast Pro for Clips and Reels?',
        a: 'Only the **Smart** title and hashtag generator (up to 15 suggestions a day) needs Ferrocast Pro. Replay saving, trimming, `.srt` captions, YouTube upload, highlight detection, all 10 resource packs, timeline editing, and exporting are free.',
      },
      {
        q: 'What limits apply to YouTube Shorts uploads?',
        a: 'Tick **Send as a Short** in the Clip window’s **YouTube** tab. It works for square or vertical videos up to 3 minutes (180 seconds). Ferrocast adds `#Shorts` for YouTube and tracks the 100 uploads per day limit.',
      },
    ],
    related: [
      {
        href: '/docs/studio/',
        label: 'Studio setup',
        text: 'Set up Live captions voice triggers, Instant replay, and the Vertical canvas.',
      },
      {
        href: '/docs/going-live/',
        label: 'Going live',
        text: 'Set up the Replay buffer, Recording formats and tracks, and Vertical destinations.',
      },
      {
        href: '/docs/chat-and-bot/',
        label: 'Chat and bot',
        text: 'Set up chat triggers like `!clip` and moderator cooldown settings.',
      },
      {
        href: '/docs/pro-and-account/',
        label: 'Pro and account',
        text: 'See what Ferrocast Pro adds, including Smart reel title ideas and daily quotas.',
      },
    ],
    cta: {
      title: 'Capture more while live',
      text: 'Set up your Replay buffer and vertical canvas settings before your next stream.',
    },
  },
}
