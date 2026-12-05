// Spark buddy: The Ferrocast mark comes alive: it hops, blinks and glances, with little sparkles.

import { characterDesign } from '../characters'

export default characterDesign(
  {
    slug: 'spark-buddy',
    name: 'Spark buddy',
    description:
      'The Ferrocast mark comes alive: it hops, blinks and glances, with little sparkles.',
    style: 'playful',
    motion: 'bouncy',
  },
  { graphic: 'spark-buddy', media_size: 175, font_size: 27, text_delay_ms: 420, sound: 'sparkle' },
)
