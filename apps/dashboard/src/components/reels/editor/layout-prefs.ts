/** Persistent layout, splitter, drawer, section, color, and asset preferences for the reel editor. */

const STORAGE_LAYOUT = 'fc.re.layout.v1'
const STORAGE_SECTIONS = 'fc.re.sections.v1'
const STORAGE_COLORS = 'fc.re.colors.v1'
const STORAGE_ASSETS = 'fc.re.assets.v1'

export const RAIL_WIDTH_PX = 64
export const SPLITTER_WIDTH_PX = 6
export const DEFAULT_LEFT_WIDTH = 296
export const MIN_LEFT_WIDTH = 236
export const MAX_LEFT_WIDTH = 440
export const DEFAULT_RIGHT_WIDTH = 296
export const MIN_RIGHT_WIDTH = 248
export const MAX_RIGHT_WIDTH = 440

export interface WorkspaceLayoutPrefs {
  leftFull: boolean
  rightFull: boolean
  leftWidth: number
  rightWidth: number
  leftOpen: boolean
  rightOpen: boolean
}

const DEFAULT_PREFS: WorkspaceLayoutPrefs = {
  leftFull: false,
  rightFull: false,
  leftWidth: DEFAULT_LEFT_WIDTH,
  rightWidth: DEFAULT_RIGHT_WIDTH,
  leftOpen: true,
  rightOpen: true,
}

const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, Math.round(v)))

function safeGet(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
  } catch {
    return null
  }
}

function safeSet(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value)
  } catch {
    // Ignore storage quota/sandbox restrictions gracefully.
  }
}

export function loadWorkspacePrefs(): WorkspaceLayoutPrefs {
  const raw = safeGet(STORAGE_LAYOUT)
  if (!raw) return { ...DEFAULT_PREFS }
  try {
    const parsed = JSON.parse(raw) as Partial<WorkspaceLayoutPrefs>
    return {
      leftFull: Boolean(parsed.leftFull),
      rightFull: Boolean(parsed.rightFull),
      leftWidth:
        typeof parsed.leftWidth === 'number' && Number.isFinite(parsed.leftWidth)
          ? clamp(parsed.leftWidth, MIN_LEFT_WIDTH, MAX_LEFT_WIDTH)
          : DEFAULT_LEFT_WIDTH,
      rightWidth:
        typeof parsed.rightWidth === 'number' && Number.isFinite(parsed.rightWidth)
          ? clamp(parsed.rightWidth, MIN_RIGHT_WIDTH, MAX_RIGHT_WIDTH)
          : DEFAULT_RIGHT_WIDTH,
      leftOpen: parsed.leftOpen !== false,
      rightOpen: parsed.rightOpen !== false,
    }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

export function saveWorkspacePrefs(prefs: WorkspaceLayoutPrefs): void {
  safeSet(
    STORAGE_LAYOUT,
    JSON.stringify({
      leftFull: Boolean(prefs.leftFull),
      rightFull: Boolean(prefs.rightFull),
      leftWidth: clamp(prefs.leftWidth, MIN_LEFT_WIDTH, MAX_LEFT_WIDTH),
      rightWidth: clamp(prefs.rightWidth, MIN_RIGHT_WIDTH, MAX_RIGHT_WIDTH),
      leftOpen: Boolean(prefs.leftOpen),
      rightOpen: Boolean(prefs.rightOpen),
    }),
  )
}

export interface ClampedSideWidths {
  leftWidth: number
  rightWidth: number
  maxLeftWidth: number
  maxRightWidth: number
}

/**
 * Clamps left and right drawer widths against the current shell width so the center
 * stage stays cleanly usable even at 1280x720 and never overflows horizontally.
 */
export function clampSideWidths(opts: {
  shellWidth: number
  leftOpen: boolean
  rightDockedOpen: boolean
  wantLeftWidth: number
  wantRightWidth: number
}): ClampedSideWidths {
  const { shellWidth, leftOpen, rightDockedOpen, wantLeftWidth, wantRightWidth } = opts
  if (!Number.isFinite(shellWidth) || shellWidth <= 0) {
    return {
      leftWidth: clamp(wantLeftWidth, MIN_LEFT_WIDTH, MAX_LEFT_WIDTH),
      rightWidth: clamp(wantRightWidth, MIN_RIGHT_WIDTH, MAX_RIGHT_WIDTH),
      maxLeftWidth: MAX_LEFT_WIDTH,
      maxRightWidth: MAX_RIGHT_WIDTH,
    }
  }

  const minStage = shellWidth >= 1180 ? 400 : 300
  const usedFixed =
    RAIL_WIDTH_PX + (leftOpen ? SPLITTER_WIDTH_PX : 0) + (rightDockedOpen ? SPLITTER_WIDTH_PX : 0)
  const budget = Math.max(
    MIN_LEFT_WIDTH + (rightDockedOpen ? MIN_RIGHT_WIDTH : 0),
    shellWidth - usedFixed - minStage,
  )

  let left = leftOpen ? clamp(wantLeftWidth, MIN_LEFT_WIDTH, MAX_LEFT_WIDTH) : wantLeftWidth
  let right = rightDockedOpen
    ? clamp(wantRightWidth, MIN_RIGHT_WIDTH, MAX_RIGHT_WIDTH)
    : wantRightWidth

  if (leftOpen && rightDockedOpen) {
    if (left + right > budget) {
      const overflow = left + right - budget
      const shrinkLeft = Math.min(left - MIN_LEFT_WIDTH, Math.ceil(overflow / 2))
      left -= shrinkLeft
      const shrinkRight = Math.min(right - MIN_RIGHT_WIDTH, overflow - shrinkLeft)
      right -= shrinkRight
      // What the right panel could not give comes from the left one.
      left -= Math.min(left - MIN_LEFT_WIDTH, overflow - shrinkLeft - shrinkRight)
    }
  } else if (leftOpen) {
    left = Math.min(left, Math.max(MIN_LEFT_WIDTH, Math.min(MAX_LEFT_WIDTH, budget)))
  } else if (rightDockedOpen) {
    right = Math.min(right, Math.max(MIN_RIGHT_WIDTH, Math.min(MAX_RIGHT_WIDTH, budget)))
  }

  const maxLeftWidth = rightDockedOpen
    ? Math.max(MIN_LEFT_WIDTH, Math.min(MAX_LEFT_WIDTH, budget - right))
    : Math.max(MIN_LEFT_WIDTH, Math.min(MAX_LEFT_WIDTH, budget))
  const maxRightWidth = leftOpen
    ? Math.max(MIN_RIGHT_WIDTH, Math.min(MAX_RIGHT_WIDTH, budget - left))
    : Math.max(MIN_RIGHT_WIDTH, Math.min(MAX_RIGHT_WIDTH, budget))

  return {
    leftWidth: Math.round(left),
    rightWidth: Math.round(right),
    maxLeftWidth: Math.round(maxLeftWidth),
    maxRightWidth: Math.round(maxRightWidth),
  }
}

/* -------------------------------------------------------------------------- */
/* Collapsible inspector sections persistence                                 */
/* -------------------------------------------------------------------------- */

export function loadSectionOpenMap(): Record<string, boolean> {
  const raw = safeGet(STORAGE_SECTIONS)
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    const clean: Record<string, boolean> = {}
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'boolean') clean[k] = v
    }
    return clean
  } catch {
    return {}
  }
}

export function setSectionOpenPref(sectionId: string, open: boolean): void {
  const map = loadSectionOpenMap()
  map[sectionId] = open
  safeSet(STORAGE_SECTIONS, JSON.stringify(map))
}

/* -------------------------------------------------------------------------- */
/* Recent colours & Favorite / Recent asset lists                             */
/* -------------------------------------------------------------------------- */

export const DEFAULT_SWATCHES = [
  '#ffffff',
  '#0c1218',
  '#ffa424',
  '#33d4ff',
  '#ff4d6d',
  '#34d399',
  '#a78bfa',
  '#facc15',
] as const

export function loadRecentColors(): string[] {
  const raw = safeGet(STORAGE_COLORS)
  if (!raw) return []
  try {
    const list = JSON.parse(raw) as unknown
    return Array.isArray(list)
      ? list
          .filter((c): c is string => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c))
          .slice(0, 10)
      : []
  } catch {
    return []
  }
}

export function pushRecentColor(hex: string): string[] {
  const normalized = hex.toLowerCase()
  if (!/^#[0-9a-f]{6}$/.test(normalized)) return loadRecentColors()
  const next = [
    normalized,
    ...loadRecentColors().filter((c) => c.toLowerCase() !== normalized),
  ].slice(0, 10)
  safeSet(STORAGE_COLORS, JSON.stringify(next))
  return next
}

export interface AssetMemory {
  favs: string[]
  recent: string[]
}

export function assetMemoryKey(kind: string, packId: string, path: string): string {
  return `${kind}:${packId}/${path}`
}

export function loadAssetMemory(): AssetMemory {
  const raw = safeGet(STORAGE_ASSETS)
  if (!raw) return { favs: [], recent: [] }
  try {
    const parsed = JSON.parse(raw) as Partial<AssetMemory>
    const favs = Array.isArray(parsed.favs)
      ? parsed.favs.filter((s): s is string => typeof s === 'string')
      : []
    const recent = Array.isArray(parsed.recent)
      ? parsed.recent.filter((s): s is string => typeof s === 'string').slice(0, 24)
      : []
    return { favs, recent }
  } catch {
    return { favs: [], recent: [] }
  }
}

export function toggleFavoriteAssetPref(key: string): AssetMemory {
  const cur = loadAssetMemory()
  const has = cur.favs.includes(key)
  const next: AssetMemory = {
    favs: has ? cur.favs.filter((k) => k !== key) : [key, ...cur.favs],
    recent: cur.recent,
  }
  safeSet(STORAGE_ASSETS, JSON.stringify(next))
  return next
}

export function pushRecentAssetPref(key: string): AssetMemory {
  const cur = loadAssetMemory()
  const next: AssetMemory = {
    favs: cur.favs,
    recent: [key, ...cur.recent.filter((k) => k !== key)].slice(0, 24),
  }
  safeSet(STORAGE_ASSETS, JSON.stringify(next))
  return next
}
