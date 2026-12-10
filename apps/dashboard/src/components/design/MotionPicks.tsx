// The four motion pickers under the timeline (the classic editor's centre, owner mock-up
// 6 Dec): how the alert comes in, how its words arrive, what the letters do while it shows,
// and how it leaves. The Motion tab has the same choices with pictures; these are the quick way.

import {
  IN_INFO,
  MOTION_IN_PICK,
  MOTION_OUT,
  MOTION_TEXT_PICK,
  OUT_INFO,
  SIMPLE_IN,
  SIMPLE_OUT,
  SIMPLE_TEXT,
  TEXT_INFO,
  TEXT_LOOPS,
  TEXT_LOOP_INFO,
  isMotionIn,
  motionOf,
  withAnimChange,
  type AlertIn,
  type AlertLook,
  type AlertOut,
  type Motion,
  type TextAnim,
  type TextLoop,
} from '@ferrocast/api'
import { Select } from '@ferrocast/ui'
import type { SetLook } from './inspector'

/** The ids offered, with the one the look has now (an older id still shows as itself). */
function ids<T extends string>(lists: readonly (readonly T[])[], current: T): T[] {
  const all = [...new Set(lists.flat())]
  return all.includes(current) ? all : [current, ...all]
}

export function MotionPicks({ look, set }: { look: AlertLook; set: SetLook }) {
  const m = motionOf(look)
  const apply = (next: AlertLook) =>
    set({ anim: next.anim, motion: next.motion as Motion, duration_ms: next.duration_ms })
  const setAnim = (patch: Partial<AlertLook['anim']>) => {
    const anim = { ...look.anim, ...patch }
    // Moving from a 1.0 entrance to a newer one: the words come in with the hit.
    if (patch.in && isMotionIn(patch.in) && !isMotionIn(look.anim.in)) anim.text_delay_ms = 0
    apply(withAnimChange(look, { ...look, anim, motion: { ...m, recipe: null } }))
  }
  const setLoop = (v: TextLoop) => {
    const anim = { ...look.anim }
    if (v === 'none') delete anim.text_loop
    else anim.text_loop = v
    apply(withAnimChange(look, { ...look, anim, motion: { ...m, recipe: null } }))
  }
  const loop: TextLoop = look.anim.text_loop ?? 'none'
  return (
    // The column's width decides, not the window's: the same window gives this column 430px or 900.
    <div className="@container">
      <div data-testid="motion-picks" className="grid grid-cols-2 gap-2.5 @[520px]:grid-cols-4">
        <Select
          aria-label="Entrance"
          value={look.anim.in}
          onChange={(e) => setAnim({ in: e.target.value as AlertIn })}
        >
          {ids<AlertIn>([MOTION_IN_PICK, SIMPLE_IN], look.anim.in).map((id) => (
            <option key={id} value={id}>
              {IN_INFO[id]?.name ?? id}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Text effect"
          value={look.anim.text}
          onChange={(e) => setAnim({ text: e.target.value as TextAnim })}
        >
          {ids<TextAnim>([MOTION_TEXT_PICK, SIMPLE_TEXT], look.anim.text).map((id) => (
            <option key={id} value={id}>
              {TEXT_INFO[id]?.name ?? id}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Letter loop"
          value={loop}
          onChange={(e) => setLoop(e.target.value as TextLoop)}
        >
          {ids<TextLoop>([TEXT_LOOPS], loop).map((id) => (
            <option key={id} value={id}>
              {TEXT_LOOP_INFO[id]?.name ?? id}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Exit"
          value={look.anim.out}
          onChange={(e) => setAnim({ out: e.target.value as AlertOut })}
        >
          {ids<AlertOut>([MOTION_OUT, SIMPLE_OUT], look.anim.out).map((id) => (
            <option key={id} value={id}>
              {OUT_INFO[id]?.name ?? id}
            </option>
          ))}
        </Select>
      </div>
    </div>
  )
}
