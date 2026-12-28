// Demo Creator Page (`crates/relay/src/tips/creator`): Pro-only extension to the tip page
// (`GET`/`PUT`/`DELETE /api/v1/tips/creator`), gated on Pro `creator_page` and an active tip page.

import {
  CREATOR_LINK_PLATFORMS,
  EMPTY_CREATOR_PAGE,
  creatorPageProblem,
  normaliseCreatorPage,
  type CreatorLinkPlatform,
  type CreatorPage,
} from '../../creator-page'
import type { ProView } from '../../pro'
import type { TipSettings } from '../../types'
import { HttpError } from '../http-error'
import { NOT_MINE, clone, requireObj, type DemoFeature, type Routed } from './host'

function parseCreatorPageBody(raw: unknown): CreatorPage {
  const o = requireObj(raw)
  const wrong = (field: string) =>
    new HttpError(400, 'invalid', `${field} is missing or has the wrong type.`)
  if (typeof o.live !== 'boolean') throw wrong('live')
  if (typeof o.next !== 'object' || o.next === null || Array.isArray(o.next)) throw wrong('next')
  const nx = o.next as Record<string, unknown>
  if (typeof nx.on !== 'boolean') throw wrong('next.on')
  if (nx.at !== null && typeof nx.at !== 'string') throw wrong('next.at')
  if (typeof nx.title !== 'string') throw wrong('next.title')

  if (typeof o.work !== 'object' || o.work === null || Array.isArray(o.work)) throw wrong('work')
  const wk = o.work as Record<string, unknown>
  if (typeof wk.on !== 'boolean') throw wrong('work.on')
  if (typeof wk.text !== 'string') throw wrong('work.text')
  if (wk.contact !== null && typeof wk.contact !== 'string') throw wrong('work.contact')

  if (typeof o.links !== 'object' || o.links === null || Array.isArray(o.links))
    throw wrong('links')
  const lk = o.links as Record<string, unknown>
  if (typeof lk.on !== 'boolean' || !Array.isArray(lk.items)) throw wrong('links')

  const items: CreatorPage['links']['items'] = []
  for (const item of lk.items) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) throw wrong('links.items')
    const entry = item as Record<string, unknown>
    if (
      typeof entry.platform !== 'string' ||
      !(CREATOR_LINK_PLATFORMS as readonly string[]).includes(entry.platform)
    ) {
      throw new HttpError(400, 'invalid', 'Pick a supported platform for every link.')
    }
    if (typeof entry.url !== 'string') throw wrong('links.url')
    items.push({ platform: entry.platform as CreatorLinkPlatform, url: entry.url })
  }

  const candidate: CreatorPage = {
    live: o.live,
    next: { on: nx.on, at: nx.at, title: nx.title },
    work: { on: wk.on, text: wk.text, contact: wk.contact },
    links: { on: lk.on, items },
  }
  const err = creatorPageProblem(candidate)
  if (err) throw new HttpError(400, 'invalid', err.message)
  return normaliseCreatorPage(candidate)
}

export class DemoCreatorPage implements DemoFeature {
  private page: CreatorPage = clone(EMPTY_CREATOR_PAGE)

  constructor(
    private readonly pro: () => ProView,
    private readonly tips: () => TipSettings,
  ) {}

  setState(next: CreatorPage): void {
    this.page = clone(normaliseCreatorPage(next))
  }

  private gate(): void {
    const p = this.pro()
    if (!p.active || !p.features.creator_page) {
      throw new HttpError(
        402,
        'pro_required',
        'Creator Page is part of Ferrocast Pro.',
        'See Settings › Pro. Your tip page stays working.',
      )
    }
  }

  route(method: string, seg: string[], body: unknown): Routed {
    if (!(seg.length === 2 && seg[0] === 'tips' && seg[1] === 'creator')) return NOT_MINE
    this.gate()
    if (method === 'GET') {
      return clone(this.page)
    }
    if (method === 'PUT') {
      if (!this.tips().page_url) {
        throw new HttpError(
          422,
          'no_tip_page',
          'Publish your tip page before turning on Creator Page parts.',
        )
      }
      this.page = parseCreatorPageBody(body)
      return clone(this.page)
    }
    if (method === 'DELETE') {
      this.page = clone(EMPTY_CREATOR_PAGE)
      return undefined
    }
    return NOT_MINE
  }
}
