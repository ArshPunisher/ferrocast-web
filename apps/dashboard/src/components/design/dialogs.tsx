// Gallery dialogs: Use (themes, scenes and widgets need a target), importing a .ferrodesign,
// exporting one, and Find in OBS.

import { useEffect, useMemo, useRef, useState } from 'react'
import { DownloadSimple, FileArrowUp, MonitorPlay } from '@phosphor-icons/react'
import {
  SCENE_LABEL,
  describeError,
  studioEngineApi,
  type Design,
  type DesignImportReport,
  type ThemeDesign,
} from '@ferrocast/api'
import { Button, Dialog, Field, Select, Switch, toast } from '@ferrocast/ui'
import { useAction, useClient, useResource } from '../../lib/hooks'
import { go, href } from '../../lib/router'
import { useLive } from '../../lib/store'
import { rememberPrevAlert } from '../../lib/store-undo'
import { pickLayout } from '../../lib/themes-library'
import { ThemeUseDialog } from './theme-obs'
import { themeIntoStudio } from './theme-studio'

/** Saves a blob through a temporary link (the desktop window and browsers both handle it). */
export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function fileName(d: Design): string {
  return `${d.name.replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'design'}.ferrodesign`
}

/** "Use" for designs that need a target: a theme, a scene, or a widget design. */
export function UseDialog(props: {
  design: Design | null
  onClose: () => void
  initialScenes?: string[] | undefined
  /** A Store theme's layouts (landscape and vertical): the dialog offers both and starts on the
   *  one that matches the canvas. Ignored with fewer than two, or when one screen was chosen. */
  layouts?: readonly ThemeDesign[] | undefined
  onAlertApplied?: ((alertDesignId: string | null) => void) | undefined
}) {
  const key = `${props.design?.id ?? 'none'}:${props.initialScenes?.join(',') ?? 'all'}`
  return <UseDialogBody key={key} {...props} />
}

function UseDialogBody({
  design,
  onClose,
  initialScenes,
  layouts,
  onAlertApplied,
}: {
  design: Design | null
  onClose: () => void
  initialScenes?: string[] | undefined
  layouts?: readonly ThemeDesign[] | undefined
  onAlertApplied?: ((alertDesignId: string | null) => void) | undefined
}) {
  const client = useClient()
  const [classic, setClassic] = useState<{ intoStudio: boolean; scenes: string[] } | null>(null)
  // The headless server has no Studio: its canvas is not asked for (the answer is always a 422).
  const noStudio = useLive((s) => s.status?.headless === true)
  const offered = design?.kind === 'theme' && !initialScenes && layouts && layouts.length > 1
  // The canvas decides which layout the dialog starts on. It is read once; until it answers the
  // dialog waits (a moment), and when it cannot be read the start is landscape.
  const [canvas, setCanvas] = useState<'loading' | { width: number; height: number } | null>(
    offered && !noStudio ? 'loading' : null,
  )
  const [pickedId, setPickedId] = useState<string | null>(null)
  // Where it goes (OBS, the Studio) is the person's choice and stays when the layout changes.
  const [destination, setDestination] = useState<{ intoObs: boolean; intoStudio: boolean } | null>(
    null,
  )
  useEffect(() => {
    if (!offered) return
    if (noStudio) {
      setCanvas(null)
      return
    }
    // The lookup settles once: an answer in time sets the start; after the wait ran out and the
    // dialog opened on landscape, a late answer is ignored (it must not swap the layout under
    // the person's hands).
    let settled = false
    const settle = (c: { width: number; height: number } | null) => {
      if (settled) return
      settled = true
      setCanvas(c)
    }
    const stop = setTimeout(() => settle(null), 1500)
    studioEngineApi(client)
      .studioSettings()
      .then((s) => settle({ width: s.width, height: s.height }))
      .catch(() => settle(null))
    return () => {
      settled = true
      clearTimeout(stop)
    }
  }, [offered, noStudio, client])
  if (!design || design.kind === 'alert') return null
  if (offered && canvas === 'loading') return null
  const choice = offered
    ? (layouts.find((l) => l.id === pickedId) ??
      pickLayout(layouts, canvas === 'loading' ? null : canvas))
    : null
  if (choice) design = choice
  // A theme can go into the Studio or OBS as well (24 Oct pick 1A); "Next" without OBS is
  // today's dialog, which then makes the Studio's scenes when asked.
  if (design.kind === 'theme' && !classic)
    return (
      <ThemeUseDialog
        key={design.id}
        design={design}
        initialScenes={initialScenes}
        destination={destination}
        onDestination={setDestination}
        {...(offered && layouts
          ? { layoutChoice: { layouts, onPick: (id: string) => setPickedId(id) } }
          : {})}
        onAlertApplied={onAlertApplied}
        onClose={onClose}
        onClassic={(intoStudio, scenes) => setClassic({ intoStudio, scenes })}
      />
    )
  return (
    <ClassicUseDialog
      design={design}
      onClose={onClose}
      intoStudio={!!classic?.intoStudio}
      selectedScenes={classic?.scenes}
    />
  )
}

function ClassicUseDialog({
  design,
  onClose,
  intoStudio,
  selectedScenes,
}: {
  design: Design | null
  onClose: () => void
  /** A theme's new overlays also become scenes in the Studio. */
  intoStudio: boolean
  selectedScenes?: string[] | undefined
}) {
  const client = useClient()
  const engine = useMemo(() => studioEngineApi(client), [client])
  const { run, busy } = useAction()
  const overlays = useResource((c) => c.overlays(), [design?.id], {
    enabled: !!design && design.kind !== 'alert',
  })
  const [target, setTarget] = useState<'new' | string>('new')
  const [scene, setScene] = useState('')
  const [alertStyle, setAlertStyle] = useState(true)
  if (!design || design.kind === 'alert') return null
  const theme = design.kind === 'theme' ? design : null
  const list = overlays.data ?? []
  const needsOverlay = design.kind === 'widget'
  const pickedThemes = theme
    ? selectedScenes
      ? theme.content.scenes.filter((s) => selectedScenes.includes(s.key))
      : theme.content.scenes
    : []
  const pickedKeys = pickedThemes.map((s) => s.key)
  const defaultScene = pickedThemes[0]?.key || theme?.content.scenes[0]?.key || ''
  const pickedScene = theme ? scene || defaultScene : ''
  const submit = () =>
    void run(
      'use',
      async () => {
        if (theme && alertStyle) await rememberPrevAlert(client, design)
        return client.useDesign(design.id, {
          ...(target !== 'new' ? { overlay_id: target } : {}),
          ...(theme
            ? {
                scenes: target !== 'new' ? [pickedScene] : pickedKeys,
                alert_style: alertStyle,
              }
            : {}),
        })
      },
      {
        success: (r) =>
          design.kind === 'widget'
            ? `${design.name} added to ${r.overlays[0]?.name ?? 'the overlay'}.`
            : r.overlays.length > 1
              ? intoStudio
                ? `Made ${r.overlays.length} overlays from ${design.name}.`
                : `Made ${r.overlays.length} overlays from ${design.name}. Add each to a scene.`
              : `${r.overlays[0]?.name ?? 'The overlay'} now shows ${design.name}.`,
      },
    ).then(async (r) => {
      if (!r) return
      if (theme && intoStudio && target === 'new') {
        try {
          const made = await themeIntoStudio(engine, theme, r.overlays)
          if (made.skipped) {
            toast({
              tone: 'warn',
              message: 'Overlays made; the Studio is off.',
              hint: made.skipped,
            })
            onClose()
            go({ name: 'studio', section: 'golive' })
            return
          }
          if (made.scenes.length > 0) {
            toast({
              tone: 'ok',
              message: `${made.scenes.length} scene${made.scenes.length === 1 ? '' : 's'} made in the Studio.`,
              hint: made.scenes.join(', '),
            })
            onClose()
            go({ name: 'studio', section: 'golive' })
            return
          }
        } catch (e) {
          const d = describeError(e)
          toast({
            tone: 'error',
            message: `The Studio scenes couldn't be made: ${d.message}`,
            ...(d.hint ? { hint: d.hint } : {}),
          })
        }
      }
      onClose()
      const first = r.overlays[0]
      if (first)
        go(r.overlays.length > 1 ? { name: 'overlays' } : { name: 'overlay', id: first.id })
    })
  const emptyThemeSelection = !!theme && target === 'new' && pickedKeys.length === 0
  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title={`Use ${design.name}`}
      description={
        needsOverlay
          ? 'Adds this widget, styled, to an overlay. Move it where you want in the layout editor.'
          : theme
            ? 'Each picked screen becomes an overlay: one Browser source per scene. Or put one screen on an overlay you already use; its URL stays the same.'
            : 'Makes a new overlay from this scene, or replaces the layout of one you already use (its URL stays the same, so OBS keeps working).'
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            busy={busy === 'use'}
            disabled={(needsOverlay && target === 'new') || emptyThemeSelection}
            onClick={submit}
          >
            {needsOverlay
              ? 'Add widget'
              : target === 'new'
                ? theme
                  ? `Make ${pickedThemes.length} overlay${pickedThemes.length === 1 ? '' : 's'}`
                  : 'Make the overlay'
                : 'Replace the layout'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={needsOverlay ? 'Add it to' : 'Put it on'}>
          {(p) => (
            <Select {...p} value={target} onChange={(e) => setTarget(e.target.value)}>
              {!needsOverlay && (
                <option value="new">
                  {theme
                    ? pickedThemes.length === 1
                      ? 'A new overlay'
                      : pickedThemes.length < theme.content.scenes.length
                        ? 'New overlays, one per picked screen'
                        : 'New overlays, one per scene'
                    : 'A new overlay'}
                </option>
              )}
              {needsOverlay && <option value="new">Choose an overlay…</option>}
              {list.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {theme && target !== 'new' && (
          <Field label="Scene">
            {(p) => (
              <Select {...p} value={pickedScene} onChange={(e) => setScene(e.target.value)}>
                {theme.content.scenes.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.name || SCENE_LABEL[s.key] || s.key}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        {theme?.content.alert_design && (
          <Switch
            checked={alertStyle}
            onChange={setAlertStyle}
            label="Also use its alert style"
            description="Your alerts switch to the look made for this theme."
          />
        )}
        {target !== 'new' && !needsOverlay && (
          <p className="text-[14.5px] text-warn">
            The overlay’s current widgets are replaced. You can undo it by using your old design
            again.
          </p>
        )}
        {theme && intoStudio && target !== 'new' && (
          <p className="m-0 text-[13px] text-text-3">
            Replacing an existing overlay updates it in place without making a new Studio scene.
          </p>
        )}
      </div>
    </Dialog>
  )
}

/** Imports a .ferrodesign as new designs of your own. */
export function ImportDesignDialog({
  open,
  onClose,
  onImported,
}: {
  open: boolean
  onClose: () => void
  onImported: (r: DesignImportReport) => void
}) {
  const client = useClient()
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const pick = (f: File | undefined) => {
    setError(null)
    setFile(null)
    if (!f) return
    if (!/\.ferrodesign$/i.test(f.name)) {
      setError(`“${f.name}” isn’t a .ferrodesign file. Pick a design file exported from Ferrocast.`)
      return
    }
    if (f.size > 100 * 1024 * 1024) {
      setError(
        `“${f.name}” is ${Math.round(f.size / 1048576)} MB. Design files can be up to 100 MB.`,
      )
      return
    }
    setFile(f)
  }
  const submit = () => {
    if (!file) {
      setError('Choose a .ferrodesign file first.')
      return
    }
    setBusy(true)
    client
      .importDesign(file, file.name)
      .then((r) => {
        toast({
          tone: 'ok',
          message: `Imported ${r.designs.map((d) => d.name).join(', ')} to My designs.`,
          ...(r.notes.length ? { hint: r.notes.join(' ') } : {}),
        })
        setFile(null)
        onImported(r)
      })
      .catch((e: unknown) => {
        const d = describeError(e)
        setError(d.hint ? `${d.message} ${d.hint}` : d.message)
      })
      .finally(() => setBusy(false))
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title="Import a design file"
      description="It comes in as a new design in My designs. It never replaces anything, and design files can’t carry scripts."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon={<FileArrowUp size={15} />} busy={busy} onClick={submit}>
            Import
          </Button>
        </>
      }
    >
      <label
        className="flex cursor-pointer flex-col items-center gap-1.5 rounded-panel border border-dashed border-line-strong bg-surface-2 px-4 py-6 text-center hover:border-text-3"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          pick(e.dataTransfer.files[0])
        }}
      >
        <FileArrowUp size={28} className="text-accent-text" />
        <b className="text-sm text-text">{file ? file.name : 'Drop a .ferrodesign file here'}</b>
        <span className="text-[14px] text-text-3">or choose one. Up to 100 MB.</span>
        <input
          ref={input}
          type="file"
          accept=".ferrodesign,application/zip"
          className="sr-only"
          onChange={(e) => {
            pick(e.target.files?.[0])
            // Picking the same file again after an error must fire change again.
            e.target.value = ''
          }}
        />
      </label>
      {error && (
        <p role="alert" className="mt-3 text-[14.5px] font-medium text-danger">
          {error}
        </p>
      )}
    </Dialog>
  )
}

/** Exports one of your designs as a .ferrodesign file. */
export function useExport() {
  const client = useClient()
  const { run, busy } = useAction()
  const exportDesign = (d: Design) =>
    void run('export', () => client.exportDesign(d.id), {
      success: `Saved ${fileName(d)}. Anyone with Ferrocast can import it as their own design.`,
    }).then((blob) => {
      if (blob) downloadBlob(blob, fileName(d))
    })
  return { exportDesign, busy: busy === 'export' }
}

/** Find in OBS: an honest pointer while replacing widgets in OBS is still to come. */
export function FindInObsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title="Find old widgets in OBS"
      description="Spotting StreamElements and Streamlabs browser sources in your OBS scenes and swapping them in place is coming in a later version."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <a
            href={href({ name: 'overlays' })}
            onClick={onClose}
            className="fc-press inline-flex h-10 items-center gap-2 rounded-control bg-btn-primary px-4 text-sm font-semibold text-on-btn-primary hover:bg-btn-primary-hover"
          >
            <MonitorPlay size={16} />
            Open overlays
          </a>
        </>
      }
    >
      <p className="text-sm text-text-2">
        Today: pick a design, press Use, then Add to OBS on the overlay it made. Ferrocast adds the
        browser source to your current scene in one click. Remove the old widget source in OBS when
        you’re happy.
      </p>
    </Dialog>
  )
}

export function ExportButton({ design }: { design: Design }) {
  const { exportDesign, busy } = useExport()
  return (
    <Button
      size="sm"
      variant="secondary"
      icon={<DownloadSimple size={14} />}
      busy={busy}
      onClick={() => exportDesign(design)}
    >
      Export
    </Button>
  )
}
