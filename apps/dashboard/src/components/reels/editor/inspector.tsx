import { ArrowsOutLineVertical, Rows, SlidersHorizontal, X } from '@phosphor-icons/react'
import type { ImportedMedia, PackView } from '@ferrocast/api'
import { useEditor } from './context'
import { AudioInspector } from './inspector/AudioInspector'
import { CaptionsInspector } from './inspector/CaptionsInspector'
import { MultiInspector } from './inspector/MultiInspector'
import { OverlayInspector } from './inspector/OverlayInspector'
import { ReelInspector } from './inspector/ReelInspector'
import { SegmentInspector } from './inspector/SegmentInspector'
import { TextInspector } from './inspector/TextInspector'
import { TransitionInspector } from './inspector/TransitionInspector'
import { ZoomInspector } from './inspector/ZoomInspector'
import type { StageFocus } from './stage-handles'
import { useApply, useDocSelector, useReelSelector } from './use-store'
import './inspector.css'

export interface InspectorProps {
  stageFocus: StageFocus
  onStageFocus: (focus: StageFocus) => void
  cropMode: boolean
  onToggleCropMode: (on: boolean) => void
  packs?: readonly PackView[] | undefined
  imported?: readonly ImportedMedia[] | undefined
  pickingZoom?: { segmentId: string; zoomIndex: number } | null | undefined
  onStartPickZoomCenter?: ((segmentId: string, zoomIndex: number) => void) | undefined
  onClose?: (() => void) | undefined
  fullHeight?: boolean | undefined
  onToggleFullHeight?: (() => void) | undefined
  onOpenCaptions?: (() => void) | undefined
  compact?: boolean | undefined
}

export function Inspector({
  stageFocus,
  onStageFocus,
  cropMode,
  onToggleCropMode,
  packs = [],
  imported = [],
  pickingZoom,
  onStartPickZoomCenter,
  onClose,
  fullHeight = false,
  onToggleFullHeight,
  onOpenCaptions,
  compact = false,
}: InspectorProps) {
  const { store, sizes } = useEditor()
  const doc = useDocSelector((d) => d)
  const selection = useReelSelector((s) => s.selection)
  const apply = useApply()

  const primary = selection[0] ?? null
  const activePaneIdx =
    stageFocus?.kind === 'pane' &&
    primary?.kind === 'segment' &&
    stageFocus.segmentId === primary.id
      ? stageFocus.paneIndex
      : 0

  const audioItem =
    primary?.kind === 'audio' ? doc.audio.find((a) => a.id === primary.id) : undefined

  const headerTitle = (() => {
    if (selection.length > 1) return `${selection.length} selected`
    if (primary?.kind === 'segment') return 'Clip'
    if (primary?.kind === 'overlay') return 'Overlay'
    if (audioItem) return audioItem.voice ? 'Stream sound' : 'Sound'
    if (primary?.kind === 'text') return 'Text'
    if (primary?.kind === 'transition') return 'Transition'
    if (primary?.kind === 'zoom') return 'Zoom'
    if (primary?.kind === 'word') return 'Word'
    if (stageFocus?.kind === 'captions') return 'Captions'
    return 'Reel'
  })()

  const kindKey =
    selection.length > 1
      ? 'multi'
      : primary
        ? `${primary.kind}:${'id' in primary ? primary.id : 'x'}`
        : (stageFocus?.kind ?? 'reel')

  return (
    <aside
      className={compact ? 're-inspector re-inspector-drawer' : 're-inspector'}
      aria-label="Inspector"
      data-inspector
    >
      <header className="re-ins-head">
        <span className="re-ins-title">
          <SlidersHorizontal size={15} aria-hidden="true" />
          <span>{headerTitle}</span>
        </span>
        <div className="re-head-actions">
          {!compact && onToggleFullHeight && (
            <button
              type="button"
              className="re-head-btn"
              aria-pressed={fullHeight}
              aria-label={fullHeight ? 'Normal height' : 'Full height'}
              data-tip={fullHeight ? 'Normal height' : 'Full height'}
              data-full-height-toggle="right"
              onClick={onToggleFullHeight}
            >
              {fullHeight ? (
                <Rows size={15} aria-hidden="true" />
              ) : (
                <ArrowsOutLineVertical size={15} aria-hidden="true" />
              )}
            </button>
          )}
          {onClose && (
            <button
              type="button"
              className="re-head-btn"
              aria-label="Close inspector"
              data-tip="Close inspector"
              onClick={onClose}
            >
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      <div className="re-ins-body">
        <div key={kindKey} className="re-ins-anim">
          {selection.length > 1 ? (
            <MultiInspector
              selection={selection}
              apply={apply}
              onClear={() => store.getState().select(null)}
            />
          ) : !primary && stageFocus?.kind !== 'captions' ? (
            <ReelInspector doc={doc} sizes={sizes} apply={apply} onOpenCaptions={onOpenCaptions} />
          ) : primary?.kind === 'segment' ? (
            (() => {
              const segment = doc.main.find((s) => s.id === primary.id)
              if (!segment)
                return (
                  <ReelInspector
                    doc={doc}
                    sizes={sizes}
                    apply={apply}
                    onOpenCaptions={onOpenCaptions}
                  />
                )
              return (
                <SegmentInspector
                  doc={doc}
                  segment={segment}
                  activePaneIdx={activePaneIdx}
                  packs={packs}
                  cropMode={cropMode}
                  onToggleCropMode={onToggleCropMode}
                  onSelectPicture={(idx) =>
                    onStageFocus({ kind: 'pane', segmentId: segment.id, paneIndex: idx })
                  }
                  pickingZoom={pickingZoom}
                  onStartPickZoomCenter={onStartPickZoomCenter}
                  apply={apply}
                />
              )
            })()
          ) : primary?.kind === 'overlay' ? (
            (() => {
              const overlay = doc.overlays.find((o) => o.id === primary.id)
              if (!overlay)
                return (
                  <ReelInspector
                    doc={doc}
                    sizes={sizes}
                    apply={apply}
                    onOpenCaptions={onOpenCaptions}
                  />
                )
              return <OverlayInspector doc={doc} item={overlay} apply={apply} />
            })()
          ) : primary?.kind === 'text' ? (
            (() => {
              const textItem = doc.texts.find((t) => t.id === primary.id)
              if (!textItem)
                return (
                  <ReelInspector
                    doc={doc}
                    sizes={sizes}
                    apply={apply}
                    onOpenCaptions={onOpenCaptions}
                  />
                )
              return (
                <TextInspector
                  doc={doc}
                  item={textItem}
                  packs={packs}
                  imported={imported}
                  apply={apply}
                />
              )
            })()
          ) : audioItem ? (
            <AudioInspector doc={doc} item={audioItem} apply={apply} />
          ) : primary?.kind === 'transition' ? (
            <TransitionInspector doc={doc} segmentId={primary.segmentId} apply={apply} />
          ) : primary?.kind === 'zoom' ? (
            <ZoomInspector
              doc={doc}
              segmentId={primary.segmentId}
              zoomIndex={primary.index}
              pickingZoom={pickingZoom}
              onStartPickZoomCenter={onStartPickZoomCenter}
              apply={apply}
            />
          ) : primary?.kind === 'word' || stageFocus?.kind === 'captions' ? (
            <CaptionsInspector
              doc={doc}
              wordIndex={primary?.kind === 'word' ? primary.index : null}
              packs={packs}
              imported={imported}
              apply={apply}
              onOpenCaptions={onOpenCaptions}
            />
          ) : (
            <ReelInspector doc={doc} sizes={sizes} apply={apply} onOpenCaptions={onOpenCaptions} />
          )}
        </div>
      </div>
    </aside>
  )
}
