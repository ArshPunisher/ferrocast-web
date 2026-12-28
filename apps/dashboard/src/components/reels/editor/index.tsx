import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, UploadSimple } from '@phosphor-icons/react'
import { Button, Skeleton, cx } from '@ferrocast/ui'
import type { PackAsset } from '@ferrocast/api'
import { useMediaQuery } from '../../../lib/hooks'
import { useWidePage, useFlushPage } from '../../../lib/wide'
import { LoadError } from '../../Panel'
import { layoutMain } from '@ferrocast/api'
import { EditorProvider } from './context'
import { ExportDialog } from './export-dialog'
import { Inspector } from './inspector'
import {
  DEFAULT_LEFT_WIDTH,
  DEFAULT_RIGHT_WIDTH,
  MAX_LEFT_WIDTH,
  MAX_RIGHT_WIDTH,
  MIN_LEFT_WIDTH,
  MIN_RIGHT_WIDTH,
  clampSideWidths,
  loadWorkspacePrefs,
  saveWorkspacePrefs,
  type WorkspaceLayoutPrefs,
} from './layout-prefs'
import { addAudioAt, addOverlayAt } from './ops'
import { CaptionsPanel } from './panels/captions-panel'
import { EffectsPanel } from './panels/effects-panel'
import { LayoutPanel } from './panels/layout-panel'
import { LooksPanel } from './panels/looks-panel'
import { SoundsPanel } from './panels/sounds-panel'
import { StickersPanel } from './panels/stickers-panel'
import { StylesPanel } from './panels/styles-panel'
import { TextPanel } from './panels/text-panel'
import { TitlesPanel } from './panels/titles-panel'
import { YoursPanel } from './panels/yours-panel'
import { ShortcutsDialog } from './shortcuts-dialog'
import { Stage } from './stage'
import type { StageFocus } from './stage-handles'
import { Timeline } from './timeline'
import { readSavedTimelineHeight } from './timeline/prefs'
import { TOOLS, ToolRail, type ToolId } from './tool-rail'
import { ToolSheet } from './tool-sheet'
import { TopBar } from './top-bar'
import { SplitHandle } from './ui/SplitHandle'
import { useReelEditor } from './use-reel-editor'
import './editor.css'
import './chrome.css'
import './panels.css'
import './stage.css'

export const ASSET_DRAG_MIME = 'application/x-ferrocast-reel-asset'

export function Editor({ id }: { id: string }) {
  useWidePage()
  useFlushPage()

  const isPhone = useMediaQuery('(max-width: 699px)')
  const compactInspector = useMediaQuery('(max-width: 1120px)')
  const ed = useReelEditor(id)

  const [activeTool, setActiveTool] = useState<ToolId>('layout')
  const [sheetOpen, setSheetOpen] = useState(false)
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const [layoutPrefs, setLayoutPrefs] = useState<WorkspaceLayoutPrefs>(() => loadWorkspacePrefs())
  const [stageFocus, setStageFocus] = useState<StageFocus>(null)
  const [cropMode, setCropMode] = useState(false)
  const [canvasMenuOpen, setCanvasMenuOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [camAreaOpen, setCamAreaOpen] = useState(false)
  const [pickingZoom, setPickingZoom] = useState<{ segmentId: string; zoomIndex: number } | null>(
    null,
  )
  const [fileDropActive, setFileDropActive] = useState(false)
  const dragDepthRef = useRef(0)

  const patchLayoutPrefs = useCallback(
    (
      patch: Partial<WorkspaceLayoutPrefs> | ((cur: WorkspaceLayoutPrefs) => WorkspaceLayoutPrefs),
    ) => {
      setLayoutPrefs((cur) => {
        const next = typeof patch === 'function' ? patch(cur) : { ...cur, ...patch }
        saveWorkspacePrefs(next)
        return next
      })
    },
    [],
  )

  // Reset UI overlay state when navigating between reels
  useEffect(() => {
    setStageFocus(null)
    setCropMode(false)
    setPickingZoom(null)
    setCanvasMenuOpen(false)
    setExportOpen(false)
    setShortcutsOpen(false)
    setCamAreaOpen(false)
    setSheetOpen(false)
    setInspectorOpen(false)
  }, [id])

  const openTool = useCallback(
    (tool: ToolId) => {
      setCanvasMenuOpen(false)
      if (isPhone) {
        if (sheetOpen && activeTool === tool) {
          setSheetOpen(false)
          return
        }
        setActiveTool(tool)
        setInspectorOpen(false)
        setSheetOpen(true)
      } else {
        if (layoutPrefs.leftOpen && activeTool === tool) {
          patchLayoutPrefs({ leftOpen: false })
          return
        }
        setActiveTool(tool)
        if (!layoutPrefs.leftOpen) patchLayoutPrefs({ leftOpen: true })
      }
    },
    [isPhone, sheetOpen, activeTool, layoutPrefs.leftOpen, patchLayoutPrefs],
  )

  const openExport = useCallback(() => {
    setCanvasMenuOpen(false)
    setShortcutsOpen(false)
    setCamAreaOpen(false)
    if (isPhone) setSheetOpen(false)
    if (compactInspector) setInspectorOpen(false)
    setExportOpen(true)
  }, [isPhone, compactInspector])

  const openShortcuts = useCallback(() => {
    setCanvasMenuOpen(false)
    setExportOpen(false)
    setCamAreaOpen(false)
    if (isPhone) setSheetOpen(false)
    if (compactInspector) setInspectorOpen(false)
    setShortcutsOpen(true)
  }, [isPhone, compactInspector])

  const toggleInspector = useCallback(() => {
    setCanvasMenuOpen(false)
    if (compactInspector) {
      setInspectorOpen((prev) => {
        const next = !prev
        if (next && isPhone) setSheetOpen(false)
        return next
      })
    } else {
      patchLayoutPrefs((cur) => ({ ...cur, rightOpen: !cur.rightOpen }))
    }
  }, [compactInspector, isPhone, patchLayoutPrefs])

  // Keyboard shortcuts for "?" and layered Esc dismissal (capture so closed menus stay intact)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as Element | null
      const inTyping =
        target instanceof Element &&
        Boolean(target.closest('input, textarea, select, [contenteditable]'))

      if (e.key === '?' && !inTyping && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        if (shortcutsOpen) setShortcutsOpen(false)
        else openShortcuts()
        return
      }

      if (e.key !== 'Escape') return
      if (shortcutsOpen) {
        e.preventDefault()
        e.stopPropagation()
        setShortcutsOpen(false)
        return
      }
      if (exportOpen) {
        e.preventDefault()
        e.stopPropagation()
        setExportOpen(false)
        return
      }
      if (camAreaOpen) {
        e.preventDefault()
        e.stopPropagation()
        setCamAreaOpen(false)
        return
      }
      if (canvasMenuOpen) {
        e.preventDefault()
        e.stopPropagation()
        setCanvasMenuOpen(false)
        return
      }
      if (compactInspector && inspectorOpen) {
        e.preventDefault()
        e.stopPropagation()
        setInspectorOpen(false)
        return
      }
      if (isPhone && sheetOpen) {
        e.preventDefault()
        e.stopPropagation()
        setSheetOpen(false)
        return
      }
      if (cropMode) {
        e.preventDefault()
        e.stopPropagation()
        setCropMode(false)
        return
      }
      if (stageFocus) {
        setStageFocus(null)
      }
    }

    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [
    shortcutsOpen,
    exportOpen,
    camAreaOpen,
    canvasMenuOpen,
    compactInspector,
    inspectorOpen,
    isPhone,
    sheetOpen,
    cropMode,
    stageFocus,
    openShortcuts,
  ])

  const hasExternalFiles = (e: React.DragEvent) =>
    Array.from(e.dataTransfer?.types ?? []).includes('Files')

  const onDragEnter = (e: React.DragEvent) => {
    if (!hasExternalFiles(e)) return
    e.preventDefault()
    dragDepthRef.current++
    setFileDropActive(true)
  }

  const onDragOver = (e: React.DragEvent) => {
    if (!hasExternalFiles(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }

  const onDragLeave = (e: React.DragEvent) => {
    if (!hasExternalFiles(e)) return
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) setFileDropActive(false)
  }

  const onDrop = (e: React.DragEvent) => {
    if (!hasExternalFiles(e)) return
    e.preventDefault()
    dragDepthRef.current = 0
    setFileDropActive(false)
    if (e.dataTransfer.files.length > 0) {
      setActiveTool('yours')
      if (isPhone) {
        setInspectorOpen(false)
        setSheetOpen(true)
      } else {
        patchLayoutPrefs({ leftOpen: true })
      }
      void ed.uploadFiles(e.dataTransfer.files)
    }
  }

  if (ed.loading && !ed.ctx) {
    return (
      <div className="re-shell re-loading-shell" data-editor-loading>
        <div className="re-top">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-8 w-40" />
        </div>
        <div className="re-loading-body">
          <Skeleton className="h-full w-full" />
        </div>
        <div className="re-loading-bottom">
          <Skeleton className="h-full w-full" />
        </div>
      </div>
    )
  }

  if (ed.loadError || !ed.ctx || !ed.store) {
    return (
      <div className="re-shell re-error-shell" data-editor-error>
        <div className="re-top">
          <Button
            variant="ghost"
            size="sm"
            icon={<ArrowLeft size={16} />}
            onClick={() => {
              void ed.leave()
            }}
          >
            Reels
          </Button>
        </div>
        <div className="re-error-center">
          <LoadError
            error={ed.loadError ?? new Error('Unable to open this reel.')}
            onRetry={ed.retryOpen}
          />
        </div>
      </div>
    )
  }

  const toolMeta = TOOLS.find((t) => t.id === activeTool) ?? TOOLS[0]!

  return (
    <EditorProvider value={ed.ctx}>
      <div
        className={cx(
          're-shell',
          isPhone && sheetOpen && 'is-sheet-open',
          compactInspector && inspectorOpen && 'is-inspector-open',
        )}
        data-editor-shell
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <TopBar
          onLeave={() => {
            void ed.leave()
          }}
          onOpenExport={openExport}
          onOpenShortcuts={openShortcuts}
          resolvingConflict={ed.resolvingConflict}
          onReloadConflict={() => {
            void ed.reloadFromServer()
          }}
          onKeepMineConflict={() => {
            void ed.keepMine()
          }}
        />

        <EditorWorkspace
          ed={ed}
          isPhone={isPhone}
          compactInspector={compactInspector}
          activeTool={activeTool}
          toolTitle={toolMeta.label}
          sheetOpen={sheetOpen}
          layoutPrefs={layoutPrefs}
          onPatchLayoutPrefs={patchLayoutPrefs}
          onSelectTool={openTool}
          onCloseSheet={() => setSheetOpen(false)}
          inspectorOpen={inspectorOpen}
          onToggleInspector={toggleInspector}
          onCloseInspector={() => {
            if (compactInspector) setInspectorOpen(false)
            else patchLayoutPrefs({ rightOpen: false })
          }}
          stageFocus={stageFocus}
          onStageFocus={setStageFocus}
          cropMode={cropMode}
          onToggleCropMode={setCropMode}
          pickingZoom={pickingZoom}
          onStartPickZoomCenter={(segmentId, zoomIndex) =>
            setPickingZoom((cur) =>
              cur?.segmentId === segmentId && cur.zoomIndex === zoomIndex
                ? null
                : { segmentId, zoomIndex },
            )
          }
          onDonePickZoomCenter={() => setPickingZoom(null)}
          canvasMenuOpen={canvasMenuOpen}
          onCanvasMenuChange={setCanvasMenuOpen}
          camAreaOpen={camAreaOpen}
          onOpenCamArea={() => {
            setCanvasMenuOpen(false)
            setCamAreaOpen(true)
          }}
          onCloseCamArea={() => setCamAreaOpen(false)}
          onOpenToolPanel={(t) => {
            if (compactInspector) setInspectorOpen(false)
            setActiveTool(t)
            if (isPhone) setSheetOpen(true)
            else if (!layoutPrefs.leftOpen) patchLayoutPrefs({ leftOpen: true })
          }}
        />

        {fileDropActive && (
          <div className="re-drop-overlay" role="status">
            <div className="re-drop-card">
              <UploadSimple size={28} aria-hidden="true" />
              <span>Drop video, picture, sound or font</span>
            </div>
          </div>
        )}

        <ExportDialog
          open={exportOpen}
          onClose={() => setExportOpen(false)}
          clipsApi={ed.clips}
          jobs={ed.jobs}
        />

        <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      </div>
    </EditorProvider>
  )
}

function EditorWorkspace({
  ed,
  isPhone,
  compactInspector,
  activeTool,
  toolTitle,
  sheetOpen,
  layoutPrefs,
  onPatchLayoutPrefs,
  onSelectTool,
  onCloseSheet,
  inspectorOpen,
  onToggleInspector,
  onCloseInspector,
  stageFocus,
  onStageFocus,
  cropMode,
  onToggleCropMode,
  pickingZoom,
  onStartPickZoomCenter,
  onDonePickZoomCenter,
  canvasMenuOpen,
  onCanvasMenuChange,
  camAreaOpen,
  onOpenCamArea,
  onCloseCamArea,
  onOpenToolPanel,
}: {
  ed: ReturnType<typeof useReelEditor>
  isPhone: boolean
  compactInspector: boolean
  activeTool: ToolId
  toolTitle: string
  sheetOpen: boolean
  layoutPrefs: WorkspaceLayoutPrefs
  onPatchLayoutPrefs: (
    patch: Partial<WorkspaceLayoutPrefs> | ((cur: WorkspaceLayoutPrefs) => WorkspaceLayoutPrefs),
  ) => void
  onSelectTool: (tool: ToolId) => void
  onCloseSheet: () => void
  inspectorOpen: boolean
  onToggleInspector: () => void
  onCloseInspector: () => void
  stageFocus: StageFocus
  onStageFocus: (focus: StageFocus) => void
  cropMode: boolean
  onToggleCropMode: (on: boolean) => void
  pickingZoom: { segmentId: string; zoomIndex: number } | null
  onStartPickZoomCenter: (segmentId: string, zoomIndex: number) => void
  onDonePickZoomCenter: () => void
  canvasMenuOpen: boolean
  onCanvasMenuChange: (open: boolean) => void
  camAreaOpen: boolean
  onOpenCamArea: () => void
  onCloseCamArea: () => void
  onOpenToolPanel: (tool: ToolId) => void
}) {
  const [tlHeight, setTlHeight] = useState<number | null>(() => readSavedTimelineHeight())
  const wsRef = useRef<HTMLDivElement>(null)
  const timeAtRef = useRef<((clientX: number) => number) | null>(null)
  const [wsWidth, setWsWidth] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1280,
  )
  const [tlDropOver, setTlDropOver] = useState(false)

  useEffect(() => {
    const el = wsRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width
      if (w && w > 0) setWsWidth(Math.round(w))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const leftDockedOpen = !isPhone && layoutPrefs.leftOpen
  const rightDockedOpen = !isPhone && !compactInspector && layoutPrefs.rightOpen
  const clamped = clampSideWidths({
    shellWidth: wsWidth,
    leftOpen: leftDockedOpen,
    rightDockedOpen,
    wantLeftWidth: layoutPrefs.leftWidth,
    wantRightWidth: layoutPrefs.rightWidth,
  })

  const leftFull = leftDockedOpen && layoutPrefs.leftFull
  const rightFull = rightDockedOpen && layoutPrefs.rightFull

  const wsStyle: CSSProperties | undefined = isPhone
    ? undefined
    : ({
        '--re-left-w': leftDockedOpen ? `${clamped.leftWidth}px` : '0px',
        '--re-left-split': leftDockedOpen ? '6px' : '0px',
        '--re-right-split': rightDockedOpen ? '6px' : '0px',
        '--re-right-w': rightDockedOpen ? `${clamped.rightWidth}px` : '0px',
        '--re-left-row-end': leftFull ? '3' : '2',
        '--re-right-row-end': rightFull ? '3' : '2',
        '--re-tl-start': leftFull ? '4' : '1',
        '--re-tl-end': rightFull ? '5' : '7',
        ...(tlHeight !== null ? { '--re-tl-h': `${tlHeight}px` } : {}),
      } as CSSProperties)

  const handleTimelineDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!Array.from(e.dataTransfer?.types ?? []).includes(ASSET_DRAG_MIME)) return
    e.preventDefault()
    setTlDropOver(false)
    try {
      const raw = e.dataTransfer.getData(ASSET_DRAG_MIME)
      if (!raw || !ed.store) return
      const payload = JSON.parse(raw) as {
        packId: string
        asset: PackAsset
      }
      const doc = ed.store.getState().doc
      const total = Math.max(100, layoutMain(doc.main).total)
      const at = timeAtRef.current?.(e.clientX) ?? ed.store.getPlayhead()
      const atMs = Math.round(Math.min(total, Math.max(0, at)))
      const { asset, packId } = payload
      const ref = `${packId}/${asset.path}`
      if (asset.kind === 'sticker' || asset.kind === 'overlay') {
        let addedId: string | null = null
        const res = ed.store.getState().apply(
          (cur) => {
            const r = addOverlayAt(cur, { kind: 'pack', ref }, atMs, {
              w: asset.w ?? 260,
              h: asset.h ?? 260,
              hint: asset.path.replace(/\W+/g, ''),
              ...(asset.sprite ? { sprite: asset.sprite } : {}),
            })
            addedId = r.addedId
            return r.res
          },
          { group: `Add ${asset.title}` },
        )
        if (res.ok && addedId) ed.store.getState().select({ kind: 'overlay', id: addedId })
        else if (!res.ok) ed.say(res.reason)
      } else if (asset.kind === 'sound') {
        let addedId: string | null = null
        const res = ed.store.getState().apply(
          (cur) => {
            const r = addAudioAt(cur, { kind: 'pack', ref }, atMs, {
              dur: asset.dur ?? 1500,
              hint: asset.path.replace(/\W+/g, ''),
            })
            addedId = r.addedId
            return r.res
          },
          { group: `Add ${asset.title}` },
        )
        if (res.ok && addedId) ed.store.getState().select({ kind: 'audio', id: addedId })
        else if (!res.ok) ed.say(res.reason)
      }
    } catch {
      ed.say('Could not drop that item onto the timeline.')
    }
  }

  return (
    <div
      ref={wsRef}
      className={cx(
        're-workspace',
        rightDockedOpen && 're-with-inspector',
        leftFull && 're-left-full',
        rightFull && 're-right-full',
      )}
      style={wsStyle}
    >
      <ToolRail
        active={activeTool}
        leftOpen={layoutPrefs.leftOpen}
        sheetOpen={sheetOpen}
        isPhone={isPhone}
        onSelect={onSelectTool}
      />

      <ToolSheet
        isPhone={isPhone}
        open={sheetOpen}
        desktopOpen={layoutPrefs.leftOpen}
        fullHeight={layoutPrefs.leftFull}
        onToggleFullHeight={() =>
          onPatchLayoutPrefs((cur) => ({ ...cur, leftFull: !cur.leftFull }))
        }
        toolKey={activeTool}
        title={toolTitle}
        onClose={() => {
          if (isPhone) onCloseSheet()
          else onPatchLayoutPrefs({ leftOpen: false })
        }}
      >
        {activeTool === 'layout' && (
          <LayoutPanel
            cropMode={cropMode}
            onToggleCropMode={onToggleCropMode}
            onOpenCamAreaDialog={onOpenCamArea}
            camAreaDialogOpen={camAreaOpen}
            onCloseCamAreaDialog={onCloseCamArea}
          />
        )}
        {activeTool === 'captions' && (
          <CaptionsPanel
            packs={ed.packs}
            imported={ed.imported}
            wordsJob={ed.wordsJob}
            wordsError={ed.wordsError}
            onMakeWords={ed.startWordsJob}
            onCancelWords={ed.cancelWordsJob}
          />
        )}
        {activeTool === 'text' && <TextPanel packs={ed.packs} imported={ed.imported} />}
        {activeTool === 'stickers' && <StickersPanel packs={ed.packs} />}
        {activeTool === 'sounds' && <SoundsPanel packs={ed.packs} onUploadSound={ed.uploadFiles} />}
        {activeTool === 'effects' && <EffectsPanel packs={ed.packs} />}
        {activeTool === 'looks' && <LooksPanel packs={ed.packs} thumbUrl={ed.thumbUrl} />}
        {activeTool === 'yours' && (
          <YoursPanel
            imported={ed.imported}
            uploading={ed.uploading}
            mediaError={ed.mediaError}
            onUpload={ed.uploadFiles}
            onDismissError={ed.clearMediaError}
          />
        )}
        {activeTool === 'styles' && <StylesPanel />}
        {activeTool === 'titles' && <TitlesPanel />}
      </ToolSheet>

      <SplitHandle
        side="left"
        label="Resize tools drawer"
        value={clamped.leftWidth}
        min={MIN_LEFT_WIDTH}
        max={Math.max(MIN_LEFT_WIDTH, clamped.maxLeftWidth)}
        hidden={!leftDockedOpen}
        onChange={(next) =>
          onPatchLayoutPrefs({
            leftWidth: Math.min(MAX_LEFT_WIDTH, Math.max(MIN_LEFT_WIDTH, next)),
          })
        }
        onReset={() => onPatchLayoutPrefs({ leftWidth: DEFAULT_LEFT_WIDTH })}
      />

      <Stage
        stageFocus={stageFocus}
        onStageFocus={onStageFocus}
        cropMode={cropMode}
        onToggleCropMode={onToggleCropMode}
        proxyState={ed.proxyState}
        proxyJob={ed.proxyJob}
        proxyError={ed.proxyMetaError}
        firstProxyReady={ed.firstProxyReady}
        playerEpoch={ed.playerEpoch}
        thumbUrl={ed.thumbUrl}
        onRetryProxy={ed.retryProxy}
        inspectorOpen={compactInspector ? inspectorOpen : layoutPrefs.rightOpen}
        onToggleInspector={onToggleInspector}
        canvasMenuOpen={canvasMenuOpen}
        onCanvasMenuChange={onCanvasMenuChange}
        pickingZoom={pickingZoom}
        onDonePickZoomCenter={onDonePickZoomCenter}
      />

      <SplitHandle
        side="right"
        label="Resize inspector drawer"
        value={clamped.rightWidth}
        min={MIN_RIGHT_WIDTH}
        max={Math.max(MIN_RIGHT_WIDTH, clamped.maxRightWidth)}
        hidden={!rightDockedOpen}
        onChange={(next) =>
          onPatchLayoutPrefs({
            rightWidth: Math.min(MAX_RIGHT_WIDTH, Math.max(MIN_RIGHT_WIDTH, next)),
          })
        }
        onReset={() => onPatchLayoutPrefs({ rightWidth: DEFAULT_RIGHT_WIDTH })}
      />

      {!compactInspector && layoutPrefs.rightOpen && (
        <Inspector
          stageFocus={stageFocus}
          onStageFocus={onStageFocus}
          cropMode={cropMode}
          onToggleCropMode={onToggleCropMode}
          packs={ed.packs.packs}
          imported={ed.imported}
          pickingZoom={pickingZoom}
          onStartPickZoomCenter={onStartPickZoomCenter}
          fullHeight={layoutPrefs.rightFull}
          onToggleFullHeight={() =>
            onPatchLayoutPrefs((cur) => ({ ...cur, rightFull: !cur.rightFull }))
          }
          onClose={() => onPatchLayoutPrefs({ rightOpen: false })}
          onOpenCaptions={() => onOpenToolPanel('captions')}
        />
      )}

      {compactInspector && inspectorOpen && (
        <>
          <div className="re-drawer-scrim" aria-hidden="true" onClick={onCloseInspector} />
          <Inspector
            compact
            stageFocus={stageFocus}
            onStageFocus={onStageFocus}
            cropMode={cropMode}
            onToggleCropMode={onToggleCropMode}
            packs={ed.packs.packs}
            imported={ed.imported}
            pickingZoom={pickingZoom}
            onStartPickZoomCenter={onStartPickZoomCenter}
            onClose={onCloseInspector}
            onOpenCaptions={() => {
              onCloseInspector()
              onOpenToolPanel('captions')
            }}
          />
        </>
      )}

      <div
        className={cx('re-bottom', tlDropOver && 're-bottom-drop')}
        onDragOver={(e) => {
          if (!Array.from(e.dataTransfer?.types ?? []).includes(ASSET_DRAG_MIME)) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
          if (!tlDropOver) setTlDropOver(true)
        }}
        onDragLeave={() => {
          if (tlDropOver) setTlDropOver(false)
        }}
        onDrop={handleTimelineDrop}
      >
        <Timeline onHeightChange={setTlHeight} timeAtRef={timeAtRef} />
      </div>
    </div>
  )
}

export default Editor
