import { Trash } from '@phosphor-icons/react'
import type { AudioItem, ReelDoc } from '@ferrocast/api'
import { Button } from '@ferrocast/ui'
import {
  deleteAudio,
  getAudioSyncOffset,
  linkAudioToSegment,
  syncLinkedAudio,
  unlinkAudio,
} from '../../core/ops'
import { setAudioProps } from '../ops'
import {
  dbToPercent,
  findSourceSegment,
  formatDb,
  percentToDb,
  setAudioStartInFile,
} from '../panel-ops'
import { InspectorSection } from '../ui/InspectorSection'
import { NumericScrub } from '../ui/NumericScrub'
import { SwitchRow, formatMsShort, type ApplyFn } from './shared'

export function AudioInspector({
  doc,
  item,
  apply,
}: {
  doc: ReelDoc
  item: AudioItem
  apply: ApplyFn
}) {
  const isVoice = item.voice === true
  const speed = item.speed ?? 1
  const dbVal = item.volume <= 0 ? -60 : percentToDb(item.volume)
  const linkSeg = item.link ? doc.main.find((s) => s.id === item.link) : null
  const syncOffset = item.link ? getAudioSyncOffset(doc, item.id) : null
  const canLinkSeg = !item.link && isVoice ? findSourceSegment(doc, item) : null

  return (
    <div className="re-ins-stack">
      {isVoice && (
        <InspectorSection
          id="audio.link"
          title="Stream link"
          badge={item.link ? (syncOffset?.outOfSync ? 'Out of sync' : 'Linked') : 'Unlinked'}
        >
          {item.link ? (
            <>
              <div className="re-ins-row">
                <span className="re-scrub-label">Clip</span>
                <span className="re-status-val">
                  {linkSeg ? `Part ${doc.main.indexOf(linkSeg) + 1}` : 'None'}
                  {syncOffset?.outOfSync
                    ? ` · ${syncOffset.offsetMs > 0 ? '+' : ''}${formatMsShort(syncOffset.offsetMs)}`
                    : ' · In sync'}
                </span>
              </div>
              <div className="re-pair-grid">
                {syncOffset?.outOfSync && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => apply((d) => syncLinkedAudio(d, item.id))}
                  >
                    Put back in sync
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => apply((d) => unlinkAudio(d, item.id))}
                >
                  Unlink
                </Button>
              </div>
            </>
          ) : (
            <div className="re-pair-grid">
              <span className="re-scrub-label">Detached</span>
              {canLinkSeg && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => apply((d) => linkAudioToSegment(d, item.id, canLinkSeg.id))}
                >
                  Link to clip
                </Button>
              )}
            </div>
          )}
        </InspectorSection>
      )}

      <InspectorSection
        id="audio.level"
        title="Levels & fades"
        dirty={item.volume !== 100 || item.fade_in !== 0 || item.fade_out !== 0}
        onReset={() =>
          apply((d) => setAudioProps(d, item.id, { volume: 100, fade_in: 0, fade_out: 0 }))
        }
      >
        <SwitchRow
          label="Mute"
          ariaLabel="Mute sound"
          checked={item.volume <= 0}
          onChange={(muted) => apply((d) => setAudioProps(d, item.id, { volume: muted ? 0 : 100 }))}
        />
        <NumericScrub
          label="Volume"
          min={-60}
          max={6}
          step={0.5}
          bigStep={3}
          decimals={1}
          unit="dB"
          defaultValue={0}
          value={dbVal}
          displayOverride={formatDb(item.volume)}
          dragLabel="Sound volume"
          onChange={(db) => apply((d) => setAudioProps(d, item.id, { volume: dbToPercent(db) }))}
        />
        <NumericScrub
          label="Fade in"
          min={0}
          max={item.dur}
          step={50}
          bigStep={200}
          unit="ms"
          defaultValue={0}
          value={item.fade_in}
          dragLabel="Sound fade in"
          onChange={(fade_in) => apply((d) => setAudioProps(d, item.id, { fade_in }))}
        />
        <NumericScrub
          label="Fade out"
          min={0}
          max={item.dur}
          step={50}
          bigStep={200}
          unit="ms"
          defaultValue={0}
          value={item.fade_out}
          dragLabel="Sound fade out"
          onChange={(fade_out) => apply((d) => setAudioProps(d, item.id, { fade_out }))}
        />
      </InspectorSection>

      <InspectorSection
        id="audio.timing"
        title="Playback"
        dirty={item.in !== 0 || speed !== 1 || item.loop || item.duck}
        onReset={() =>
          apply((d) => {
            const base = setAudioStartInFile(d, item.id, 0)
            if (!base.ok) return base
            return setAudioProps(base.doc, item.id, { speed: 1, loop: false, duck: false })
          })
        }
      >
        <NumericScrub
          label="Start in file"
          min={0}
          max={Math.max(180_000, item.in + 60_000)}
          step={50}
          bigStep={500}
          unit="ms"
          defaultValue={0}
          value={item.in}
          dragLabel="Sound start offset"
          onChange={(inMs) => apply((d) => setAudioStartInFile(d, item.id, inMs))}
        />
        <NumericScrub
          label="Speed"
          min={0.25}
          max={4}
          step={0.05}
          bigStep={0.25}
          decimals={2}
          unit="x"
          defaultValue={1}
          disabled={item.loop}
          value={speed}
          dragLabel="Sound speed"
          onChange={(s) => apply((d) => setAudioProps(d, item.id, { speed: s }))}
        />
        <SwitchRow
          label="Loop"
          ariaLabel="Loop sound"
          checked={item.loop}
          onChange={(loop) =>
            apply((d) =>
              setAudioProps(d, item.id, loop ? { loop: true, speed: 1 } : { loop: false }),
            )
          }
        />
        {!isVoice && (
          <SwitchRow
            label="Duck under speech"
            ariaLabel="Duck under speech"
            checked={item.duck}
            onChange={(duck) => apply((d) => setAudioProps(d, item.id, { duck }))}
          />
        )}
      </InspectorSection>

      <div className="re-ins-footer">
        <Button
          variant="danger-ghost"
          size="sm"
          icon={<Trash size={14} />}
          onClick={() => apply((d) => deleteAudio(d, item.id))}
        >
          Delete sound
        </Button>
      </div>
    </div>
  )
}
