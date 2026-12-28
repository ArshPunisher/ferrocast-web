import { useEffect, useState, type FormEvent } from 'react'
import { Plus, Trash } from '@phosphor-icons/react'
import {
  ApiError,
  CREATOR_LINK_HOSTS,
  creatorLinkPlatformOf,
  CREATOR_LINK_PLATFORMS,
  CREATOR_LINK_PLATFORM_NAMES,
  CREATOR_PAGE_LIMITS,
  EMPTY_CREATOR_PAGE,
  creatorNextAtToLocalInput,
  creatorPageApi,
  creatorPageProblem,
  describeError,
  formatCreatorNextTime,
  localDateTimeToCreatorAt,
  type CreatorLinkPlatform,
  type CreatorPage,
} from '@ferrocast/api'
import {
  Button,
  Field,
  IconButton,
  Input,
  Select,
  Skeleton,
  Switch,
  Textarea,
  toast,
} from '@ferrocast/ui'
import { LoadError } from '../Panel'
import { useClient } from '../../lib/hooks'

export interface CreatorPageEditorProps {
  page: CreatorPage | null
  loadVersion: number
  loaded: boolean
  error: unknown
  hasPage: boolean
  offsetForDate?: (d: Date) => number
  onRetry: () => void
  onChange: (next: CreatorPage) => void
  onPreviewChange: (draft: CreatorPage) => void
  onProRequired: () => void
}

function clonePage(p: CreatorPage | null): CreatorPage {
  if (!p) {
    return {
      live: EMPTY_CREATOR_PAGE.live,
      next: { ...EMPTY_CREATOR_PAGE.next },
      work: { ...EMPTY_CREATOR_PAGE.work },
      links: { on: EMPTY_CREATOR_PAGE.links.on, items: [] },
    }
  }
  return {
    live: p.live,
    next: { ...p.next },
    work: { ...p.work },
    links: { on: p.links.on, items: p.links.items.map((x) => ({ ...x })) },
  }
}

export function CreatorPageEditor({
  page,
  loadVersion,
  loaded,
  error,
  hasPage,
  offsetForDate,
  onRetry,
  onChange,
  onPreviewChange,
  onProRequired,
}: CreatorPageEditorProps) {
  const client = useClient()
  const [draft, setDraft] = useState<CreatorPage>(() => clonePage(page))
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)

  useEffect(() => {
    setDraft(clonePage(page))
    setActionError(null)
    setConfirmReset(false)
  }, [page, loadVersion])

  if (!loaded && !error) {
    return (
      <div className="space-y-3" data-testid="creator-page-loading">
        <Skeleton className="h-14" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
    )
  }

  if (error) {
    return <LoadError error={error} onRetry={onRetry} />
  }

  const updateDraft = (next: CreatorPage) => {
    setDraft(next)
    setActionError(null)
    onPreviewChange(next)
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setActionError(null)
    const problem = creatorPageProblem(draft)
    if (problem) {
      setActionError(problem.message)
      return
    }
    setBusy(true)
    try {
      const saved = await creatorPageApi(client).save(draft)
      onChange(saved)
      setConfirmReset(false)
      toast({ tone: 'ok', message: 'Creator page saved.' })
    } catch (err) {
      if (err instanceof ApiError && err.status === 402) {
        onProRequired()
        return
      }
      setActionError(describeError(err).message)
    } finally {
      setBusy(false)
    }
  }

  const handleTurnOff = async () => {
    setActionError(null)
    setBusy(true)
    try {
      await creatorPageApi(client).turnOff()
      const clean = clonePage(EMPTY_CREATOR_PAGE)
      setDraft(clean)
      onChange(clean)
      onPreviewChange(clean)
      setConfirmReset(false)
      toast({ tone: 'ok', message: 'Creator page turned off.' })
    } catch (err) {
      if (err instanceof ApiError && err.status === 402) {
        onProRequired()
        return
      }
      setActionError(describeError(err).message)
    } finally {
      setBusy(false)
    }
  }

  const addLink = () => {
    if (draft.links.items.length >= CREATOR_PAGE_LIMITS.linksMax) return
    const used = new Set(draft.links.items.map((x) => x.platform))
    const nextPlatform =
      CREATOR_LINK_PLATFORMS.find((p) => !used.has(p)) ?? CREATOR_LINK_PLATFORMS[0]
    updateDraft({
      ...draft,
      links: {
        ...draft.links,
        on: true,
        items: [...draft.links.items, { platform: nextPlatform, url: '' }],
      },
    })
  }

  const updateLink = (
    idx: number,
    patch: Partial<{ platform: CreatorLinkPlatform; url: string }>,
  ) => {
    const items = draft.links.items.map((item, i) => (i === idx ? { ...item, ...patch } : item))
    updateDraft({ ...draft, links: { ...draft.links, items } })
  }

  const removeLink = (idx: number) => {
    const items = draft.links.items.filter((_, i) => i !== idx)
    updateDraft({ ...draft, links: { ...draft.links, items } })
  }

  const nextTimePreview = draft.next.at !== null ? formatCreatorNextTime(draft.next.at) : null
  const anyOn = draft.live || draft.next.on || draft.work.on || draft.links.on

  return (
    <form noValidate onSubmit={(e) => void handleSave(e)}>
      <fieldset disabled={busy} className="m-0 flex flex-col gap-3.5 border-0 p-0">
        {/* Live now */}
        <div className="rounded-panel border border-line bg-surface-2/60 px-3.5 py-3">
          <Switch
            checked={draft.live}
            label="Live now"
            onChange={(live) => updateDraft({ ...draft, live })}
          />
        </div>

        {/* Next stream */}
        <div className="flex flex-col gap-3 rounded-panel border border-line bg-surface-2/60 px-3.5 py-3">
          <Switch
            checked={draft.next.on}
            label="Next stream"
            onChange={(on) => updateDraft({ ...draft, next: { ...draft.next, on } })}
          />
          {draft.next.on && (
            <div className="flex flex-col gap-2.5">
              <Field label="Title">
                {(props) => (
                  <Input
                    {...props}
                    maxLength={CREATOR_PAGE_LIMITS.titleMax}
                    placeholder="Weekend run"
                    value={draft.next.title}
                    onChange={(e) =>
                      updateDraft({ ...draft, next: { ...draft.next, title: e.target.value } })
                    }
                  />
                )}
              </Field>
              <Field label="Date and time">
                {(props) => (
                  <Input
                    {...props}
                    type="datetime-local"
                    className="tabular-nums"
                    value={creatorNextAtToLocalInput(draft.next.at, offsetForDate)}
                    onChange={(e) =>
                      updateDraft({
                        ...draft,
                        next: {
                          ...draft.next,
                          at: localDateTimeToCreatorAt(e.target.value, offsetForDate),
                        },
                      })
                    }
                  />
                )}
              </Field>
              {nextTimePreview && (
                <div className="text-[12.5px] tabular-nums text-text-3">
                  <span>{nextTimePreview.local}</span>
                  {!nextTimePreview.sameZone && <span> ({nextTimePreview.utc})</span>}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Work with me */}
        <div className="flex flex-col gap-3 rounded-panel border border-line bg-surface-2/60 px-3.5 py-3">
          <Switch
            checked={draft.work.on}
            label="Work with me"
            onChange={(on) => updateDraft({ ...draft, work: { ...draft.work, on } })}
          />
          {draft.work.on && (
            <div className="flex flex-col gap-2.5">
              <Field label="Details">
                {(props) => (
                  <Textarea
                    {...props}
                    rows={3}
                    maxLength={CREATOR_PAGE_LIMITS.textMax}
                    placeholder="Brand sponsors and events"
                    value={draft.work.text}
                    onChange={(e) =>
                      updateDraft({ ...draft, work: { ...draft.work, text: e.target.value } })
                    }
                  />
                )}
              </Field>
              <Field label="Contact">
                {(props) => (
                  <Input
                    {...props}
                    maxLength={CREATOR_PAGE_LIMITS.contactMax}
                    placeholder="name@example.com"
                    value={draft.work.contact ?? ''}
                    onChange={(e) =>
                      updateDraft({
                        ...draft,
                        work: { ...draft.work, contact: e.target.value || null },
                      })
                    }
                  />
                )}
              </Field>
            </div>
          )}
        </div>

        {/* Links */}
        <div className="flex flex-col gap-3 rounded-panel border border-line bg-surface-2/60 px-3.5 py-3">
          <Switch
            checked={draft.links.on}
            label="Links"
            onChange={(on) => updateDraft({ ...draft, links: { ...draft.links, on } })}
          />
          {draft.links.on && (
            <div className="flex flex-col gap-2">
              {draft.links.items.map((item, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-[120px_minmax(0,1fr)_auto] items-center gap-2"
                >
                  <Select
                    aria-label="Link platform"
                    value={item.platform}
                    onChange={(e) =>
                      updateLink(idx, { platform: e.target.value as CreatorLinkPlatform })
                    }
                  >
                    {CREATOR_LINK_PLATFORMS.map((p) => (
                      <option key={p} value={p}>
                        {CREATOR_LINK_PLATFORM_NAMES[p]}
                      </option>
                    ))}
                  </Select>
                  <Input
                    aria-label="Link address"
                    type="url"
                    maxLength={CREATOR_PAGE_LIMITS.urlMax}
                    placeholder={`https://${CREATOR_LINK_HOSTS[item.platform][0]}/`}
                    value={item.url}
                    onChange={(e) =>
                      updateLink(idx, {
                        url: e.target.value,
                        platform: creatorLinkPlatformOf(e.target.value) ?? item.platform,
                      })
                    }
                  />
                  <IconButton
                    type="button"
                    label="Remove link"
                    variant="ghost"
                    onClick={() => removeLink(idx)}
                  >
                    <Trash size={15} aria-hidden="true" />
                  </IconButton>
                </div>
              ))}
              <div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  icon={<Plus size={14} weight="bold" aria-hidden="true" />}
                  disabled={busy || draft.links.items.length >= CREATOR_PAGE_LIMITS.linksMax}
                  onClick={addLink}
                >
                  Add link
                </Button>
              </div>
            </div>
          )}
        </div>

        {actionError && (
          <div
            role="alert"
            className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] text-danger"
          >
            {actionError}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <Button type="submit" variant="primary" size="sm" busy={busy} disabled={!hasPage}>
            Save
          </Button>

          {anyOn &&
            (confirmReset ? (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  disabled={busy}
                  onClick={() => void handleTurnOff()}
                >
                  Confirm turn off
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setConfirmReset(false)}
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="danger-ghost"
                disabled={busy}
                onClick={() => setConfirmReset(true)}
              >
                Turn all off
              </Button>
            ))}
        </div>
      </fieldset>
    </form>
  )
}
