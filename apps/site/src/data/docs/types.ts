// One documentation page: an area of the app, with one section for each feature in it.

import type { PageKey } from '../pages'
import type { DocPage } from '../../lib/doc'

export interface DocArea {
  /** The last part of the address: /docs/<slug>/. */
  slug: string
  page: PageKey
  icon: string
  /** One line on the docs start page. */
  blurb: string
  doc: DocPage
}
