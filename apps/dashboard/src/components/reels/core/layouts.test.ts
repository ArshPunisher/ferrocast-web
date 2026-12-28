import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Crop, Layout } from '@ferrocast/api'
import { expect, it } from 'vitest'
import { buildLayoutForPreset, type LayoutPreset, type SourceSize } from './ops'

interface Case {
  preset: LayoutPreset
  src: SourceSize
  area: Crop | null
  layout: Layout
}

const file = resolve(
  __dirname,
  '../../../../../../../ferrocast/docs/plan/reels-fixtures/layouts.json',
)

const make = (c: Pick<Case, 'preset' | 'src' | 'area'>) =>
  buildLayoutForPreset(c.preset, { w: 1080, h: 1920 }, { main: c.src }, undefined, c.area)

// The file lives in the engine's repository, beside this one on a developer's computer.
it.skipIf(!existsSync(file) && !process.env.WRITE_REEL_LAYOUTS)(
  'gives the same layouts as the engine',
  () => {
    if (process.env.WRITE_REEL_LAYOUTS) {
      const srcs = [
        { w: 1920, h: 1080 },
        { w: 2560, h: 1080 },
        { w: 1080, h: 1920 },
        { w: 1440, h: 1440 },
      ]
      const areas = [null, { x: 0.75, y: 0.72, w: 0.25, h: 0.28 }, { x: 0, y: 0, w: 0.2, h: 0.6 }]
      const cases = (['split', 'face', 'pip', 'full'] as const).flatMap((preset) =>
        srcs.flatMap((src) =>
          areas.map((area) => ({ preset, src, area, layout: make({ preset, src, area }) })),
        ),
      )
      writeFileSync(file, JSON.stringify(cases, null, 1) + '\n')
    }
    const cases = JSON.parse(readFileSync(file, 'utf8')) as Case[]
    expect(cases).toHaveLength(48)
    for (const c of cases) expect(make(c)).toEqual(c.layout)
  },
)
