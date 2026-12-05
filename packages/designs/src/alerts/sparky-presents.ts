// Sparky presents: Sparky runs in from the left and the words flow out of him, side by side.

import { characterDesign } from '../characters'

export default characterDesign(
  {
    slug: 'sparky-presents',
    name: 'Sparky presents',
    description: 'Sparky runs in from the left and the words flow out of him, side by side.',
    style: 'playful',
    motion: 'bouncy',
  },
  {
    graphic: 'sparky-presents',
    media_size: 125,
    font_size: 30,
    text_delay_ms: 520,
    sound: 'cascade',
    layout: 'left',
  },
)
