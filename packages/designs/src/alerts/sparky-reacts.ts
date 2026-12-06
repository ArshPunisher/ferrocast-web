// Sparky reacts: Sparky acts out each event: a wave for a follow, heart eyes for a sub, a coin for a tip.

import { characterDesign } from '../characters'

export default characterDesign(
  {
    slug: 'sparky-reacts',
    name: 'Sparky reacts',
    description:
      'Sparky acts out each event: a wave for a follow, heart eyes for a sub, a coin for a tip.',
    style: 'playful',
    motion: 'bouncy',
  },
  {
    graphic: 'sparky-reacts',
    media_size: 250,
    font_size: 56,
    text_delay_ms: 420,
    sound: 'marimba',
  },
)
