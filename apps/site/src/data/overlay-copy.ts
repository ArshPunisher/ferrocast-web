// Hand-written words for each pack on /overlays/. The facts (scenes, on-screen text,
// sizes, licence) come from overlay-packs.json, which scripts/sync-overlays.mjs copies from
// the store catalog. Everything here describes what the preview pictures really show, so
// each page says something its neighbours cannot. Sample names in the previews ("NovaRiver",
// "twitch.tv/novaplays") are placeholders; the app swaps in the streamer's own.
//
// Keep to plain hyphens: the site tests refuse long dashes in built text.

export type GroupKey =
  'cozy' | 'neon' | 'retro' | 'anime' | 'dark' | 'gaming' | 'minimal' | 'alerts'

export const GROUPS: { key: GroupKey; title: string; blurb: string }[] = [
  {
    key: 'cozy',
    title: 'Cozy and cute',
    blurb: 'Soft light, pastel fields and warm rooms for chatty, relaxed streams.',
  },
  {
    key: 'neon',
    title: 'Neon, cyberpunk and sci-fi',
    blurb: 'Glowing rails, rainy alleys and deep space for night-time and tech streams.',
  },
  {
    key: 'retro',
    title: 'Retro, pixel and vaporwave',
    blurb: '8-bit type, arcade prompts and a pink-and-cyan sunset.',
  },
  {
    key: 'anime',
    title: 'Anime and Japanese-inspired',
    blurb: 'Illustrated Japanese fantasy: cherry blossom dawns and oni masks.',
  },
  {
    key: 'dark',
    title: 'Dark fantasy and horror',
    blurb: 'Candle-lit stone, a cracked moon and a phoenix for story-driven and spooky streams.',
  },
  {
    key: 'gaming',
    title: 'Esports, shooter and racing',
    blurb: 'Bold type, countdowns and hard-edged frames for competitive and action games.',
  },
  {
    key: 'minimal',
    title: 'Minimal and elegant',
    blurb: 'Gold on black marble and an ink-wash pond, for streams that want a quiet frame.',
  },
  {
    key: 'alerts',
    title: 'Alert-only packs',
    blurb: 'Follow, sub, raid and tip alerts you can mix with any scene pack.',
  },
]

export interface PackCopy {
  group: GroupKey
  /** The look, in the words people search for: "cyberpunk", "lo-fi cozy". Used in titles. */
  style: string
  /** One short phrase for the meta description (10 to 45 characters, ends with a period). */
  hook: string
  /** The picture, as a noun phrase, for alt text. */
  scenery: string
  /** Two to four real sentences about how the pack looks and moves. */
  look: string
  /** What the alert in the preview shows, as a sentence fragment after "The alert is". */
  alertLook: string
  /** One sentence on who it suits. */
  bestFor: string
}

export const COPY: Record<string, PackCopy> = {
  'chrome-alley': {
    group: 'neon',
    style: 'cyberpunk',
    hook: 'A robot cat in a rainy neon alley.',
    scenery: 'a chrome robot-cat drone with glowing eyes in a rainy neon alley',
    look: 'A chrome robot-cat drone with laser whiskers and glowing magenta and cyan eyes watches from a rain-soaked alley, with steam drifting past the neon signs. The background loops quietly, so the screen feels alive without fighting your words. Titles glow in a wide techno face and speak in hacker lines like “System booting”, “Signal lost” and “Jacked out”.',
    alertLook:
      'the cat drone’s face beside a dark nameplate with a hot magenta name and the line “Welcome to the alley.”',
    bestFor: 'It suits late-night games, hardware talk and anyone who wants a cyberpunk frame.',
  },
  emberhold: {
    group: 'dark',
    style: 'dark fantasy',
    hook: 'A glowing dragon egg in a stone niche.',
    scenery: 'a cracked dragon egg glowing in a candle-lit stone niche',
    look: 'A cracked dragon egg glows in an arched stone niche, with a lit candle and a green banner beside it. Everything sits in ember orange and old gold, and the background loops so the candlelight stays alive. Screen titles are set in a medieval display face and read like a quest log: “Quest begins soon”, “Resting at camp”, “Quest complete”.',
    alertLook:
      'a molten, cracked emblem above a deep-green plaque with gold lettering and the line “The egg stirs.”',
    bestFor: 'It suits RPGs, tabletop nights and story-heavy games.',
  },
  'hollow-hour': {
    group: 'dark',
    style: 'horror',
    hook: 'A cracked moon with a slit-pupil eye.',
    scenery: 'a pale moon with a slit-pupil eye over a dark, tangled forest',
    look: 'A pale moon with a slit-pupil eye hangs over a dark forest of bare branches, with a single lantern glowing at the edge of the frame. Bone-white type glows softly against deep reds and blacks. The words keep a spooky voice: “The hour is near”, “Do not follow the light”, “Lights out”.',
    alertLook: 'a dark plaque with a glowing red name and “The hour grows darker”.',
    bestFor: 'It suits horror games, ghost stories and Halloween streams.',
  },
  'iron-wolf': {
    group: 'gaming',
    style: 'gaming',
    hook: 'An armoured wolf with searchlights.',
    scenery: 'an armoured steel-blue wolf with red eyes in front of a snowy hangar',
    look: 'An armoured wolf with red eyes snarls out of a snowy hangar yard, with searchlights crossing the sky behind it. Steel blue and warning red keep the palette cold and military. The starting screen carries a countdown timer, and the in-game layout adds a goal bar beside the latest-follower label.',
    alertLook:
      'the wolf head bursting out of a light-blue-edged plate that reads “Joined the pack” and “The wolf howls.”',
    bestFor: 'It suits shooters, squad games and team-based competitive streams.',
  },
  'kitsune-dawn': {
    group: 'anime',
    style: 'anime',
    hook: 'A nine-tailed fox at cherry-blossom dawn.',
    scenery: 'a paper-lantern fox with nine tails by a torii gate under cherry blossoms',
    look: 'A fox with nine paper-lantern tails sits beside a red torii gate while cherry blossom petals fall through a pink and lilac dawn sky. The illustration is soft and painterly, and the lettering is a chunky rounded face in warm gold. Phrases like “Dawn is near” and “Until sunrise” keep the mood hopeful instead of loud.',
    alertLook:
      'the fox bowing in a burst of petals next to a deep-indigo plate that reads “joined the dawn.”',
    bestFor: 'It suits JRPGs, visual novels, art streams and anyone after an anime-style look.',
  },
  'lantern-reef': {
    group: 'cozy',
    style: 'underwater',
    hook: 'A glowing jellyfish over a coral reef.',
    scenery: 'a glowing jellyfish lantern drifting over a coral reef in deep teal water',
    look: 'A jellyfish lantern glows over a coral reef, with light shafts falling through deep teal water and small fish passing by. Coral pink against the blue keeps it friendly, and the rounded type bounces in like bubbles. The lines play along: “Diving in soon”, “Back in a bubble”, “Surfacing”.',
    alertLook:
      'a small glowing jellyfish beside a dark teal plate with “joined the reef” and “Bubbles everywhere.”',
    bestFor: 'It suits cosy games, ocean-themed streams and relaxed chat.',
  },
  'mochi-meadow': {
    group: 'cozy',
    style: 'kawaii',
    hook: 'A round mochi creature on a pastel hill.',
    scenery: 'a round white mochi creature with a leaf hat on a pastel pink and green meadow',
    look: 'A round white mochi creature with a leaf hat rests on a pastel hillside of pink and mint, with petals blowing across the frame. Dusty plum type sits on soft pink panels, and the whole pack bounces gently. It talks like a sleepy pet: “Puff is waking up”, “Napping for a bit”, “Thanks for hanging out”.',
    alertLook:
      'the mochi creature in a shower of tiny pink hearts above a soft cream plate with “hopped in” and “Puff is so happy!”',
    bestFor: 'It suits cozy games, art streams and gentle just-chatting nights.',
  },
  'neon-grid-night': {
    group: 'neon',
    style: 'neon',
    hook: 'Midnight synth grid with cyan and pink.',
    scenery: 'a dark city skyline over a glowing cyan synth grid',
    look: 'A midnight skyline stands over a glowing synth grid, with cyan and magenta rails tracing every panel. Instead of a painted background it uses crisp dark HUD panels, so the screens carry more information: a countdown, a now-playing strip, an events feed, a goal bar and top-fan and session-follow cards. Headings glow like tube lighting and read “Signal online”, “Standby mode” and “Signal sign-off”.',
    alertLook:
      'a tube-lit plate with a heart icon, the name in cyan and “Locked onto the grid” in white above “Welcome to the night run.”',
    bestFor: 'It suits synthwave fans, tech talk and streams that want data on screen.',
  },
  'night-raven': {
    group: 'neon',
    style: 'street art',
    hook: 'A spray-paint raven over rainy rooftops.',
    scenery: 'a raven in teal and violet spray paint over rainy rooftops and distant lightning',
    look: 'A raven in teal and violet spray paint spreads its wings over rainy rooftops, with water towers and lightning in the distance. Paint drips and splatter frame the corners, and the type switches between a wide-spaced serif and a tall condensed sans. The starting screen shows a countdown under the line “The night shift begins.”',
    alertLook:
      'the raven landing in a spray of paint above a black plate with the name in glowing teal and “The raven nods.”',
    bestFor: 'It suits night-time streams, stealth games and anyone who likes a street-art edge.',
  },
  'obsidian-gilt': {
    group: 'minimal',
    style: 'black and gold',
    hook: 'Gold rings on black marble.',
    scenery: 'two interlocking gold rings on black marble inside a thin gold frame',
    look: 'Two interlocking gold rings sit on black marble inside a fine gold frame, with gold dust drifting across it. The type is a refined high-contrast serif in cream, with generous space around every line. The tone is a theatre programme more than a game stream: “Begins shortly”, “A brief intermission”, “Thank you”.',
    alertLook:
      'the golden rings with sparks above a black plate lettered in gold, reading “has arrived” and “Welcome.”',
    bestFor: 'It suits talks, music, podcasts and any stream that wants to look formal.',
  },
  'oni-blade': {
    group: 'anime',
    style: 'dark Japanese',
    hook: 'An oni mask in toxic green and violet.',
    scenery: 'a green-eyed oni mask in storm-lit temple ruins with dripping green and violet paint',
    look: 'An oni mask with glowing green eyes looks out of storm-lit temple ruins, framed by dripping toxic-green and violet paint. Lightning flashes behind the clouds, and the headings are set in tall, narrow capitals. The starting screen shows a lime countdown under “The gate opens”, and the ending reads “Gate closed”.',
    alertLook:
      'the oni mask breaking apart over a black plate with lime lettering that says “entered the gate” and “The oni grins.”',
    bestFor: 'It suits action games, fighting games and anime-inspired channels.',
  },
  'orbit-drift': {
    group: 'neon',
    style: 'space',
    hook: 'A ringed planet drifting through a nebula.',
    scenery: 'a violet and teal ringed planet with a tiny moon and a probe in a nebula',
    look: 'A violet and teal ringed planet drifts through a nebula, with a tiny moon and a small probe orbiting it. The headings are wide, light capitals set at the left, leaving the planet clear on the right. Lines like “Launch soon”, “Holding orbit” and “Signal ends” give it a calm mission-control voice.',
    alertLook:
      'a small ringed planet beside a dark plate with the name in teal capitals and “Rings aligned.”',
    bestFor: 'It suits space games, science talk and relaxed late-night streams.',
  },
  'paper-cut-spring': {
    group: 'cozy',
    style: 'paper craft',
    hook: 'Layered cardstock hills and blossoms.',
    scenery: 'layered cardstock hills, a paper sun and cherry blossoms in soft green',
    look: 'Layered cardstock hills, a paper sun and drifting blossoms form a sunlit spring diorama. Cream paper cards hold the text, with thick dark outlines and soft shadows that make everything feel cut by hand. Like Neon Grid Night, it is built from panels instead of artwork, so the screens also carry a countdown, a now-playing strip, an events feed and a goal bar. The copy is gentle: “Steeping tea and unfolding the stream.”',
    alertLook:
      'a cream paper card with a heart, the name in deep raspberry and “stopped by the garden”, with petals falling.',
    bestFor: 'It suits crafts, cozy games, tea-and-chat streams and spring events.',
  },
  'phoenix-rise': {
    group: 'dark',
    style: 'fire',
    hook: 'A flaming phoenix over a canyon sunset.',
    scenery: 'a flaming gold phoenix with spread wings above a canyon at sunset',
    look: 'A flaming phoenix with spread wings fills the top of the frame above a canyon at sunset, with embers rising off it. Gold and ember orange sit on near-black, and the headings use a high-contrast serif in glowing orange gold. The starting screen counts down under “Rising soon”, and the BRB screen says “Embers still glowing.”',
    alertLook:
      'a red phoenix bursting into sparks above a black plate with gold capitals reading “rose” and “Fire catches.”',
    bestFor: 'It suits comeback stories, fantasy games and streams that want drama.',
  },
  'pixel-pier': {
    group: 'retro',
    style: 'pixel art',
    hook: 'A pixel-art rocket on a night pier.',
    scenery: 'a pixel-art rocket parked on a wooden pier over a night sea with a pixel moon',
    look: 'A pixel-art rocket is parked at the end of a wooden pier, with a pixel moon and a rippling night sea behind it. Everything is drawn on a visible pixel grid and lettered in chunky 8-bit type. The screens play arcade: “Insert coin”, “Player one ready?”, “Pause” and “Game over”, with a yellow countdown on the starting screen.',
    alertLook:
      'a small red pixel rocket launching in a spray of sparks above a navy plate with “joined the game” and “Player two ready.”',
    bestFor: 'It suits retro games, indie platformers and speedruns.',
  },
  'redline-run': {
    group: 'gaming',
    style: 'racing',
    hook: 'A flaming racing wheel at night.',
    scenery: 'a flaming racing wheel and speed gauge on a night road with a checkered flag',
    look: 'A flaming racing wheel and a red speed gauge race along a night road, with a checkered flag at the corner and sparks flying. White italic capitals sit on the dark side of the frame and a yellow countdown ticks above them. The copy talks pit lane: “Engines warming”, “Pit stop”, “Checkered flag”.',
    alertLook:
      'the burning wheel inside a ring of sparks beside a black plate with yellow lettering that reads “hit the track” and “Full throttle.”',
    bestFor: 'It suits racing sims, arcade racers and anything with an engine.',
  },
  rookline: {
    group: 'gaming',
    style: 'esports',
    hook: 'A steel rook shield cracked by lightning.',
    scenery: 'a steel rook shield cracked by lime lightning in a dark esports arena',
    look: 'A steel rook shield cracked by lime lightning stands in a dark arena with a glowing hexagon floor. Hard grey capitals and lime accents give it the feel of a tournament broadcast. The starting screen carries a lime countdown in a wide bar, plus an empty dark panel in the corner, under “Match starts soon”.',
    alertLook:
      'the shield above a dark plate with lime capitals reading “joined the roster” and “Rook slam.”',
    bestFor: 'It suits strategy games, team scrims and tournament-style broadcasts.',
  },
  'spraycan-row': {
    group: 'gaming',
    style: 'graffiti',
    hook: 'A crowned spray-can on a brick wall.',
    scenery: 'a crowned spray-can mascot with a toothy grin in front of a graffiti brick wall',
    look: 'A crowned spray-can mascot with a toothy grin leans against a brick wall covered in yellow, cyan and magenta graffiti. The headings are set in a loud tagger-style face and the small lines in a spray-stencil font. The tone is cheeky: “Fresh paint drying”, “Cap on, paint wet”, “That is a wrap”.',
    alertLook:
      'the spray-can mascot splattering paint above a dark plate with yellow lettering that says “tagged along” and “Fresh paint.”',
    bestFor: 'It suits music, art, skate and party games with a loud personality.',
  },
  'still-pond': {
    group: 'minimal',
    style: 'zen',
    hook: 'Balanced stones in a misty ink-wash pond.',
    scenery: 'five balanced stones and a red maple leaf in a misty ink-wash pond',
    look: 'Five balanced stones and a single red maple leaf sit in a misty ink-wash pond, with reeds and faint mountains behind. It is the calmest pack in the store: very slow movement, soft grey-green tones and a brush-style type that reads like handwriting. The lines ask for a breath: “Breathe in”, “A short pause”, “Breathe out”.',
    alertLook:
      'the stacked stones with a red leaf next to a pale plate that says “found the pond” and “Ripples spread.”',
    bestFor: 'It suits meditation, study streams, calm music and slow games.',
  },
  'sunset-plaza': {
    group: 'retro',
    style: 'vaporwave',
    hook: 'A chrome dolphin over a pink sunset.',
    scenery:
      'a chrome dolphin leaping over a striped pink sunset with palm trees and a checkered grid',
    look: 'A chrome dolphin leaps over a striped pink sunset framed by palm trees and a pink and cyan checkered floor. White outlined capitals sit in dark purple panels so they stay readable on top of the bright sky. It speaks in retro one-liners: “Sunset loading”, “Be right back” and “Fade out”.',
    alertLook:
      'the dolphin glittering beside a purple plate with a hot-pink name and “cruised in” above “Glitter and chrome.”',
    bestFor: 'It suits synthwave, retro games, lo-fi music and anything 80s.',
  },
  'vector-ops': {
    group: 'gaming',
    style: 'tactical',
    hook: 'A tactical helmet with a glowing red visor.',
    scenery: 'a tactical helmet with a glowing red visor over a smoky night city',
    look: 'A tactical helmet with a glowing red visor sits in the foreground of a smoky night city, with red ink splatter and off-white paint around it. Headings are bold condensed capitals in red, with a red countdown on the starting screen. It talks like a mission briefing: “Stream starting”, “Stand by for the next drop”, “Stream ended”.',
    alertLook:
      'the helmet breaking out of a cloud of red debris above a black plate with “joined the squad” and “Welcome in.”',
    bestFor: 'It suits tactical shooters, battle royales and squad play.',
  },
  'viper-sight': {
    group: 'gaming',
    style: 'FPS',
    hook: 'A coiled viper inside an orange crosshair.',
    scenery: 'a coiled viper inside an orange crosshair over a dusty desert compound',
    look: 'A coiled viper sits inside an orange crosshair, with dust clouds rolling over a desert compound behind it. Orange and sand tones keep it warm, and the type is a tall condensed sans with an orange countdown beside the title. The lines are written for snipers: “Lock in. Almost live.”, “Holding position.”',
    alertLook:
      'the viper in a red crosshair above a black plate with orange lettering that reads “locked on” and “Target acquired.”',
    bestFor: 'It suits FPS games, sniper play and stealth streams.',
  },
  'window-seat': {
    group: 'cozy',
    style: 'lo-fi cozy',
    hook: 'A sleepy tabby on a rainy windowsill.',
    scenery: 'a sleepy tabby cat on a rainy windowsill with a fern, books and a steaming mug',
    look: 'A sleepy tabby naps on a rainy windowsill beside a fern and a steaming mug, with warm lamplight and blurred city bokeh outside the glass. The handwriting-style type sits straight on the window, so nothing boxes in your face or game. It reads like a note left on a table: “Tea is brewing”, “Stay cozy”, “Good night”.',
    alertLook:
      'a round window with the napping cat beside a plum plate with the name in orange handwriting, “pulled up a seat” and “Tea for two.”',
    bestFor: 'It suits lo-fi music, study streams, cozy games and late-night chat.',
  },
  cinder: {
    group: 'alerts',
    style: 'mascot',
    hook: 'An ember mascot that hops in and sparks.',
    scenery:
      'a round orange ember mascot with a flame on its head waving beside a dark alert plate',
    look: 'Cinder is the Ferrocast ember mascot: a round orange creature with a flame on its head and big sparkling eyes. When an event fires it hops in, double-jumps and bursts into sparks, while a dark plate shows the name in orange and the action in white.',
    alertLook:
      'the ember mascot waving next to a dark plate that reads “just followed!” with the name in orange.',
    bestFor: 'It suits any channel that wants a cheerful, character-led alert.',
  },
  ferri: {
    group: 'alerts',
    style: 'robot mascot',
    hook: 'An iron boiler-bot that steams up.',
    scenery: 'an iron boiler-bot mascot with a glowing furnace belly and a puff of steam',
    look: 'Ferri is an iron boiler-bot with blue eyes, rivets and a glowing furnace in its belly. A puff of steam rises off its head as it raises both arms and grins, then the plate announces the event in orange and white. The look is chunky and a little steampunk.',
    alertLook:
      'the boiler-bot cheering with a plume of steam beside a dark plate that reads “fired up!” with the name in orange.',
    bestFor: 'It suits maker, mechanical and sci-fi channels that like a mascot.',
  },
  zip: {
    group: 'alerts',
    style: 'lightning mascot',
    hook: 'A lightning-bolt mascot with a thumbs-up.',
    scenery: 'a golden lightning-bolt mascot with a blue eye, a ribbon ring and a thumbs-up',
    look: 'Zip is a golden lightning bolt with one bright blue eye. It zips in through a ribbon ring, gives a thumbs-up in a burst of sparks, while an italic plate carries the name and the action.',
    alertLook:
      'the bolt winking in a burst of sparks beside an italic plate that reads “zapped in!” with the name in orange.',
    bestFor: 'It suits fast games, speedruns and high-energy channels.',
  },
  'liquid-chrome': {
    group: 'alerts',
    style: 'chrome',
    hook: 'Glassy chrome with a calm glow.',
    scenery: 'a glassy cyan heart tile and a dark chrome plate with monospaced capitals',
    look: 'Liquid Chrome pairs a glassy cyan heart tile with a dark, softly lit plate edged in chrome. The name appears in cyan and the action in white, both in monospaced capitals, with a small sphere floating in the corner of the plate. Motion is smooth and unhurried, so it never competes with the game.',
    alertLook:
      'a glassy heart tile beside a dark plate that reads “FOLLOWED” and “WELCOME ABOARD.”',
    bestFor: 'It suits tech, productivity and creative streams that want polished, quiet alerts.',
  },
  'minimal-ink': {
    group: 'alerts',
    style: 'minimal black and white',
    hook: 'Editorial type in black and white.',
    scenery: 'a black heart tile and a plain white plate with bold black type',
    look: 'Minimal Ink drops colour altogether. A black heart tile sits beside a white plate with bold black type, a tiny mono tag that numbers the event, and a quiet subline underneath. The movement is clean and architectural.',
    alertLook:
      'a black heart tile next to a white plate that reads “NovaRiver followed” under a small “01 / FOLLOW” tag.',
    bestFor:
      'It suits talk shows, design and writing streams, and anyone who dislikes noisy alerts.',
  },
  'pixel-pop': {
    group: 'alerts',
    style: 'pixel',
    hook: 'Chunky pixel shapes with arcade motion.',
    scenery: 'a cyan pixel-bordered heart box and a navy plate with a yellow tag',
    look: 'Pixel Pop builds the alert from chunky pixel shapes: a cyan-bordered heart box, a navy plate with a matching cyan frame and a small yellow tag in the corner. Text is set in a blocky monospace, and the plate moves with arcade bounce. Contrast stays high, so it reads at a glance.',
    alertLook:
      'a heart box beside a navy plate with the name in cyan and “JOINED” in white above “NEW CHALLENGER”, with a “1UP” tag.',
    bestFor: 'It suits retro games, platformers and arcade-style channels.',
  },
}

/** Friendly names for the alert event keys in the catalog. */
export const EVENT_NAMES: Record<string, string> = {
  follow: 'Follows',
  sub: 'New subscriptions',
  resub: 'Resubscriptions',
  gift: 'Gifted subs',
  member: 'YouTube memberships',
  bits: 'Bits',
  kicks: 'Kicks on Kick',
  tip: 'Tips',
  superchat: 'Super Chats',
  raid: 'Raids',
  redeem: 'Channel point redeems',
}
