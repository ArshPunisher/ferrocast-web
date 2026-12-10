// Every built-in design, in gallery order. To add one: write a file (one design each) under
// alerts/, themes/ or widgets/, import it here, and run `pnpm --filter @ferrocast/designs test`.
// See docs/CONTRIBUTING-designs.md. Future packs append to this list; ids never change once shipped.

import type { Design } from '@ferrocast/api'
import forge from './themes/forge'
import arcadeNight from './themes/arcade-night'
import goalBar from './widgets/goal-bar'
import goalSegments from './widgets/goal-segments'
import labelLatest from './widgets/label-latest'
import labelTop from './widgets/label-top'
import eventList from './widgets/event-list'
import chatBox from './widgets/chat-box'
import synthwaveDrive from './themes/synthwave-drive'
import goalChevron from './widgets/goal-chevron'
import goalLiquid from './widgets/goal-liquid'
import goalTube from './widgets/goal-tube'
import goalTicks from './widgets/goal-ticks'
import goalCandy from './widgets/goal-candy'
import goalSketch from './widgets/goal-sketch'
import goalGold from './widgets/goal-gold'
import goalHp from './widgets/goal-hp'
import goalRing from './widgets/goal-ring'
import labelChip from './widgets/label-chip'
import labelBracket from './widgets/label-bracket'
import labelRibbon from './widgets/label-ribbon'
import labelSticker from './widgets/label-sticker'
import labelTicket from './widgets/label-ticket'
import labelUnderline from './widgets/label-underline'
import labelNeon from './widgets/label-neon'
import eventsTimeline from './widgets/events-timeline'
import eventsHud from './widgets/events-hud'
import eventsStickers from './widgets/events-stickers'
import eventsTicker from './widgets/events-ticker'
import eventsStack from './widgets/events-stack'
import chatSpeech from './widgets/chat-speech'
import chatTerminal from './widgets/chat-terminal'
import chatPaper from './widgets/chat-paper'
import chatGlass from './widgets/chat-glass'
import chatNeon from './widgets/chat-neon'
import rotatorNeon from './scenes/rotator-neon'
import rotatorRibbon from './scenes/rotator-ribbon'
import rotatorMinimal from './scenes/rotator-minimal'
import timerRing from './scenes/timer-ring'
import timerFlip from './scenes/timer-flip'
import timerPixel from './scenes/timer-pixel'
import nowPlayingCassette from './scenes/now-playing-cassette'
import nowPlayingVinyl from './scenes/now-playing-vinyl'
import overclock from './themes/overclock'
import chaiRain from './themes/chai-rain'
import doodleDesk from './themes/doodle-desk'
import pixelQuest from './themes/pixel-quest'
import vanguard from './themes/vanguard'
import prism from './themes/prism'
import gilded from './themes/gilded'
import mochiPop from './themes/mochi-pop'
import deepSpace from './themes/deep-space'
import diwaliLights from './themes/diwali-lights'
import midnightManor from './themes/midnight-manor'
import lofiLoft from './themes/lofi-loft'
import glitchDistrict from './themes/glitch-district'
import chromeBubble from './themes/chrome-bubble'
import sakuraBloom from './themes/sakura-bloom'
import phosphorTerminal from './themes/phosphor-terminal'
import floodlight from './themes/floodlight'
import pitWall from './themes/pit-wall'
import brutalMono from './themes/brutal-mono'
import chatLoft from './widgets/chat-loft'
import labelHazard from './widgets/label-hazard'
import goalBubble from './widgets/goal-bubble'
import chatSakura from './widgets/chat-sakura'
import chatPhosphor from './widgets/chat-phosphor'
import labelScoreboard from './widgets/label-scoreboard'
import labelTiming from './widgets/label-timing'
import eventsCredits from './widgets/events-credits'
import winterCabin from './themes/winter-cabin'
import tavernQuest from './themes/tavern-quest'
import oceanDepths from './themes/ocean-depths'
import tokyoNeon from './themes/tokyo-neon'
import cleanStudio from './themes/clean-studio'
import cafeCorner from './themes/cafe-corner'
import labelKraft from './widgets/label-kraft'
import eventsQuestLog from './widgets/events-quest-log'
// 25 Oct: the motion themes (a live world, music that moves, a sound element; eight screens)
import hexPulse from './themes/hex-pulse'
import nightDrive from './themes/night-drive'
import wasteland from './themes/wasteland'
import circuit from './themes/circuit'
import neonTunnel from './themes/neon-tunnel'
import nightDunes from './themes/night-dunes'
import lavaForge from './themes/lava-forge'
import arenaLights from './themes/arena-lights'
import codeRainCity from './themes/code-rain-city'
import orbit from './themes/orbit'
import deepSonar from './themes/deep-sonar'
import cleanGlass from './themes/clean-glass'
import solidMinimal from './themes/solid-minimal'
import boldStreamer from './themes/bold-streamer'

import sparkBuddy from './alerts/spark-buddy'
import sparkBurst from './alerts/spark-burst'
import sparkGlow from './alerts/spark-glow'
import sparkSnap from './alerts/spark-snap'
import sparkyCheers from './alerts/sparky-cheers'
import sparkyReacts from './alerts/sparky-reacts'
import sparkyPeeks from './alerts/sparky-peeks'
import sparkyPresents from './alerts/sparky-presents'

export const BUILTINS: readonly Design[] = [
  forge,
  arcadeNight,
  goalBar,
  goalSegments,
  labelLatest,
  labelTop,
  eventList,
  chatBox,
  synthwaveDrive,
  overclock,
  chaiRain,
  doodleDesk,
  pixelQuest,
  vanguard,
  prism,
  gilded,
  mochiPop,
  deepSpace,
  diwaliLights,
  midnightManor,
  goalChevron,
  goalLiquid,
  goalTube,
  goalTicks,
  goalCandy,
  goalSketch,
  goalGold,
  goalHp,
  goalRing,
  labelChip,
  labelBracket,
  labelRibbon,
  labelSticker,
  labelTicket,
  labelUnderline,
  labelNeon,
  eventsTimeline,
  eventsHud,
  eventsStickers,
  eventsTicker,
  eventsStack,
  chatSpeech,
  chatTerminal,
  chatPaper,
  chatGlass,
  chatNeon,
  rotatorNeon,
  rotatorRibbon,
  rotatorMinimal,
  timerRing,
  timerFlip,
  timerPixel,
  nowPlayingCassette,
  nowPlayingVinyl,
  lofiLoft,
  glitchDistrict,
  chromeBubble,
  sakuraBloom,
  phosphorTerminal,
  floodlight,
  pitWall,
  brutalMono,
  chatLoft,
  labelHazard,
  goalBubble,
  chatSakura,
  chatPhosphor,
  labelScoreboard,
  labelTiming,
  eventsCredits,
  winterCabin,
  tavernQuest,
  oceanDepths,
  tokyoNeon,
  cleanStudio,
  cafeCorner,
  labelKraft,
  eventsQuestLog,
  hexPulse,
  nightDrive,
  wasteland,
  circuit,
  neonTunnel,
  nightDunes,
  lavaForge,
  arenaLights,
  codeRainCity,
  orbit,
  deepSonar,
  cleanGlass,
  solidMinimal,
  boldStreamer,
  // 4.2: Ferrocast's own characters (Spark and Sparky), drawn by the overlay.
  sparkBuddy,
  sparkBurst,
  sparkGlow,
  sparkSnap,
  sparkyCheers,
  sparkyReacts,
  sparkyPeeks,
  sparkyPresents,
]
