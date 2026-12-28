// The one place the player comes from. The demo has no video files to play, so there the
// layout and the captions are drawn over a still picture instead.

import { useEffect, useState } from 'react'
import { layoutMain, type ReelDoc, type ReelsApi } from '@ferrocast/api'
import { ReelPlayer, type ReelClock, type ReelPlayerProps } from '../player'
import { useLive } from '../../../lib/store'

export { createClock, type ReelClock } from '../player'

export function Preview(props: ReelPlayerProps) {
  const demo = useLive((s) => s.conn?.mode === 'demo')
  return demo ? <Still {...props} /> : <ReelPlayer {...props} />
}

function Still({
  api,
  reelId,
  doc,
  clock,
  className,
}: {
  api: ReelsApi
  reelId: string
  doc: ReelDoc
  clock: ReelClock
  className?: string
  onProblem?: (message: string) => void
}) {
  const [picture, setPicture] = useState<string | null>(null)
  const [ms, setMs] = useState(0)
  useEffect(() => {
    let alive = true
    api
      .thumbnail(reelId)
      .then((t) => alive && setPicture(t.image))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [api, reelId])
  const length = layoutMain(doc.main).total
  useEffect(
    () =>
      clock.subscribe((t) => {
        setMs(Math.floor(t / 200) * 200)
        // Stops at the end, as the real player does.
        if (clock.playing && t >= length) clock.pause()
      }),
    [clock, length],
  )
  const { w, h } = doc.canvas
  const pct = (n: number, of: number) => `${(n / of) * 100}%`
  const caps = doc.captions?.on ? doc.captions : null
  const words = caps?.words ?? []
  const at = ms
  const next = words.findIndex((x) => at < x.end)
  const said = next < 0 ? words.length - 1 : next
  const from = caps ? Math.floor(said / caps.max_words) * caps.max_words : 0
  return (
    <div className={className} data-player="" data-layout={doc.main[0]?.layout.kind}>
      {doc.main[0]?.layout.panes.map((p, i) => (
        <span
          key={i}
          className="rv-pane"
          style={{
            left: pct(p.dst.x, w),
            top: pct(p.dst.y, h),
            width: pct(p.dst.w, w),
            height: pct(p.dst.h, h),
            borderRadius: `${(p.radius / w) * 100}cqw`,
          }}
        >
          {picture && <img src={picture} alt="" />}
        </span>
      ))}
      {caps && (
        <p
          className="rv-cap"
          data-mode={caps.mode}
          style={{
            top: pct(caps.y, h),
            color: caps.style.colour,
            fontFamily: caps.style.font.ref === 'Anton' ? 'RvAnton' : 'RvMukta',
            fontSize: `${(caps.style.size / w) * 70}cqw`,
            textTransform: caps.style.upper ? 'uppercase' : 'none',
          }}
        >
          {words.slice(from, from + caps.max_words).map((x, i) => (
            <span key={x.at} style={from + i === said ? { color: caps.active } : undefined}>
              {x.text}{' '}
            </span>
          ))}
        </p>
      )}
    </div>
  )
}
