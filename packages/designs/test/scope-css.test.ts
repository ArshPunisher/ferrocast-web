// A look's CSS that fine-tunes one frame is tied to that frame, so on another frame the design
// shows its own clean look (it was drawing broken alerts before: Sakura petal on Pixel arcade).

import { describe, expect, it } from 'vitest'
import { scopeCss } from '../src/kit'

describe('scopeCss', () => {
  it('ties rules about the picture to the frame the CSS was drawn for', () => {
    const css = scopeCss('.fa-emblem{margin:-8px}', 'plate')
    expect(css).toContain(':where(.f-plate) .fa-emblem')
    expect(css).not.toMatch(/(^|[},])\.fa-emblem/)
  })

  it('leaves at-rules such as @keyframes as they are', () => {
    const css = scopeCss('@keyframes spin{from{opacity:0}to{opacity:1}}', 'plate')
    expect(css).toBe('@keyframes spin{from{opacity:0}to{opacity:1}}')
  })
})
