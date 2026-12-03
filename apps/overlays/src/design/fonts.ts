// Font families a design may name, as CSS stacks. Bundled fonts are loaded by the overlay
// page itself (no font CDN, R-52); Google Fonts and system names fall back to the closest
// bundled or system face when the computer doesn't have them.

import { isFontFamily } from '@ferrocast/api/design'

const SANS = "'Hanken Grotesk Variable', ui-sans-serif, system-ui, sans-serif"
const DISPLAY =
  "'Bricolage Grotesque Variable', 'Hanken Grotesk Variable', ui-sans-serif, system-ui, sans-serif"
const MONO = "'JetBrains Mono Variable', ui-monospace, 'SFMono-Regular', Menlo, monospace"
const SERIF = "Georgia, 'Times New Roman', serif"
const CONDENSED = "Impact, 'Arial Narrow Bold', 'Haettenschweiler', sans-serif"
const ROUNDED = "'Arial Rounded MT Bold', 'Hanken Grotesk Variable', sans-serif"
const HAND = "'Chalkboard SE', 'Comic Sans MS', 'Bricolage Grotesque Variable', cursive"

const BUNDLED: Record<string, string> = {
  'Bricolage Grotesque': DISPLAY,
  'Hanken Grotesk': SANS,
  'JetBrains Mono': MONO,
}

/** The Google Fonts families the designer offers, with what to fall back to. */
export const GOOGLE_FONTS: Record<string, string> = {
  Bangers: CONDENSED,
  'Press Start 2P': MONO,
  Poppins: SANS,
  Lora: SERIF,
  'Permanent Marker': HAND,
  Oswald: CONDENSED,
  Orbitron: MONO,
  Fredoka: ROUNDED,
  'Bebas Neue': CONDENSED,
  'Playfair Display': SERIF,
  'Space Grotesk': SANS,
  Rubik: SANS,
  Nunito: ROUNDED,
  Montserrat: SANS,
  Anton: CONDENSED,
  Righteous: DISPLAY,
  'Russo One': DISPLAY,
  'Luckiest Guy': CONDENSED,
  Caveat: HAND,
  'Caveat Brush': HAND,
  Pacifico: HAND,
  'Archivo Black': DISPLAY,
  Silkscreen: MONO,
  VT323: MONO,
  Audiowide: DISPLAY,
  Monoton: DISPLAY,
  Cinzel: SERIF,
  Creepster: CONDENSED,
  'Baloo 2': `${ROUNDED}, 'Kohinoor Devanagari'`,
  Teko: `${CONDENSED}, 'Kohinoor Devanagari'`,
  'Noto Sans Devanagari': `'Noto Sans Devanagari', 'Kohinoor Devanagari', ${SANS}`,
  Mukta: SANS,
  // 4.1 additions (all bundled, see DESIGN_FONTS).
  'Archivo Black': DISPLAY,
  'Black Ops One': DISPLAY,
  'Lilita One': ROUNDED,
  'Alfa Slab One': SERIF,
  'Dancing Script': HAND,
  Lobster: HAND,
  'Kaushan Script': HAND,
  Bungee: DISPLAY,
  Shrikhand: DISPLAY,
  'Pixelify Sans': MONO,
  Nosifer: DISPLAY,
  'Pirata One': SERIF,
  Sniglet: ROUNDED,
  'Bubblegum Sans': ROUNDED,
  'Chakra Petch': SANS,
  Rajdhani: CONDENSED,
  'Cormorant Garamond': SERIF,
  'Abril Fatface': SERIF,
}

/**
 * Google Fonts families that ship with Ferrocast (design/font-files.ts), so designs that
 * use them look the same offline. The rest fall back when the computer lacks them.
 */
export const DESIGN_FONTS: readonly string[] = [
  'Abril Fatface',
  'Alfa Slab One',
  'Archivo Black',
  'Black Ops One',
  'Bubblegum Sans',
  'Bungee',
  'Chakra Petch',
  'Cormorant Garamond',
  'Dancing Script',
  'Kaushan Script',
  'Lilita One',
  'Lobster',
  'Nosifer',
  'Pirata One',
  'Pixelify Sans',
  'Rajdhani',
  'Shrikhand',
  'Sniglet',
  'Anton',
  'Audiowide',
  'Baloo 2',
  'Bangers',
  'Bebas Neue',
  'Caveat',
  'Caveat Brush',
  'Cinzel',
  'Creepster',
  'Fredoka',
  'Monoton',
  'Orbitron',
  'Oswald',
  'Pacifico',
  'Playfair Display',
  'Press Start 2P',
  'Righteous',
  'Russo One',
  'Silkscreen',
  'Space Grotesk',
  'Teko',
  'VT323',
]

export const SYSTEM_FONTS: Record<string, string> = {
  Impact: CONDENSED,
  Georgia: SERIF,
  'Arial Black': `'Arial Black', ${DISPLAY}`,
  Verdana: `Verdana, ${SANS}`,
  'Trebuchet MS': `'Trebuchet MS', ${SANS}`,
  'Courier New': `'Courier New', ${MONO}`,
}

/** A safe CSS font-family value for a design's family name. */
export function fontStack(family: unknown): string {
  if (typeof family !== 'string' || !isFontFamily(family)) return DISPLAY
  if (family === 'system') return "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif"
  if (BUNDLED[family]) return BUNDLED[family]
  const fallback = GOOGLE_FONTS[family] ?? SYSTEM_FONTS[family] ?? DISPLAY
  // The name itself first: installed on this computer, it wins.
  return `'${family}', ${fallback}`
}

/** One style group of the font picker. */
export interface FontGroup {
  id: string
  label: string
  fonts: readonly string[]
}

/**
 * The bundled design fonts (all SIL Open Font License) as the picker groups them. Every entry of
 * `DESIGN_FONTS` is in exactly one group, so a font that ships is a font that can be picked.
 */
export const FONT_GROUPS: readonly FontGroup[] = [
  {
    id: 'bold',
    label: 'Bold',
    fonts: [
      'Anton',
      'Bebas Neue',
      'Bangers',
      'Oswald',
      'Russo One',
      'Archivo Black',
      'Black Ops One',
      'Lilita One',
      'Alfa Slab One',
    ],
  },
  {
    id: 'script',
    label: 'Script',
    fonts: ['Pacifico', 'Caveat', 'Caveat Brush', 'Dancing Script', 'Lobster', 'Kaushan Script'],
  },
  { id: 'retro', label: 'Retro', fonts: ['Monoton', 'Righteous', 'Bungee', 'Shrikhand'] },
  {
    id: 'pixel',
    label: 'Pixel',
    fonts: ['Press Start 2P', 'Silkscreen', 'VT323', 'Pixelify Sans'],
  },
  { id: 'horror', label: 'Horror', fonts: ['Creepster', 'Nosifer', 'Pirata One'] },
  {
    id: 'cute',
    label: 'Cute',
    fonts: ['Fredoka', 'Baloo 2', 'Sniglet', 'Bubblegum Sans'],
  },
  {
    id: 'tech',
    label: 'Tech',
    fonts: ['Orbitron', 'Audiowide', 'Space Grotesk', 'Teko', 'Chakra Petch', 'Rajdhani'],
  },
  {
    id: 'elegant',
    label: 'Elegant',
    fonts: ['Playfair Display', 'Cinzel', 'Cormorant Garamond', 'Abril Fatface'],
  },
]
