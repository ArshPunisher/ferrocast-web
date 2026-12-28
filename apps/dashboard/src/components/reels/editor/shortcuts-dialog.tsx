import { Dialog, Kbd } from '@ferrocast/ui'

interface ShortcutRow {
  keys: string[]
  label: string
}

interface ShortcutGroup {
  title: string
  rows: readonly ShortcutRow[]
}

const isMac =
  typeof navigator !== 'undefined' &&
  /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent)
const MOD = isMac ? 'Cmd' : 'Ctrl'
const ALT = isMac ? 'Option' : 'Alt'

const GROUPS: readonly ShortcutGroup[] = [
  {
    title: 'Playback & Navigation',
    rows: [
      { keys: ['Space'], label: 'Play or pause' },
      { keys: ['J', 'K', 'L'], label: 'Reverse, stop, fast forward' },
      { keys: ['Left', 'Right'], label: 'Step one frame' },
      { keys: ['Shift', 'Left / Right'], label: 'Jump one second' },
      { keys: ['Up', 'Down'], label: 'Previous or next cut' },
      { keys: ['Home', 'End'], label: 'Start or end of reel' },
    ],
  },
  {
    title: 'Tools & Linking',
    rows: [
      { keys: ['A'], label: 'Select tool' },
      { keys: ['B'], label: 'Blade tool' },
      { keys: ['T'], label: 'Trim tool (ripple, roll, slip)' },
      { keys: ['N'], label: 'Toggle snapping' },
      { keys: [MOD, 'Shift', 'L'], label: 'Toggle chain linked clips' },
      { keys: [MOD, ALT, 'L'], label: 'Link or unlink selected clips' },
    ],
  },
  {
    title: 'Editing',
    rows: [
      { keys: ['S'], label: 'Split at playhead' },
      { keys: [MOD, 'B'], label: 'Split at playhead' },
      { keys: ['Shift', '[ / ]'], label: 'Trim start or end to playhead' },
      { keys: [',', '.'], label: 'Nudge selected one frame' },
      { keys: ['Shift', ', / .'], label: 'Nudge selected ten frames' },
      { keys: [MOD, 'T'], label: 'Add transition at nearest cut' },
      { keys: ['Delete'], label: 'Delete selected' },
    ],
  },
  {
    title: 'Clipboard & History',
    rows: [
      { keys: [MOD, 'C / X / V'], label: 'Copy, cut or paste' },
      { keys: [MOD, 'D'], label: 'Duplicate selected' },
      { keys: [MOD, 'A'], label: 'Select all clips' },
      { keys: [MOD, 'Z'], label: 'Undo' },
      { keys: [MOD, 'Shift', 'Z'], label: 'Redo' },
      { keys: ['Esc'], label: 'Close popup or clear selection' },
    ],
  },
  {
    title: 'Markers & Zoom',
    rows: [
      { keys: ['M'], label: 'Add marker at playhead' },
      { keys: ['Shift', 'Up / Down'], label: 'Previous or next marker' },
      { keys: [MOD, '+ / -'], label: 'Zoom in or out' },
      { keys: ['Shift', 'Z'], label: 'Fit reel in view' },
      { keys: ['Shift', 'F10'], label: 'Open context menu' },
      { keys: ['?'], label: 'Shortcuts' },
    ],
  },
]

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Keyboard shortcuts" size="md">
      <div
        style={{
          display: 'grid',
          gap: 14,
          maxHeight: '68vh',
          overflowY: 'auto',
          scrollbarGutter: 'stable',
        }}
      >
        {GROUPS.map((group) => (
          <section key={group.title} aria-label={group.title} style={{ display: 'grid', gap: 6 }}>
            <h3
              style={{
                margin: 0,
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                color: 'var(--fc-text-3)',
              }}
            >
              {group.title}
            </h3>
            <ul className="re-shortcuts-list">
              {group.rows.map((row) => (
                <li
                  key={`${group.title}:${row.label}:${row.keys.join('+')}`}
                  className="re-shortcut-row"
                >
                  <span className="re-shortcut-label">{row.label}</span>
                  <span className="re-shortcut-keys">
                    {row.keys.map((k) => (
                      <Kbd key={k}>{k}</Kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Dialog>
  )
}
