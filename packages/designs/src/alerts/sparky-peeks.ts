// Sparky peeks: Sparky peeks over the words, ducks to sneak a look, then pops up and cheers.

import { BRAND_MIX, characterDesign } from '../characters'

export default characterDesign(
  {
    slug: 'sparky-peeks',
    name: 'Sparky peeks',
    description: 'Sparky peeks over the words, ducks to sneak a look, then pops up and cheers.',
    style: 'playful',
    motion: 'bouncy',
  },
  {
    graphic: 'sparky-peeks',
    media_size: 158,
    font_size: 30,
    text_delay_ms: 760,
    sound: 'wink',
    palette: BRAND_MIX,
  },
)
