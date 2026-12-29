// Studio: Go live everywhere, the show, stream info, OBS and moments, one tab each (API.md §4
// "Studio" and "Go live everywhere").

import { useState, type ReactNode } from 'react'
import { Calendar, FilmSlate } from '@phosphor-icons/react'
import { Button, Segmented } from '@ferrocast/ui'
import { PageHeader } from '../components/Panel'
import { useStudio } from '../components/studio/common'
import { BarSlot } from '../components/studio/desk/common'
import { GoLiveTab, GoingToLine } from '../components/studio/golive'
import { SchedulePanel } from '../components/studio/schedule'
import { VerticalTab } from '../components/studio/vertical'
import {
  DontMissLane,
  MarkersPanel,
  MomentsSettings,
  MomentsTimeline,
} from '../components/studio/moments'
import { HealthPanel, ScenesPanel, SwitcherSettings } from '../components/studio/obs'
import {
  PreflightPanel,
  PreflightStrip,
  ShowPanel,
  ShowSettings,
  useShow,
} from '../components/studio/show'
import { StreamInfoEditor } from '../components/studio/stream-info'
import { useResource } from '../lib/hooks'
import { go, type StudioSection } from '../lib/router'
import { ThemeInObsCard } from '../components/design/theme-obs'
import { useWidePage } from '../lib/wide'
import { useUsesObs } from '../lib/picture'
import { useRigLists } from '../components/studio/rig-lists'
import { LiveCaptions } from '../components/studio/captions'
import { ShowStylePicker } from '../components/studio/show-style-picker'
import { TranscriptPanel } from '../components/studio/transcript'
import { ClipsTab } from '../components/studio/clips/clips-tab'
import { useLive } from '../lib/store'

export const STUDIO_TABS: { value: StudioSection; label: ReactNode }[] = [
  { value: 'golive', label: 'Go live' },
  // Second: what viewers see is set right after picking where to go (owner, 29 Oct).
  { value: 'info', label: 'Stream info' },
  { value: 'vertical', label: 'Vertical' },
  { value: 'show', label: 'Show' },
  { value: 'obs', label: 'OBS' },
  { value: 'moments', label: 'Moments' },
  { value: 'clips', label: 'Clips' },
  {
    value: 'schedule',
    label: (
      <span className="inline-flex items-center gap-1.5">
        <Calendar size={14} aria-hidden />
        Schedule
      </span>
    ),
  },
]

/** The tabs this window shows: OBS and Vertical only for those who stream from OBS, and no Clips
 * on a paired phone (clips are files on the PC, and the PC refuses a phone those calls). */
export function studioTabs<T extends { value: string }>(
  tabs: T[],
  { usesObs, onPhone }: { usesObs: boolean; onPhone: boolean },
): T[] {
  return tabs.filter(
    (t) =>
      !(!usesObs && (t.value === 'obs' || t.value === 'vertical')) &&
      !(onPhone && t.value === 'clips'),
  )
}

/** The Show tab, marked with a small dot (and said so to a screen reader) while a show runs. */
export function markRunningShow<T extends { value: string; label: ReactNode; title?: string }>(
  tabs: T[],
  running: boolean,
): T[] {
  if (!running) return tabs
  return tabs.map((t) =>
    t.value === 'show'
      ? {
          ...t,
          title: 'A show is running',
          label: (
            <span className="inline-flex items-center gap-1.5">
              Show
              <span aria-hidden data-show-running className="size-1.5 rounded-full bg-ok" />
              <span className="sr-only">(running)</span>
            </span>
          ),
        }
      : t,
  )
}

export function Studio({ section: asked = 'golive' }: { section?: StudioSection | undefined }) {
  const studio = useStudio()
  // The OBS and Vertical tabs only for those who stream from OBS: with Ferrocast's Studio the
  // vertical picture and its platforms are all in Go live (owner, 28 Oct).
  const usesObs = useUsesObs()
  // An old link to the OBS tab lands in Go live when the Studio is the picture (its scenes
  // would be asked of an OBS that is not there: a 422).
  const section = asked === 'obs' && !usesObs ? 'golive' : asked
  // A show that is running (counting down, starting, live) is marked on its tab: it was not
  // seen from the other tabs, and its 409 came with no hint it was still there (19 Nov).
  const [show] = useShow()
  const showOn = !!show && show.phase !== 'ended'
  // Clips are files on this PC: a paired phone gets no Clips tab (its requests are denied).
  const onPhone = useLive((s) => !!s.remote)
  const tabs = markRunningShow(studioTabs(STUDIO_TABS, { usesObs, onPhone }), showOn)
  const info = useResource(() => studio.streamInfo(), [studio])
  // OBS's scenes only for its own tab: asked on every Studio page they failed without OBS (a
  // 422 on each load); elsewhere the request just waits, never sent.
  const scenes = useResource(
    () => (section === 'obs' ? studio.obsScenes() : new Promise<never>(() => {})),
    [studio, section === 'obs'],
  )
  // The Show tab picks from the Studio's scenes and sounds (OBS's when OBS is the source).
  const rig = useRigLists()
  const switcher = useResource(() => studio.switcher(), [studio])
  // The show's settings, shared by the style picker and its details; pre-flight's problems.
  const showCfg = useResource(() => studio.showConfig(), [studio])
  const preflight = useResource(() => studio.preflight(), [studio])
  // Every tab uses the window's full width, so switching tabs (or Ferrocast / OBS) never jumps.
  useWidePage()
  // Go live is a work screen: its header is one slim row, and the desk's bar (Record, Go live,
  // the tools) sits in it rather than on a row of its own (owner's pick "A joined", 10 Nov).
  const desk = section === 'golive' || section === 'engine' || (section === 'vertical' && !usesObs)
  const [slot, setSlot] = useState<HTMLDivElement | null>(null)
  return (
    <BarSlot.Provider value={desk ? slot : null}>
      <PageHeader
        compact={desk}
        {...(desk
          ? {
              actions: (
                <div
                  ref={setSlot}
                  className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2"
                />
              ),
            }
          : {})}
        title="Studio"
        description={
          usesObs
            ? 'Go live, set your title everywhere, run OBS, keep the big moments.'
            : 'Build your scenes, go live everywhere, set your title, keep the big moments.'
        }
        beside={
          <Segmented
            label="Studio section"
            className="max-w-full flex-wrap"
            value={
              section === 'engine' || (section === 'vertical' && !usesObs) ? 'golive' : section
            }
            options={tabs}
            {...(desk ? { size: 'sm' as const } : {})}
            onChange={(s) => go({ name: 'studio', section: s })}
          />
        }
      />
      {/* The Studio without OBS lives in Go live now ("engine" links from 2.1 previews land there). */}
      {/* An old link to Vertical lands in Go live when the Studio is the picture. */}
      {(section === 'golive' || section === 'engine' || (section === 'vertical' && !usesObs)) && (
        <GoLiveTab />
      )}
      {section === 'vertical' && usesObs && <VerticalTab />}
      {section === 'show' && !usesObs && (
        // The Studio's show (owner's pick A, 11 Nov): one column, Pre-flight as a line on top,
        // how the stream starts, then the settings in groups.
        <div className="mx-auto flex w-full max-w-[880px] flex-col gap-4">
          <GoingToLine />
          <PreflightStrip id="preflight" pf={preflight} />
          {show && show.phase !== 'ended' && <ShowPanel presets={info.data?.presets ?? []} />}
          {/* Pick how the stream starts; Go live runs it (owner's pick D1/P1, 30 Oct). */}
          <ShowStylePicker
            cfg={showCfg}
            names={rig.scenes.data?.scenes.map((s) => s.name) ?? []}
            checks={
              preflight.data?.checks.filter((c) => c.status === 'fail' || c.status === 'warn')
                .length ?? 0
            }
            onChecks={() =>
              document.getElementById('preflight')?.scrollIntoView({ behavior: 'smooth' })
            }
          >
            <ShowSettings presets={info.data?.presets ?? []} rig={rig} cfg={showCfg} goLive />
          </ShowStylePicker>
          <h2 className="mt-3 px-1 text-[14px] font-bold text-text-3">During the stream</h2>
          <SwitcherSettings
            scenes={rig.scenes.data}
            inputs={rig.inputs.data}
            app={rig.app}
            cfg={switcher}
          />
          <LiveCaptions inputs={rig.inputs.data} cfg={switcher} />
        </div>
      )}
      {section === 'show' && usesObs && (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-5">
            <GoingToLine />
            <ShowPanel presets={info.data?.presets ?? []} />
          </div>
          <div className="flex flex-col gap-5">
            <PreflightPanel id="preflight" />
            <ShowSettings presets={info.data?.presets ?? []} rig={rig} />
          </div>
        </div>
      )}
      {section === 'info' && <StreamInfoEditor view={info} />}
      {section === 'obs' && (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-5">
            <HealthPanel />
            <ScenesPanel scenes={scenes} cfg={switcher.data} />
          </div>
          <div className="flex flex-col gap-5">
            <ThemeInObsCard />
            <SwitcherSettings
              scenes={scenes.data}
              inputs={rig.inputs.data}
              app={rig.app}
              cfg={switcher}
            />
          </div>
        </div>
      )}
      {section === 'clips' &&
        (onPhone ? (
          <p role="status" className="text-[15px] text-text-2">
            Clips are files on your PC. Open the dashboard on the PC to use them.
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            <Button
              variant="primary"
              className="self-end"
              icon={<FilmSlate size={18} aria-hidden />}
              onClick={() => go({ name: 'reels' })}
            >
              Make reels
            </Button>
            <ClipsTab />
          </div>
        ))}
      {section === 'schedule' && (
        <div className="max-w-3xl">
          <SchedulePanel />
        </div>
      )}
      {section === 'moments' && (
        <div className="flex flex-col gap-5">
          <MomentsTimeline />
          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-5">
              <MarkersPanel title="Moments" />
              <TranscriptPanel />
            </div>
            <div className="flex min-w-0 flex-col gap-5">
              <DontMissLane />
              <MomentsSettings />
            </div>
          </div>
        </div>
      )}
    </BarSlot.Provider>
  )
}
