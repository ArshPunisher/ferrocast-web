import { afterEach, describe, expect, it, vi } from 'vitest'
import { strToU8 } from 'fflate'
import { baseLook, newAlertDesign } from '../src/design'
import {
  FERRODESIGN_FIXED_MTIME,
  FERRODESIGN_FORMAT,
  FERRODESIGN_VERSION,
  MAX_FERRODESIGN_DESIGNS,
  buildFerrodesignArchive,
  parseFerrodesignEntries,
} from '../src/designfile'
import type { Design } from '../src/types'

const RealDate = Date

function stubTimezoneOffset(offsetMinutes: number): void {
  class TzDate extends RealDate {
    constructor(
      yearOrValue?: number | string | Date,
      monthIndex?: number,
      date?: number,
      hours?: number,
      minutes?: number,
      seconds?: number,
      ms?: number,
    ) {
      if (arguments.length === 0) {
        super()
      } else if (arguments.length === 1) {
        super(
          yearOrValue instanceof RealDate
            ? yearOrValue.getTime()
            : (yearOrValue as string | number),
        )
      } else {
        super(
          RealDate.UTC(
            Number(yearOrValue),
            Number(monthIndex ?? 0),
            Number(date ?? 1),
            Number(hours ?? 0),
            Number(minutes ?? 0),
            Number(seconds ?? 0),
            Number(ms ?? 0),
          ) -
            offsetMinutes * 60_000,
        )
      }
    }

    private shiftedUtc(): Date {
      return new RealDate(this.getTime() + offsetMinutes * 60_000)
    }

    override getTimezoneOffset(): number {
      return -offsetMinutes
    }

    override getFullYear(): number {
      return this.shiftedUtc().getUTCFullYear()
    }

    override getMonth(): number {
      return this.shiftedUtc().getUTCMonth()
    }

    override getDate(): number {
      return this.shiftedUtc().getUTCDate()
    }

    override getDay(): number {
      return this.shiftedUtc().getUTCDay()
    }

    override getHours(): number {
      return this.shiftedUtc().getUTCHours()
    }

    override getMinutes(): number {
      return this.shiftedUtc().getUTCMinutes()
    }

    override getSeconds(): number {
      return this.shiftedUtc().getUTCSeconds()
    }
  }

  vi.stubGlobal('Date', TzDate)
}

function sampleAlert(id = 'pack-alert'): Design {
  const base = newAlertDesign('Pack Alert', baseLook())
  return { ...base, id }
}

function sampleTheme(id = 'pack-theme', alertDesign: string | null = 'pack-alert'): Design {
  return {
    schema: 1,
    id,
    name: 'Pack Theme',
    description: 'Sample theme for archive tests.',
    tags: { style: 'bold', motion: 'smooth' },
    pro: false,
    built_in: false,
    branded: false,
    origin: { type: 'import', from: 'store:test' },
    created_at: 0,
    updated_at: 0,
    kind: 'theme',
    content: {
      scenes: [
        {
          key: 'starting_soon',
          name: 'Starting soon',
          width: 1920,
          height: 1080,
          background: '#101216',
          layers: [],
        },
      ],
      alert_design: alertDesign,
    },
  }
}

describe('ferrodesign archive builder & reader', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('builds default-mtime archives in time zones west of UTC with DOS date 1980-01-01 00:00', async () => {
    // UTC-8 (America/Los_Angeles standard time): 1980-01-01T00:00:00Z is 1979-12-31 16:00 local.
    stubTimezoneOffset(-480)
    vi.resetModules()
    const westMod = await import('../src/designfile')

    expect(westMod.FERRODESIGN_FIXED_MTIME.getFullYear()).toBe(1980)
    expect(westMod.FERRODESIGN_FIXED_MTIME.getMonth()).toBe(0)
    expect(westMod.FERRODESIGN_FIXED_MTIME.getDate()).toBe(1)
    expect(westMod.FERRODESIGN_FIXED_MTIME.getHours()).toBe(0)
    expect(westMod.FERRODESIGN_FIXED_MTIME.getMinutes()).toBe(0)

    // Passing the old UTC midnight instant reproduces the pre-1980 DOS date failure west of UTC.
    expect(() =>
      westMod.buildFerrodesignArchive({
        name: 'West TZ Failure Check',
        kind: 'alert',
        designs: [sampleAlert()],
        mtime: new RealDate(RealDate.UTC(1980, 0, 1)),
      }),
    ).toThrow(/date not in range 1980-2099/)

    const westArchive = westMod.buildFerrodesignArchive({
      name: 'West TZ Default',
      kind: 'alert',
      designs: [sampleAlert()],
    })
    const header = new DataView(
      westArchive.bytes.buffer,
      westArchive.bytes.byteOffset,
      westArchive.bytes.byteLength,
    )
    expect(header.getUint32(0, true)).toBe(0x04034b50)
    expect(header.getUint16(10, true)).toBe(0x0000)
    expect(header.getUint16(12, true)).toBe(0x0021)
    expect(Object.keys(westMod.parseFerrodesignEntries(westArchive.bytes)).sort()).toEqual([
      'designs/1.json',
      'manifest.json',
    ])

    // Default buildFerrodesignArchive must also succeed when TZ changes at runtime without reloading.
    stubTimezoneOffset(-300) // UTC-5
    const nyArchive = westMod.buildFerrodesignArchive({
      name: 'West TZ Default',
      kind: 'alert',
      designs: [sampleAlert()],
    })
    expect(nyArchive.bytes).toEqual(westArchive.bytes)

    stubTimezoneOffset(330) // UTC+5:30
    const istArchive = westMod.buildFerrodesignArchive({
      name: 'West TZ Default',
      kind: 'alert',
      designs: [sampleAlert()],
    })
    expect(istArchive.bytes).toEqual(westArchive.bytes)
  })

  it('exports a built-in scene that carries the Ferrocast mark without its mark layer', () => {
    const scene: Design = {
      schema: 1,
      id: 'builtin.brb',
      name: 'BRB',
      description: 'A built-in screen with the mark.',
      tags: { style: 'bold', motion: 'smooth' },
      pro: false,
      built_in: true,
      branded: true,
      origin: { type: 'built_in', from: null },
      created_at: 0,
      updated_at: 0,
      kind: 'scene',
      content: {
        key: 'brb',
        name: 'Be right back',
        width: 1920,
        height: 1080,
        background: '#101216',
        layers: [
          {
            id: 'mark',
            kind: 'layer',
            x: 1700,
            y: 940,
            w: 160,
            h: 80,
            config: { type: 'brand', variant: 'mark' },
          },
        ],
      },
    }
    const archive = buildFerrodesignArchive({ name: 'Copy', kind: 'scene', designs: [scene] })
    const out = archive.designs[0]!
    expect(out.branded).toBe(false)
    expect(out.kind === 'scene' && out.content.layers).toEqual([])
  })

  it('recomputes schema from requiredDesignSchema after clearing built_in on export', () => {
    const decoder = new TextDecoder()

    const charAlert = sampleAlert('builtin.sparky-peeks')
    if (charAlert.kind !== 'alert') throw new Error('expected alert')
    charAlert.built_in = true
    charAlert.branded = true
    charAlert.schema = 1
    charAlert.content.events.follow!.variations[0]!.look.media = {
      kind: 'graphic',
      ref: null,
      graphic: 'sparky-peeks',
    }
    const charArchive = buildFerrodesignArchive({
      name: 'Sparky peeks',
      kind: 'alert',
      designs: [charAlert],
    })
    expect(charArchive.designs[0]?.built_in).toBe(false)
    expect(charArchive.designs[0]?.schema).toBe(4)
    const charJson = JSON.parse(
      decoder.decode(parseFerrodesignEntries(charArchive.bytes)['designs/1.json']!),
    ) as Design
    expect(charJson.schema).toBe(4)

    const v3Alert = sampleAlert('v3-alert')
    if (v3Alert.kind !== 'alert') throw new Error('expected alert')
    v3Alert.schema = 1
    v3Alert.content.events.follow!.variations[0]!.look.anim.text_loop = 'float'
    expect(
      buildFerrodesignArchive({ name: 'V3', kind: 'alert', designs: [v3Alert] }).designs[0]?.schema,
    ).toBe(3)

    const v2Alert = sampleAlert('v2-alert')
    if (v2Alert.kind !== 'alert') throw new Error('expected alert')
    v2Alert.schema = 1
    v2Alert.content.platform_events = {
      youtube: { member: structuredClone(v2Alert.content.events.sub!) },
    }
    expect(
      buildFerrodesignArchive({ name: 'V2', kind: 'alert', designs: [v2Alert] }).designs[0]?.schema,
    ).toBe(2)
  })

  it('keeps FERRODESIGN_FIXED_MTIME at local 1980-01-01 00:00:00 and normalizes archive fields', () => {
    expect(FERRODESIGN_FIXED_MTIME.getFullYear()).toBe(1980)
    expect(FERRODESIGN_FIXED_MTIME.getMonth()).toBe(0)
    expect(FERRODESIGN_FIXED_MTIME.getDate()).toBe(1)
    expect(FERRODESIGN_FIXED_MTIME.getHours()).toBe(0)
    expect(FERRODESIGN_FIXED_MTIME.getMinutes()).toBe(0)

    const builtInAlert: Design = {
      ...sampleAlert('builtin.pack-alert'),
      built_in: true,
      branded: true,
      pro: true,
    }
    const theme = sampleTheme('pack-theme', 'builtin.pack-alert')
    const archive = buildFerrodesignArchive({
      name: 'Bundle',
      kind: 'theme',
      designs: [theme, builtInAlert],
      preserveIds: false,
    })

    expect(archive.manifest).toEqual({
      format: FERRODESIGN_FORMAT,
      version: FERRODESIGN_VERSION,
      app_version: '4.0.0',
      created_at: 0,
      name: 'Bundle',
      kind: 'theme',
      designs: 2,
      files: {},
    })
    expect(archive.designs.map((d) => d.id)).toEqual(['d1', 'd2'])
    expect(archive.designs[0]?.kind === 'theme' && archive.designs[0].content.alert_design).toBe(
      'd2',
    )
    expect(archive.designs.every((d) => !d.built_in && !d.branded && !d.pro)).toBe(true)

    const withMeta = buildFerrodesignArchive({
      name: 'Meta',
      kind: 'alert',
      designs: [builtInAlert],
      schemaVersion: 4,
      abilities: ['design.v4', 'character.builtin.v1'],
    })
    expect(withMeta.manifest.schema_version).toBe(4)
    expect(withMeta.manifest.abilities).toEqual(['design.v4', 'character.builtin.v1'])

    const unzipped = parseFerrodesignEntries(archive.bytes)
    expect(Object.keys(unzipped).sort()).toEqual([
      'designs/1.json',
      'designs/2.json',
      'manifest.json',
    ])
  })

  it('rejects empty, oversized, duplicate, unbundled-media, and non-finite inputs', () => {
    expect(() => buildFerrodesignArchive({ name: 'Empty', kind: 'alert', designs: [] })).toThrow(
      /1 to 10 designs/,
    )

    const tooMany = Array.from({ length: MAX_FERRODESIGN_DESIGNS + 1 }, (_, i) =>
      sampleAlert(`d-${i}`),
    )
    expect(() =>
      buildFerrodesignArchive({ name: 'Too Many', kind: 'alert', designs: tooMany }),
    ).toThrow(/1 to 10 designs/)

    expect(() =>
      buildFerrodesignArchive({
        name: 'Dupes',
        kind: 'alert',
        designs: [sampleAlert('same'), sampleAlert('same')],
      }),
    ).toThrow(/duplicate design id/)

    const mediaAlert = sampleAlert('with-media')
    if (mediaAlert.kind !== 'alert') throw new Error('expected alert')
    mediaAlert.content.events.follow!.variations[0]!.look.media = {
      kind: 'image',
      ref: 'm123abc',
    }
    expect(() =>
      buildFerrodesignArchive({ name: 'Media', kind: 'alert', designs: [mediaAlert] }),
    ).toThrow(/unbundled media reference/)

    const badTheme = sampleTheme('bad-theme', null)
    if (badTheme.kind !== 'theme') throw new Error('expected theme')
    badTheme.content.scenes[0]!.width = Number.NaN
    expect(() =>
      buildFerrodesignArchive({ name: 'Bad', kind: 'theme', designs: [badTheme] }),
    ).toThrow()

    expect(() => parseFerrodesignEntries(new Uint8Array())).toThrow(/outside/)
    expect(() => parseFerrodesignEntries(strToU8('not-a-zip'))).toThrow()
  })

  it('bundles the media a design uses, by digest, and refuses what it cannot carry', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])
    const sha = 'ab'.repeat(32)
    const alert = sampleAlert('with-pic')
    if (alert.kind !== 'alert') throw new Error('expected alert')
    alert.content.events.follow!.variations[0]!.look.media = { kind: 'image', ref: sha }
    const built = buildFerrodesignArchive({
      name: 'Pic',
      kind: 'alert',
      designs: [alert],
      media: [{ sha256: sha, mime: 'image/png', bytes: png }],
    })
    const name = `media/${sha}.png`
    expect(built.manifest.files[name]).toEqual({
      sha256: sha,
      bytes: png.length,
      mime: 'image/png',
    })
    const entries = parseFerrodesignEntries(built.bytes)
    expect(Object.keys(entries).sort()).toEqual(['designs/1.json', 'manifest.json', name])
    expect([...entries[name]!]).toEqual([...png])

    const again = buildFerrodesignArchive({
      name: 'Pic',
      kind: 'alert',
      designs: [alert],
      media: [{ sha256: sha, mime: 'image/png', bytes: png }],
    })
    expect(again.bytes).toEqual(built.bytes)

    const bundle = (m: { sha256: string; mime: string; bytes: Uint8Array }[]) => () =>
      buildFerrodesignArchive({ name: 'Pic', kind: 'alert', designs: [alert], media: m })
    expect(bundle([])).toThrow(/unbundled media reference/)
    expect(bundle([{ sha256: 'ZZ', mime: 'image/png', bytes: png }])).toThrow(/SHA-256/)
    expect(bundle([{ sha256: sha, mime: 'image/svg+xml', bytes: png }])).toThrow(/isn't a type/)
    expect(bundle([{ sha256: sha, mime: 'image/png', bytes: new Uint8Array() }])).toThrow(/outside/)
    const other = 'cd'.repeat(32)
    expect(
      bundle([
        { sha256: sha, mime: 'image/png', bytes: png },
        { sha256: other, mime: 'image/png', bytes: png },
      ]),
    ).toThrow(/no design uses/)
  })
})
