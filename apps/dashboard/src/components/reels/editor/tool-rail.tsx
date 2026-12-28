import {
  ClosedCaptioning,
  FolderSimple,
  Hash,
  Layout,
  MusicNotes,
  Palette,
  Sparkle,
  Sticker,
  Swatches,
  TextT,
  type Icon,
} from '@phosphor-icons/react'

export type ToolId =
  | 'layout'
  | 'captions'
  | 'text'
  | 'stickers'
  | 'sounds'
  | 'effects'
  | 'looks'
  | 'yours'
  | 'styles'
  | 'titles'

export const TOOLS: { id: ToolId; label: string; icon: Icon }[] = [
  { id: 'layout', label: 'Layout', icon: Layout },
  { id: 'captions', label: 'Captions', icon: ClosedCaptioning },
  { id: 'text', label: 'Text', icon: TextT },
  { id: 'stickers', label: 'Stickers', icon: Sticker },
  { id: 'sounds', label: 'Sounds', icon: MusicNotes },
  { id: 'effects', label: 'Effects', icon: Sparkle },
  { id: 'looks', label: 'Looks', icon: Palette },
  { id: 'yours', label: 'Yours', icon: FolderSimple },
  { id: 'styles', label: 'Styles', icon: Swatches },
  { id: 'titles', label: 'Titles', icon: Hash },
]

export function ToolRail({
  active,
  leftOpen,
  sheetOpen,
  isPhone,
  onSelect,
}: {
  active: ToolId
  leftOpen: boolean
  sheetOpen: boolean
  isPhone: boolean
  onSelect: (id: ToolId) => void
}) {
  return (
    <nav className="re-rail" aria-label="Tools">
      {TOOLS.map((t) => {
        const IconComp = t.icon
        const pressed = isPhone ? sheetOpen && active === t.id : leftOpen && active === t.id
        return (
          <button
            key={t.id}
            type="button"
            className="re-tool"
            data-tool={t.id}
            aria-pressed={pressed}
            onClick={() => onSelect(t.id)}
          >
            <IconComp size={22} aria-hidden="true" />
            <span>{t.label}</span>
          </button>
        )
      })}
    </nav>
  )
}
