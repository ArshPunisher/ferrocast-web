// Every documentation page, in reading order. The docs start page lists and searches them.

import type { DocArea } from './types'
import { studio } from './studio'
import { goingLive } from './going-live'
import { clipsAndReels } from './clips-and-reels'
import { alertsAndOverlays } from './alerts-and-overlays'
import { chatAndBot } from './chat-and-bot'
import { tipsAndEarning } from './tips-and-earning'
import { guestsAndControl } from './guests-and-control'
import { proAndAccount } from './pro-and-account'
import { settingsAndHelp } from './settings-and-help'

export const DOCS: DocArea[] = [
  studio,
  goingLive,
  clipsAndReels,
  alertsAndOverlays,
  chatAndBot,
  tipsAndEarning,
  guestsAndControl,
  proAndAccount,
  settingsAndHelp,
]
