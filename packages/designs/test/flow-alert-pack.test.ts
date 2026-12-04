import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  MAX_FERRODESIGN_BYTES,
  MAX_FERRODESIGN_MEDIA_BYTES,
  designMediaIds,
  parseFerrodesignEntries,
  validateDesign,
  type AlertDesign,
  type Design,
  type Media,
} from '@ferrocast/api'
import { importEntries } from '@ferrocast/api/demo'
import { describe, expect, it } from 'vitest'
import { FLOW_ALERT_PACKS } from '../src/store-packs/flow'
import { STORE_MEDIA_DIR, buildStorePackExport } from '../src/store-packs/export'

/** What each mascot's follow alert must say, and its highlight colour and font. */
const BRIEF: Record<string, { title: string; highlight: string; font: string }> = {
  cinder: { title: '{name} just followed!', highlight: '#ffa424', font: 'Bricolage Grotesque' },
  zip: { title: '{name} zapped in!', highlight: '#ffb21f', font: 'Racing Sans One' },
  ferri: { title: '{name} fired up!', highlight: '#ffa43a', font: 'Chakra Petch' },
}

describe('Flow alert packs (mascots)', () => {
  it('has a brief for every pack, and no stray brief', () => {
    expect(FLOW_ALERT_PACKS.map((p) => p.id).sort()).toEqual(Object.keys(BRIEF).sort())
  })

  for (const pack of FLOW_ALERT_PACKS) {
    describe(pack.id, () => {
      const alert = pack.layouts.landscape as AlertDesign
      const followLook = () => alert.content.events.follow!.variations[0]!.look

      it('is one alert whose clip has a Mac copy, so it asks for 4.1', () => {
        expect(pack.designs).toHaveLength(1)
        expect(alert.kind).toBe('alert')
        expect(validateDesign(alert)).toBeNull()
        const media = followLook().media
        expect(media.kind).toBe('video')
        expect(media.alt_ref).toBeTruthy()
        expect(buildStorePackExport(pack).metadata.min_app_version).toBe('4.1.0')
      })

      it('says exactly what the brief says', () => {
        const look = followLook()
        const want = BRIEF[pack.id]!
        expect(look.title).toBe(want.title)
        expect(look.colors.highlight.toLowerCase()).toBe(want.highlight)
        expect(look.font.family).toBe(want.font)
      })

      it('bundles exactly the clips it uses, with matching digests and sizes', () => {
        const ids = new Set(pack.designs.flatMap((d) => designMediaIds(d)))
        expect(new Set(pack.media.map((m) => m.sha256))).toEqual(ids)
        for (const m of pack.media) {
          const bytes = readFileSync(join(STORE_MEDIA_DIR, m.file))
          expect(createHash('sha256').update(bytes).digest('hex')).toBe(m.sha256)
          expect(bytes.length).toBe(m.bytes)
          expect(bytes.length).toBeLessThanOrEqual(MAX_FERRODESIGN_MEDIA_BYTES)
        }
        expect(buildStorePackExport(pack).archiveBytes.length).toBeLessThanOrEqual(
          MAX_FERRODESIGN_BYTES,
        )
      })

      it('imports like a user would: the alert saves and the clips land in the library', async () => {
        const entries = parseFerrodesignEntries(buildStorePackExport(pack).archiveBytes)
        const saved: Design[] = []
        let added = 0
        let n = 0
        const report = await importEntries(entries, {
          newId: () => `imp-${++n}`,
          now: () => 1_700_000_000_000,
          addMedia: (name, blob, kind) => {
            added += 1
            return { id: `m-${added}`, name, kind, size: blob.size } as unknown as Media
          },
          save: (d) => {
            saved.push(d)
          },
        })
        expect(report.notes).toEqual([])
        expect(saved).toHaveLength(1)
        expect(added).toBe(pack.media.length)
        expect(
          saved.flatMap((d) => designMediaIds(d)).filter((id) => /^[0-9a-f]{64}$/.test(id)),
        ).toEqual([])
      })
    })
  }
})
