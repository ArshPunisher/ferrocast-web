import type { ReelTextAnim } from '@ferrocast/api'

const TEXT_ANIMS: { value: ReelTextAnim; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'fade', label: 'Fade' },
  { value: 'pop', label: 'Pop' },
  { value: 'bounce', label: 'Bounce' },
  { value: 'zoom', label: 'Zoom' },
  { value: 'blur', label: 'Blur' },
  { value: 'rise', label: 'Rise' },
  { value: 'drop', label: 'Drop' },
  { value: 'slide_left', label: 'Slide L' },
  { value: 'slide_right', label: 'Slide R' },
  { value: 'typewriter', label: 'Type' },
  { value: 'wipe', label: 'Wipe' },
  { value: 'flip', label: 'Flip' },
  { value: 'spin', label: 'Spin' },
]

export function TextAnimPicker({
  label,
  value,
  onChange,
}: {
  label: string
  value: ReelTextAnim
  onChange: (next: ReelTextAnim) => void
}) {
  return (
    <div className="re-anim-previews" role="group" aria-label={label}>
      {TEXT_ANIMS.map((a) => (
        <button
          key={a.value}
          type="button"
          className="re-anim-tile"
          aria-pressed={value === a.value}
          onClick={() => onChange(a.value)}
        >
          <span className="re-anim-sample" data-anim={a.value} aria-hidden="true">
            Aa
          </span>
          <span>{a.label}</span>
        </button>
      ))}
    </div>
  )
}
