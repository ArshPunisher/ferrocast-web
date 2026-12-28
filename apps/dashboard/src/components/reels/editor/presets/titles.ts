import type { FontRef, Hex, Ms, ReelTextAnim, TextItem, TextStyle } from '@ferrocast/api'

/** `place.x` and `place.y` are parts of the canvas, 0 to 1. */
export type TitlePreset = Omit<TextItem, 'id' | 'at'> & {
  id: string
  label: string
}

export interface TitleGroup {
  id: string
  label: string
  items: TitlePreset[]
}

const ANTON: FontRef = { kind: 'builtin', ref: 'Anton' }
const MUKTA: FontRef = { kind: 'builtin', ref: 'Mukta' }

const INK: Hex = '#0b0e14'
const WHITE: Hex = '#ffffff'
const YELLOW: Hex = '#ffd426'
const CYAN: Hex = '#37e8ff'
const RED: Hex = '#f0304f'
const LIME: Hex = '#8dff4a'
const ORANGE: Hex = '#ff8a1f'
const PURPLE: Hex = '#7a3cff'

const BASE: TextStyle = {
  font: ANTON,
  size: 100,
  colour: WHITE,
  outline: 0,
  outline_colour: INK,
  shadow: 0,
  shadow_colour: '#000000',
  plate: null,
  spacing: 0,
  upper: false,
}

/** Bright letters with a heavy dark edge. */
const ink = (colour: Hex, size: number): TextStyle => ({
  ...BASE,
  size,
  colour,
  outline: 14,
  shadow: 9,
})
/** White letters with a bright edge. */
const glow = (edge: Hex, size: number): TextStyle => ({
  ...BASE,
  size,
  outline: 16,
  outline_colour: edge,
  shadow: 9,
  shadow_colour: INK,
})
/** Dark letters with a bright edge. */
const hollow = (edge: Hex, size: number): TextStyle => ({
  ...BASE,
  size,
  colour: INK,
  outline: 10,
  outline_colour: edge,
  shadow: 7,
})
/** Letters on a solid box, dark on a light box and white on a dark one. */
const tag = (box: Hex, size: number): TextStyle => ({
  ...BASE,
  size,
  colour: box === RED || box === PURPLE || box === INK ? WHITE : INK,
  plate: { colour: box, opacity: 100, pad: 28 },
  spacing: 2,
})
/** Rounder letters with a thin edge. */
const soft = (colour: Hex, size: number): TextStyle => ({
  ...BASE,
  font: MUKTA,
  size,
  colour,
  outline: 6,
  shadow: 4,
})
/** Rounder letters on a see-through dark box. */
const note = (colour: Hex, size: number): TextStyle => ({
  ...BASE,
  font: MUKTA,
  size,
  colour,
  plate: { colour: INK, opacity: 80, pad: 26 },
})

const at = (x: number, y: number, rotation = 0) => ({ x, y, scale: 1, rotation })

const enterMs = (kind: ReelTextAnim): Ms =>
  kind === 'typewriter' ? 700 : kind === 'bounce' || kind === 'spin' ? 380 : 280

function title(
  id: string,
  label: string,
  text: string,
  style: TextStyle,
  place: TitlePreset['place'],
  [enter, exit]: [ReelTextAnim, ReelTextAnim],
  dur: Ms,
  align: TitlePreset['align'] = 'center',
): TitlePreset {
  return {
    id,
    label,
    lane: 0,
    dur,
    text,
    align,
    place,
    enter,
    enter_dur: enterMs(enter),
    exit,
    exit_dur: 220,
    style,
  }
}

export const TITLE_GROUPS: TitleGroup[] = [
  {
    id: 'hook',
    label: 'Hook',
    items: [
      title(
        'hook-wait',
        'Wait for it',
        'WAIT FOR IT',
        ink(WHITE, 324),
        at(0.5, 0.26),
        ['pop', 'fade'],
        2200,
      ),
      title(
        'hook-watch',
        'Watch this',
        'WATCH THIS\nCLUTCH',
        glow(RED, 236),
        at(0.5, 0.27, -3),
        ['bounce', 'zoom'],
        2400,
      ),
      title(
        'hook-how',
        'How did that hit',
        'HOW DID\nTHAT HIT?!',
        tag(YELLOW, 236),
        at(0.5, 0.27),
        ['zoom', 'wipe'],
        2300,
      ),
      title(
        'hook-one-hp',
        '1 HP, zero chill',
        '1 HP.\nZERO CHILL.',
        hollow(CYAN, 236),
        at(0.5, 0.27),
        ['flip', 'fade'],
        2200,
      ),
      title(
        'hook-end',
        'Wait till the end',
        'WAIT TILL\nTHE END',
        tag(RED, 236),
        at(0.5, 0.27, -2),
        ['slide_left', 'slide_right'],
        2400,
      ),
      title(
        'hook-unreal',
        'Unreal shot',
        'UNREAL\nSHOT',
        ink(LIME, 236),
        at(0.5, 0.27, 4),
        ['spin', 'zoom'],
        2300,
      ),
    ],
  },
  {
    id: 'reaction',
    label: 'Reaction',
    items: [
      title(
        'react-insane',
        'Insane',
        'INSANE',
        glow(PURPLE, 330),
        at(0.5, 0.45, -6),
        ['bounce', 'zoom'],
        1600,
      ),
      title(
        'react-clean',
        'So clean',
        'SO CLEAN',
        ink(CYAN, 330),
        at(0.5, 0.45),
        ['wipe', 'fade'],
        1700,
      ),
      title(
        'react-cooked',
        'Cooked',
        'COOKED',
        hollow(ORANGE, 330),
        at(0.5, 0.46, 5),
        ['drop', 'zoom'],
        1600,
      ),
      title(
        'react-different',
        'Built different',
        'BUILT\nDIFFERENT',
        tag(PURPLE, 236),
        at(0.5, 0.46),
        ['zoom', 'fade'],
        1900,
      ),
      title('react-gg', 'GG EZ', 'GG EZ', ink(LIME, 330), at(0.5, 0.46), ['pop', 'rise'], 1600),
      title(
        'react-deleted',
        'Deleted',
        'DELETED',
        tag(INK, 330),
        at(0.5, 0.46, -4),
        ['flip', 'blur'],
        1600,
      ),
    ],
  },
  {
    id: 'lower_third',
    label: 'Lower third',
    items: [
      title(
        'lt-live',
        'Live gameplay',
        'LIVE GAMEPLAY\nRAW COMMS',
        note(WHITE, 132),
        at(0.09, 0.69),
        ['slide_left', 'fade'],
        3200,
        'left',
      ),
      title(
        'lt-rank',
        'Ranked lobby',
        'RANKED LOBBY\nSOLO QUEUE',
        tag(CYAN, 150),
        at(0.09, 0.69),
        ['wipe', 'wipe'],
        3200,
        'left',
      ),
      title(
        'lt-loadout',
        'My loadout',
        'ZERO RECOIL\nCUSTOM BUILD',
        ink(YELLOW, 150),
        at(0.08, 0.69),
        ['slide_left', 'slide_left'],
        3000,
        'left',
      ),
      title(
        'lt-day',
        'Challenge day',
        'DAY 47\nNO HIT RUN',
        soft(WHITE, 150),
        at(0.08, 0.69),
        ['rise', 'fade'],
        3000,
        'left',
      ),
      title(
        'lt-overtime',
        'Overtime',
        'OVERTIME\nMAP THREE',
        tag(RED, 150),
        at(0.91, 0.69),
        ['slide_right', 'slide_right'],
        3000,
        'right',
      ),
      title(
        'lt-pov',
        'Pro POV',
        'PRO POV\nHIGH SENS',
        note(LIME, 150),
        at(0.91, 0.69),
        ['slide_right', 'fade'],
        3000,
        'right',
      ),
    ],
  },
  {
    id: 'versus_score',
    label: 'Versus and score',
    items: [
      title('vs-1v4', '1 vs 4', '1 VS 4', glow(RED, 330), at(0.5, 0.26), ['zoom', 'fade'], 2200),
      title(
        'vs-1v5',
        '1 vs 5 ace',
        '1 VS 5\nACE',
        ink(YELLOW, 236),
        at(0.5, 0.27, -3),
        ['bounce', 'zoom'],
        2300,
      ),
      title(
        'vs-matchpoint',
        'Match point',
        '12 : 12\nMATCH POINT',
        tag(WHITE, 236),
        at(0.5, 0.27),
        ['flip', 'fade'],
        2400,
      ),
      title(
        'vs-comeback',
        'Down 0 to 3',
        'DOWN 0 - 3\nNEVER OVER',
        hollow(RED, 150),
        at(0.5, 0.69),
        ['rise', 'fade'],
        2600,
      ),
      title(
        'vs-final',
        'Final score',
        'FINAL 13 - 11',
        tag(LIME, 230),
        at(0.5, 0.7),
        ['wipe', 'fade'],
        2600,
      ),
      title(
        'vs-boss',
        'Boss 1 percent',
        'BOSS HP: 1%',
        glow(ORANGE, 280),
        at(0.5, 0.26),
        ['drop', 'blur'],
        2200,
      ),
    ],
  },
  {
    id: 'cta',
    label: 'Call to action',
    items: [
      title(
        'cta-follow',
        'Follow for more',
        'FOLLOW\nFOR MORE',
        tag(ORANGE, 150),
        at(0.5, 0.69),
        ['bounce', 'drop'],
        2600,
      ),
      title(
        'cta-subscribe',
        'Daily clips',
        'SUBSCRIBE\nDAILY CLIPS',
        tag(RED, 150),
        at(0.5, 0.69),
        ['pop', 'fade'],
        2600,
      ),
      title(
        'cta-rate',
        'Rate this play',
        'RATE THIS\nPLAY 1-10',
        ink(YELLOW, 150),
        at(0.5, 0.69),
        ['zoom', 'fade'],
        2600,
      ),
      title(
        'cta-duo',
        'Tag your duo',
        'TAG YOUR\nDUO',
        glow(PURPLE, 150),
        at(0.5, 0.69, -3),
        ['spin', 'zoom'],
        2400,
      ),
      title(
        'cta-part2',
        'Part two',
        'FULL MATCH\nPART TWO',
        hollow(LIME, 150),
        at(0.5, 0.69),
        ['slide_left', 'slide_right'],
        2600,
      ),
      title(
        'cta-save',
        'Save this',
        'SAVE THESE\nSETTINGS',
        tag(WHITE, 150),
        at(0.5, 0.69),
        ['rise', 'drop'],
        2600,
      ),
    ],
  },
  {
    id: 'chat',
    label: 'Chat',
    items: [
      title(
        'chat-clip',
        'Chat: clip that',
        'chat: CLIP THAT!',
        note(CYAN, 148),
        at(0.09, 0.7),
        ['typewriter', 'fade'],
        2400,
        'left',
      ),
      title(
        'chat-aimbot',
        'Chat says aimbot',
        'chat says\nAIMBOT',
        note(LIME, 150),
        at(0.09, 0.69),
        ['slide_left', 'fade'],
        2400,
        'left',
      ),
      title(
        'chat-mods',
        'Mods: W play',
        'mods: W PLAY',
        soft(ORANGE, 168),
        at(0.08, 0.7),
        ['typewriter', 'fade'],
        2400,
        'left',
      ),
      title(
        'chat-hindi',
        'Kya shot tha',
        'क्या शॉट था!',
        soft(YELLOW, 230),
        at(0.5, 0.69, -3),
        ['bounce', 'fade'],
        2200,
      ),
      title(
        'chat-what',
        'What was that',
        'NO WAY BRO\nWHAT WAS THAT',
        tag(PURPLE, 150),
        at(0.5, 0.69),
        ['pop', 'zoom'],
        2200,
      ),
      title(
        'chat-w',
        'W after W',
        'W AFTER W',
        ink(LIME, 230),
        at(0.5, 0.7, 4),
        ['drop', 'fade'],
        2000,
      ),
    ],
  },
  {
    id: 'countdown',
    label: 'Countdown',
    items: [
      title('cd-three', 'Three', '3', ink(YELLOW, 620), at(0.5, 0.46), ['zoom', 'fade'], 1000),
      title('cd-two', 'Two', '2', ink(ORANGE, 620), at(0.5, 0.46), ['zoom', 'fade'], 1000),
      title('cd-one', 'One', '1', ink(RED, 620), at(0.5, 0.46), ['zoom', 'fade'], 1000),
      title('cd-go', 'Go', 'GO!', glow(LIME, 330), at(0.5, 0.46, -4), ['bounce', 'zoom'], 1200),
      title(
        'cd-clock',
        'Two seconds left',
        '0:02 LEFT',
        tag(RED, 330),
        at(0.5, 0.26),
        ['pop', 'blur'],
        1800,
      ),
      title(
        'cd-spike',
        'Planted',
        'PLANTED\n3 SEC',
        hollow(YELLOW, 236),
        at(0.5, 0.27),
        ['flip', 'fade'],
        2000,
      ),
    ],
  },
  {
    id: 'clean',
    label: 'Clean',
    items: [
      title(
        'clean-day',
        'Day twelve',
        'day 12',
        soft(WHITE, 276),
        at(0.5, 0.26),
        ['fade', 'fade'],
        2600,
      ),
      title(
        'clean-chapter',
        'Chapter one',
        'chapter one',
        soft(CYAN, 194),
        at(0.5, 0.26),
        ['blur', 'blur'],
        2600,
      ),
      title(
        'clean-settings',
        'DPI and refresh',
        '1600 DPI\n400 HZ',
        note(WHITE, 150),
        at(0.09, 0.69),
        ['fade', 'fade'],
        3000,
        'left',
      ),
      title(
        'clean-duo',
        'Duo highlight',
        'duo highlight',
        note(YELLOW, 176),
        at(0.5, 0.7),
        ['rise', 'fade'],
        2600,
      ),
      title(
        'clean-warmup',
        'Aim warmup',
        'aim warmup',
        soft(LIME, 178),
        at(0.5, 0.7),
        ['wipe', 'wipe'],
        2600,
      ),
      title(
        'clean-try',
        'One last try',
        'one last try',
        soft(WHITE, 204),
        at(0.5, 0.7),
        ['typewriter', 'fade'],
        2800,
      ),
    ],
  },
]
