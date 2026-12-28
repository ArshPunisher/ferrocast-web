import { Dialog, Kbd } from '@ferrocast/ui'

const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ['Space'], label: 'Play or pause' },
  { keys: ['J', 'K', 'L'], label: 'Reverse, stop, fast forward' },
  { keys: ['Left', 'Right'], label: 'Step one frame' },
  { keys: ['Shift', 'Left / Right'], label: 'Jump one second' },
  { keys: ['Up', 'Down'], label: 'Jump between cuts' },
  { keys: ['S'], label: 'Split at playhead' },
  { keys: ['[', ']'], label: 'Trim start or end to playhead' },
  { keys: ['Delete'], label: 'Delete selected' },
  { keys: ['Ctrl / Cmd', 'Z'], label: 'Undo' },
  { keys: ['Ctrl / Cmd', 'Shift', 'Z'], label: 'Redo' },
  { keys: ['Ctrl / Cmd', 'D'], label: 'Duplicate selected' },
  { keys: ['Esc'], label: 'Close dialog or clear selection' },
  { keys: ['?'], label: 'Shortcuts' },
]

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Keyboard shortcuts" size="sm">
      <ul className="re-shortcuts-list">
        {SHORTCUTS.map((row) => (
          <li key={row.label} className="re-shortcut-row">
            <span className="re-shortcut-label">{row.label}</span>
            <span className="re-shortcut-keys">
              {row.keys.map((k) => (
                <Kbd key={k}>{k}</Kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}
