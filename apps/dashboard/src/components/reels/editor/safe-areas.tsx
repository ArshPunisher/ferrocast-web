export function SafeAreasOverlay({ w, h }: { w: number; h: number }) {
  // Standard TikTok / Reels / Shorts UI safe boundaries scaled to canvas proportions.
  const topY = Math.round(h * 0.12)
  const botY = Math.round(h * 0.76)
  const leftX = Math.round(w * 0.05)
  const rightX = Math.round(w * 0.84)
  const safeW = rightX - leftX
  const safeH = botY - topY

  return (
    <svg
      className="re-safe-areas"
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      aria-label="Safe areas overlay"
      role="img"
    >
      {/* Top bar / platform tabs */}
      <rect x={0} y={0} width={w} height={topY} fill="rgba(229, 72, 77, 0.18)" />
      {/* Bottom title / audio / caption bar */}
      <rect x={0} y={botY} width={w} height={h - botY} fill="rgba(229, 72, 77, 0.18)" />
      {/* Right action column (Like, Comment, Share) */}
      <rect
        x={rightX}
        y={Math.round(h * 0.42)}
        width={w - rightX}
        height={botY - Math.round(h * 0.42)}
        fill="rgba(229, 72, 77, 0.2)"
      />
      {/* Safe area border */}
      <rect
        x={leftX}
        y={topY}
        width={safeW}
        height={safeH}
        fill="none"
        stroke="rgba(255, 164, 36, 0.85)"
        strokeWidth={Math.max(2, Math.round(w * 0.003))}
        strokeDasharray={`${Math.round(w * 0.02)} ${Math.round(w * 0.014)}`}
      />
      {/* Right action icon placeholders */}
      {[0.49, 0.57, 0.65, 0.72].map((py, idx) => (
        <circle
          key={idx}
          cx={Math.round(w * 0.92)}
          cy={Math.round(h * py)}
          r={Math.round(w * 0.028)}
          fill="rgba(255, 255, 255, 0.22)"
          stroke="rgba(255, 255, 255, 0.45)"
          strokeWidth={Math.max(1, Math.round(w * 0.002))}
        />
      ))}
    </svg>
  )
}
