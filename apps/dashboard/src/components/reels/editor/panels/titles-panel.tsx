import { useEffect, useState } from 'react'
import { Copy, Plus, X } from '@phosphor-icons/react'
import { Button, Input, toast } from '@ferrocast/ui'
import { setReelHashtags, setReelTitle } from '../ops'
import { useApply, useDocSelector } from '../use-store'

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast({ tone: 'ok', message: `${label} copied.` })
  } catch {
    toast({ tone: 'info', message: text })
  }
}

export function TitlesPanel() {
  const title = useDocSelector((d) => d.title)
  const hashtags = useDocSelector((d) => d.hashtags)
  const apply = useApply()

  const [titleDraft, setTitleDraft] = useState(title)
  const [tagDraft, setTagDraft] = useState('')

  useEffect(() => setTitleDraft(title), [title])

  const commitTitle = () => {
    const clean = titleDraft.trim()
    if (!clean) {
      setTitleDraft(title)
      return
    }
    if (clean !== title) apply((cur) => setReelTitle(cur, clean))
  }

  const addTag = (e: React.FormEvent) => {
    e.preventDefault()
    const clean = tagDraft.trim().replace(/^#+/, '').replace(/\s+/g, '')
    if (!clean) return
    if (hashtags.includes(clean)) {
      setTagDraft('')
      return
    }
    const res = apply((cur) => setReelHashtags(cur, [...cur.hashtags, clean]))
    if (res.ok) setTagDraft('')
  }

  const removeTag = (tag: string) => {
    apply((cur) =>
      setReelHashtags(
        cur,
        cur.hashtags.filter((h) => h !== tag),
      ),
    )
  }

  const hashtagText = hashtags.map((h) => `#${h}`).join(' ')

  return (
    <section className="re-panel" data-panel="titles" aria-labelledby="re-h-titles">
      <header className="re-panel-head">
        <h2 id="re-h-titles">Titles</h2>
      </header>

      <div className="re-field">
        <div className="re-row-tight">
          <label htmlFor="re-titles-input">Title</label>
          <Button
            variant="ghost"
            size="xs"
            icon={<Copy size={14} aria-hidden="true" />}
            aria-label="Copy title"
            onClick={() => void copyText(title, 'Title')}
          >
            Copy
          </Button>
        </div>
        <Input
          id="re-titles-input"
          value={titleDraft}
          maxLength={100}
          onChange={(e) => setTitleDraft(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
      </div>

      <div className="re-field">
        <div className="re-row-tight">
          <label htmlFor="re-tags-input">Hashtags</label>
          <Button
            variant="ghost"
            size="xs"
            disabled={hashtags.length === 0}
            icon={<Copy size={14} aria-hidden="true" />}
            aria-label="Copy hashtags"
            onClick={() => void copyText(hashtagText, 'Hashtags')}
          >
            Copy
          </Button>
        </div>

        <form className="re-tag-form" onSubmit={addTag}>
          <Input
            id="re-tags-input"
            value={tagDraft}
            maxLength={60}
            placeholder="Add hashtag"
            data-keep-placeholder
            onChange={(e) => setTagDraft(e.target.value)}
          />
          <Button type="submit" variant="outline" size="sm" aria-label="Add hashtag">
            <Plus size={16} aria-hidden="true" />
          </Button>
        </form>

        {hashtags.length > 0 && (
          <ul className="re-tag-chips" aria-label="Hashtags">
            {hashtags.map((h) => (
              <li key={h} className="re-tag-chip">
                <span>#{h}</span>
                <button type="button" aria-label={`Remove ${h}`} onClick={() => removeTag(h)}>
                  <X size={12} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Button
        variant="outline"
        className="re-wide-btn"
        icon={<Copy size={16} aria-hidden="true" />}
        onClick={() =>
          void copyText(hashtagText ? `${title}\n\n${hashtagText}` : title, 'Title and hashtags')
        }
      >
        Copy all
      </Button>
    </section>
  )
}
