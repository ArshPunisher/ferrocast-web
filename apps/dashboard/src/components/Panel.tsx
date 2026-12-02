import { describeError } from '@ferrocast/api'
import type { ReactNode } from 'react'
import { InfoTip, cx } from '@ferrocast/ui'

export function Panel({
  title,
  actions,
  children,
  className,
  bodyClassName,
  id,
  as: Tag = 'section',
  description,
  scrolls,
  icon,
  tone = 'var(--fc-icon)',
}: {
  title?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
  id?: string
  as?: 'section' | 'div'
  description?: ReactNode
  /** The body scrolls inside the panel: it takes keyboard focus so arrows can scroll it. */
  scrolls?: boolean
  /** An icon before the title, in a chip of `tone` (a colour that says what the panel is). */
  icon?: ReactNode
  tone?: string
}) {
  const headingId = id ? `${id}-title` : undefined
  return (
    <Tag
      id={id}
      aria-labelledby={title ? headingId : undefined}
      className={cx(
        'flex min-w-0 flex-col rounded-panel border border-line bg-surface-1 shadow-1',
        className,
      )}
    >
      {(title || actions) && (
        <header className="flex min-h-12 items-center justify-between gap-3 px-4 pt-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-1">
            {icon && (
              <span
                aria-hidden="true"
                className="mr-2 grid size-9 shrink-0 place-items-center rounded-[11px] text-[20px]"
                style={{ color: tone, background: `color-mix(in srgb, ${tone} 13%, transparent)` }}
              >
                {icon}
              </span>
            )}
            {title && (
              <h2
                id={headingId}
                className="truncate font-display text-[18px] font-extrabold tracking-tight text-text"
                title={typeof title === 'string' ? title : undefined}
              >
                {title}
              </h2>
            )}
            {description && <InfoTip>{description}</InfoTip>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
        </header>
      )}
      <div
        className={cx(
          'min-h-0 min-w-0 flex-1 px-4 pb-4 sm:px-5',
          title || actions ? 'pt-2' : 'pt-4',
          bodyClassName,
        )}
        {...(scrolls && { tabIndex: 0 })}
      >
        {children}
      </div>
    </Tag>
  )
}

export function PageHeader({
  title,
  description,
  actions,
  beside,
  compact = false,
}: {
  title: string
  description?: ReactNode
  actions?: ReactNode
  /** Right after the title on the same line (a screen's tabs), saving a row. */
  beside?: ReactNode
  /** One slim row for a work screen (the Studio's desk): a smaller title, less space. */
  compact?: boolean
}) {
  return (
    <div
      className={cx(
        'flex flex-col',
        compact
          ? 'mb-2 gap-2 xl:flex-row xl:flex-wrap xl:items-center'
          : 'mb-5 gap-3 sm:mb-6 sm:flex-row sm:items-end sm:justify-between',
      )}
    >
      <div
        className={cx(
          'flex min-w-0 flex-wrap items-center',
          compact ? 'gap-x-3 gap-y-2' : 'gap-x-5 gap-y-3',
        )}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <h1
            className={cx(
              'font-display font-extrabold text-balance text-text',
              compact
                ? 'text-[20px] tracking-[-0.02em]'
                : 'text-[26px] tracking-[-0.025em] sm:text-[32px]',
            )}
          >
            {title}
          </h1>
          {description && <InfoTip>{description}</InfoTip>}
        </div>
        {beside}
      </div>
      {actions &&
        (compact ? actions : <div className="flex flex-wrap items-center gap-2">{actions}</div>)}
    </div>
  )
}

/** A friendly error block with a retry, for screens whose data didn't load. */
export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const d = describeError(error)
  const msg = d.message
  const hint = d.hint ?? 'Try again in a moment.'
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-2 rounded-panel border border-danger/30 bg-danger-soft p-4"
    >
      <p className="text-sm font-semibold text-text">{msg}</p>
      <p className="text-[14px] text-text-2">{hint}</p>
      <button
        type="button"
        onClick={onRetry}
        className="fc-press mt-1 rounded-control border border-line-strong bg-surface-2 px-3 py-1.5 text-[14px] font-semibold text-text hover:border-text-3"
      >
        Try again
      </button>
    </div>
  )
}
