import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, UploadSimple } from '@phosphor-icons/react'
import { Button, Skeleton, cx } from '@ferrocast/ui'
import { useMediaQuery } from '../../../lib/hooks'
import { useWidePage, useFlushPage } from '../../../lib/wide'
import { LoadError } from '../../Panel'
import { EditorProvider } from './context'
import { ExportDialog } from './export-dialog'
import { Inspector } from './inspector'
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
import { TOOLS, ToolRail, type ToolId } from './tool-rail'
import { ToolSheet } from './tool-sheet'
import { TopBar } from './top-bar'
import { useReelEditor } from './use-reel-editor'
import './editor.css'

export function Editor({ id }: { id: string }) {
  useWidePage()
  useFlushPage()

  const isPhone = useMediaQuery('(max-width: 699px)')
  const compactInspector = useMediaQuery('(max-width: 1120px)')
  const ed = useReelEditor(id)

  const [activeTool, setActiveTool] = useState<ToolId>('layout')
  const [sheetOpen, setSheetOpen] = useState(false)
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const [stageFocus, setStageFocus] = useState<StageFocus>(null)
  const [cropMode, setCropMode] = useState(false)
  const [canvasMenuOpen, setCanvasMenuOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [camAreaOpen, setCamAreaOpen] = useState(false)
  const [fileDropActive, setFileDropActive] = useState(false)
  const dragDepthRef = useRef(0)

  // Reset UI overlay state when navigating between reels
  useEffect(() => {
    setStageFocus(null)
    setCropMode(false)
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
        setActiveTool(tool)
      }
    },
    [isPhone, sheetOpen, activeTool],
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
    setInspectorOpen((prev) => {
      const next = !prev
      if (next && isPhone) setSheetOpen(false)
      return next
    })
  }, [isPhone])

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
          onSelectTool={openTool}
          onCloseSheet={() => setSheetOpen(false)}
          inspectorOpen={inspectorOpen}
          onToggleInspector={toggleInspector}
          onCloseInspector={() => setInspectorOpen(false)}
          stageFocus={stageFocus}
          onStageFocus={setStageFocus}
          cropMode={cropMode}
          onToggleCropMode={setCropMode}
          canvasMenuOpen={canvasMenuOpen}
          onCanvasMenuChange={setCanvasMenuOpen}
          camAreaOpen={camAreaOpen}
          onOpenCamArea={() => {
            setCanvasMenuOpen(false)
            setCamAreaOpen(true)
          }}
          onCloseCamArea={() => setCamAreaOpen(false)}
          onOpenToolPanel={(t) => {
            setInspectorOpen(false)
            setActiveTool(t)
            if (isPhone) setSheetOpen(true)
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
  onSelectTool,
  onCloseSheet,
  inspectorOpen,
  onToggleInspector,
  onCloseInspector,
  stageFocus,
  onStageFocus,
  cropMode,
  onToggleCropMode,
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
  onSelectTool: (tool: ToolId) => void
  onCloseSheet: () => void
  inspectorOpen: boolean
  onToggleInspector: () => void
  onCloseInspector: () => void
  stageFocus: StageFocus
  onStageFocus: (focus: StageFocus) => void
  cropMode: boolean
  onToggleCropMode: (on: boolean) => void
  canvasMenuOpen: boolean
  onCanvasMenuChange: (open: boolean) => void
  camAreaOpen: boolean
  onOpenCamArea: () => void
  onCloseCamArea: () => void
  onOpenToolPanel: (tool: ToolId) => void
}) {
  return (
    <div className={cx('re-workspace', !compactInspector && 're-with-inspector')}>
      <ToolRail
        active={activeTool}
        sheetOpen={sheetOpen}
        isPhone={isPhone}
        onSelect={onSelectTool}
      />

      <ToolSheet isPhone={isPhone} open={sheetOpen} title={toolTitle} onClose={onCloseSheet}>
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
        {activeTool === 'looks' && <LooksPanel packs={ed.packs} />}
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
        inspectorOpen={!compactInspector || inspectorOpen}
        onToggleInspector={onToggleInspector}
        canvasMenuOpen={canvasMenuOpen}
        onCanvasMenuChange={onCanvasMenuChange}
      />

      {!compactInspector && (
        <Inspector
          stageFocus={stageFocus}
          onStageFocus={onStageFocus}
          cropMode={cropMode}
          onToggleCropMode={onToggleCropMode}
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
            onClose={onCloseInspector}
            onOpenCaptions={() => {
              onCloseInspector()
              onOpenToolPanel('captions')
            }}
          />
        </>
      )}

      <div className="re-bottom">
        <Timeline />
      </div>
    </div>
  )
}

export default Editor
