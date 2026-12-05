// Sparky cheers: Sparky pops up above the words, hops twice with his arms up, then waves.

import { characterDesign } from '../characters'

export default characterDesign(
  {
    slug: 'sparky-cheers',
    name: 'Sparky cheers',
    description: 'Sparky pops up above the words, hops twice with his arms up, then waves.',
    style: 'playful',
    motion: 'bouncy',
  },
  {
    graphic: 'sparky-cheers',
    media_size: 146,
    font_size: 30,
    text_delay_ms: 420,
    sound: 'kalimba',
  },
)
