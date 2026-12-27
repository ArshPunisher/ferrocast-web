// Pro tip page branding helpers. The interactive colour editor now lives in `LookDock.tsx`
// and the avatar/banner upload buttons live in `ImageEdit.tsx` on the live preview.

import type { TipBrand, TipColours } from '@ferrocast/api'

export const savedColours = (b: TipBrand | null): TipColours | null =>
  b?.accent && b.background && b.text
    ? { accent: b.accent, background: b.background, text: b.text }
    : null
