import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, PencilSimple, Swatches, Trash } from '@phosphor-icons/react'
import { describeError, type ReelStyle } from '@ferrocast/api'
import { Button, Input, Skeleton, toast } from '@ferrocast/ui'
import { LoadError } from '../../../Panel'
import { activeSegmentsAt } from '../../core/time'
import { useEditor } from '../context'
import { applyFullReelStyle } from '../ops'
import { useApply, useDocSelector } from '../use-store'

export function StylesPanel() {
  const { api, clock, sizes, say } = useEditor()
  const doc = useDocSelector((d) => d)
  const apply = useApply()

  const [styles, setStyles] = useState<ReelStyle[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const stylesRef = useRef(styles)
  stylesRef.current = styles
  const [nameDraft, setNameDraft] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.styles()
      setStyles(res.styles)
      setError(null)
    } catch (e) {
      setError(e)
    } finally {
      setLoading(false)
    }
  }, [api])

  useEffect(() => {
    void load()
  }, [load])

  const persist = async (buildNext: (cur: ReelStyle[]) => ReelStyle[]) => {
    if (savingRef.current) return false
    savingRef.current = true
    setSaving(true)
    try {
      const res = await api.saveStyles(buildNext(stylesRef.current))
      stylesRef.current = res.styles
      setStyles(res.styles)
      return true
    } catch (e) {
      const d = describeError(e)
      toast({ tone: 'error', message: d.message, hint: d.hint })
      return false
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const saveCurrent = async (e: React.FormEvent) => {
    e.preventDefault()
    if (savingRef.current || loading || error) return
    const clean = nameDraft.trim()
    if (!clean) {
      say('Name this style first.')
      return
    }
    const seg = activeSegmentsAt(doc.main, clock.ms).at(-1)?.segment ?? doc.main[0]
    const tr = doc.main.find((s, i) => i > 0 && s.transition !== null)?.transition ?? null
    const cap = doc.captions
    const entry: ReelStyle = {
      id: `style_${Date.now().toString(36)}`,
      name: clean,
      captions: cap
        ? {
            style: structuredClone(cap.style),
            mode: cap.mode,
            active: cap.active,
            key: cap.key,
            x: cap.x,
            y: cap.y,
            max_words: cap.max_words,
          }
        : {
            style: {
              font: { kind: 'builtin', ref: 'Anton' },
              size: 140,
              colour: '#ffffff',
              outline: 8,
              outline_colour: '#0c1218',
              shadow: 0,
              shadow_colour: '#000000',
              plate: null,
              spacing: 0,
              upper: true,
            },
            mode: 'colour',
            active: '#ffa424',
            key: '#33d4ff',
            x: Math.round(doc.canvas.w / 2),
            y: Math.round(doc.canvas.h * 0.7),
            max_words: 3,
          },
      layout: seg?.layout.kind ?? 'split',
      look: seg?.colour ? structuredClone(seg.colour) : null,
      transition: tr ? structuredClone(tr) : null,
    }
    const ok = await persist((cur) => [entry, ...cur])
    if (ok) {
      setNameDraft('')
      say(`Saved style "${clean}".`)
    }
  }

  const commitRename = async (id: string) => {
    if (savingRef.current) return
    const nextName = renameDraft.trim()
    setEditingId(null)
    if (!nextName) return
    await persist((cur) => cur.map((s) => (s.id === id ? { ...s, name: nextName } : s)))
  }

  const removeStyle = async (id: string) => {
    if (savingRef.current) return
    await persist((cur) => cur.filter((s) => s.id !== id))
  }

  return (
    <section className="re-panel" data-panel="styles" aria-labelledby="re-h-styles">
      <header className="re-panel-head">
        <h2 id="re-h-styles">Styles</h2>
      </header>

      <form className="re-style-form" onSubmit={(e) => void saveCurrent(e)}>
        <Input
          aria-label="Style name"
          placeholder="Style name"
          data-keep-placeholder
          value={nameDraft}
          maxLength={60}
          onChange={(e) => setNameDraft(e.target.value)}
        />
        <Button
          type="submit"
          variant="outline"
          size="sm"
          busy={saving}
          disabled={loading || !!error || saving}
        >
          Save
        </Button>
      </form>

      {loading && styles.length === 0 ? (
        <div
          role="status"
          aria-label="Loading styles"
          aria-busy="true"
          className="re-stack-actions"
        >
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : error && styles.length === 0 ? (
        <LoadError error={error} onRetry={() => void load()} />
      ) : styles.length === 0 ? (
        <div className="re-empty">
          <Swatches size={32} aria-hidden="true" />
          <p>No saved styles</p>
        </div>
      ) : (
        <ul className="re-style-list" aria-label="Saved styles">
          {styles.map((st) => {
            const applied = doc.style === st.id
            const editing = editingId === st.id
            return (
              <li key={st.id} className="re-style-row" data-style={st.id}>
                {editing ? (
                  <div className="re-style-edit">
                    <Input
                      aria-label={`Rename ${st.name}`}
                      value={renameDraft}
                      maxLength={60}
                      disabled={saving}
                      autoFocus
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          void commitRename(st.id)
                        } else if (e.key === 'Escape') {
                          setEditingId(null)
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="re-ib re-ib-sm"
                      aria-label="Save name"
                      disabled={saving}
                      onClick={() => void commitRename(st.id)}
                    >
                      <Check size={16} aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      className="re-style-apply"
                      aria-pressed={applied}
                      onClick={() => apply((cur) => applyFullReelStyle(cur, st, sizes))}
                    >
                      <span
                        className="re-style-swatch"
                        style={{
                          color: st.captions.style.colour,
                          borderColor: st.captions.active,
                        }}
                        aria-hidden="true"
                      >
                        Aa
                      </span>
                      <span className="re-style-name">{st.name}</span>
                    </button>
                    <button
                      type="button"
                      className="re-ib re-ib-sm"
                      aria-label={`Rename ${st.name}`}
                      disabled={saving}
                      onClick={() => {
                        setEditingId(st.id)
                        setRenameDraft(st.name)
                      }}
                    >
                      <PencilSimple size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="re-ib re-ib-sm"
                      aria-label={`Delete ${st.name}`}
                      disabled={saving}
                      onClick={() => void removeStyle(st.id)}
                    >
                      <Trash size={15} aria-hidden="true" />
                    </button>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
