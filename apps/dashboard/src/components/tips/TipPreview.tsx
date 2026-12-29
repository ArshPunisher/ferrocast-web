// Faithful copy of the relay's public tip page (`crates/relay/src/tips/mod.rs` `page_html`
// and `tip_shell`), with direct-manipulation zones and ImageEditButton slots on avatar & banner.

import type { MouseEvent, ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { ArrowRight, EyeSlash, LinkSimple, Plus } from '@phosphor-icons/react'
import {
  CREATOR_LINK_PLATFORM_NAMES,
  checkedCreatorLinkUrl,
  contrastRatio,
  creatorNextStillShows,
  creatorPageContactHref,
  formatCreatorNextTime,
  type CreatorLinkPlatform,
  type CreatorPage,
  type TipBrand,
  type TipProviderKey,
  type tipPalette,
} from '@ferrocast/api'
import { BrandIcon, cx, type IconName } from '@ferrocast/ui'
import { ImageEditButton } from './ImageEdit'
import './tips-editor.css'

export type TipPalette = ReturnType<typeof tipPalette>
export type TipEditorZone =
  | 'profile'
  | 'about'
  | 'pay'
  | 'goal'
  | 'menu'
  | 'creator'
  | 'creator_live'
  | 'creator_next'
  | 'creator_work'
  | 'creator_links'

const BRAND_ICON_PLATFORMS = new Set<CreatorLinkPlatform>([
  'twitch',
  'youtube',
  'kick',
  'discord',
  'facebook',
])

export interface PreviewMenuItem {
  code?: string
  title: string
  price: string
  available: boolean
}
export type TipColourHighlight = 'background' | 'text' | 'accent'

export interface PreviewGoal {
  title: string
  raised: string
  target: string
  pct: number
}

export interface PreviewButton {
  key: TipProviderKey
  label: string
  hint: string
}

const PROVIDER_BRAND_COLOR: Record<TipProviderKey, string> = {
  razorpay: '#0C2451',
  kofi: '#FF6433',
  stripe: '#635BFF',
}

const EMPTY_BRAND: TipBrand = {
  accent: null,
  background: null,
  text: null,
  avatar_url: null,
  banner_url: null,
  applied: false,
  changes: [],
}

const EASE = [0.22, 1, 0.36, 1] as const

function firstInitial(name: string): string {
  const ch = Array.from(name).find((c) => c.trim().length > 0)
  return ch ? ch.toUpperCase() : '?'
}

function ZoneShell({
  zone,
  label,
  interactive,
  selected,
  onSelect,
  className,
  children,
}: {
  zone: TipEditorZone
  label: string
  interactive: boolean
  selected: boolean
  onSelect?: ((z: TipEditorZone) => void) | undefined
  className?: string
  children: ReactNode
}) {
  const reduce = useReducedMotion()

  const activate = () => {
    if (interactive && onSelect) onSelect(zone)
  }

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!interactive) return
    e.stopPropagation()
    activate()
  }

  return (
    <div
      data-edit={zone}
      onClick={onClick}
      className={cx(interactive ? 'fc-tip-zone cursor-pointer' : 'fc-tip-zone-inert', className)}
    >
      {interactive && (
        <button
          type="button"
          aria-label={`Edit ${label}`}
          aria-pressed={selected}
          onClick={(e) => {
            e.stopPropagation()
            activate()
          }}
          className="fc-tip-zone-btn absolute inset-0 z-[4] cursor-pointer rounded-[inherit] bg-transparent focus-visible:outline-none"
        />
      )}
      {interactive && selected && (
        <motion.span
          aria-hidden="true"
          initial={reduce ? false : { opacity: 0, scale: 0.985 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: reduce ? 0 : 0.18, ease: EASE }}
          className="pointer-events-none absolute -inset-[3px] z-[5] rounded-[inherit] border-2"
          style={{
            borderColor: 'var(--fc-btn-primary)',
            boxShadow: '0 0 0 4px var(--fc-btn-soft)',
          }}
        />
      )}
      {children}
    </div>
  )
}

export function TipPreview({
  name,
  message,
  buttons,
  palette: p,
  avatarUrl,
  bannerUrl,
  goal,
  showGoalSlot = false,
  menu = [],
  showMenuSlot = false,
  creator = null,
  showCreatorSlot = false,
  pcLive = false,
  now,
  live = true,
  selectedZone = null,
  onSelectZone,
  highlightColour = null,
  brand = null,
  onBrandSaved,
  brandLocked = false,
  showImageButtons = false,
  onLockedImageClick,
}: {
  name: string
  message: string
  buttons: PreviewButton[]
  palette: TipPalette
  avatarUrl?: string | null
  bannerUrl?: string | null
  goal?: PreviewGoal | null
  showGoalSlot?: boolean
  menu?: PreviewMenuItem[]
  showMenuSlot?: boolean
  creator?: CreatorPage | null
  showCreatorSlot?: boolean
  pcLive?: boolean
  now?: number
  live?: boolean
  selectedZone?: TipEditorZone | null
  onSelectZone?: (z: TipEditorZone) => void
  highlightColour?: TipColourHighlight | null
  brand?: TipBrand | null
  onBrandSaved?: (b: TipBrand) => void
  brandLocked?: boolean
  showImageButtons?: boolean
  onLockedImageClick?: () => void
}) {
  const lightPage = contrastRatio('#000000', p.bg) >= contrastRatio('#ffffff', p.bg)
  const logoBg = lightPage ? p.bg : 'rgba(255, 255, 255, 0.95)'
  const cardShadow = lightPage
    ? '0 1px 2px rgba(15,23,42,.05), 0 20px 40px -24px rgba(15,23,42,.2)'
    : '0 1px 2px rgba(0,0,0,.3), 0 20px 40px -24px rgba(0,0,0,.55)'

  const textHlStyle =
    highlightColour === 'text'
      ? {
          outline: '2px solid var(--fc-btn-primary)',
          outlineOffset: '3px',
          borderRadius: '8px',
        }
      : undefined

  const accentHlStyle =
    highlightColour === 'accent'
      ? {
          outline: '2px solid var(--fc-btn-primary)',
          outlineOffset: '3px',
        }
      : undefined

  const imageBrand = brand ?? EMPTY_BRAND
  const canEditImages = showImageButtons && (brandLocked || brand !== null)
  const nowMs = now ?? Date.now()
  const hasCreatorLive = Boolean(creator?.live && pcLive)
  const liveLinks =
    hasCreatorLive && creator?.links.on
      ? creator.links.items.flatMap((item) => {
          const url = checkedCreatorLinkUrl(item.platform, item.url)
          return url ? [{ platform: item.platform, url }] : []
        })
      : []
  const hasCreatorNext = Boolean(
    creator?.next.on && (creator.next.at === null || creatorNextStillShows(creator.next.at, nowMs)),
  )
  const hasCreatorWork = Boolean(creator?.work.on)
  const hasCreatorLinks = Boolean(creator?.links.on && creator.links.items.length > 0)
  const hasAnyCreatorSection = hasCreatorLive || hasCreatorNext || hasCreatorWork || hasCreatorLinks
  const nextTime =
    hasCreatorNext && creator?.next.at !== null && creator?.next.at !== undefined
      ? formatCreatorNextTime(creator.next.at)
      : null
  const workContactHref = hasCreatorWork ? creatorPageContactHref(creator?.work.contact) : null

  return (
    <article
      data-testid="tip-preview"
      aria-label="Tip page preview"
      className="fc-tip-pv relative overflow-hidden rounded-[inherit] transition-colors duration-200"
      style={{
        background: p.bg,
        color: p.fg,
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        boxShadow:
          highlightColour === 'background' ? 'inset 0 0 0 3px var(--fc-btn-primary)' : undefined,
      }}
    >
      {!live && (
        <div className="flex justify-center pt-3">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] font-semibold"
            style={{
              background: p.surface,
              borderColor: p.line,
              color: p.muted,
            }}
          >
            <EyeSlash size={14} aria-hidden="true" />
            Not live yet
          </span>
        </div>
      )}

      <div className="fc-tip-wrap">
        {/* Banner (clicking the banner surface itself does nothing; only ImageEditButton edits it) */}
        <div
          className={cx(
            'fc-tip-banner relative z-[1] w-full overflow-visible',
            bannerUrl ? 'fc-tip-banner-filled' : 'fc-tip-banner-empty',
          )}
        >
          {/* Pinned to the box: in WebKit an h-full child of an aspect-ratio box with max-height
              falls back to the picture's own height and spills over the name below. */}
          <div
            className="absolute inset-0 overflow-hidden rounded-[inherit]"
            style={{ background: p.glow }}
          >
            {bannerUrl && (
              <img src={bannerUrl} alt="" className="block h-full w-full object-cover" />
            )}
          </div>
          {canEditImages && onBrandSaved && (
            <div
              data-testid="slot-banner"
              className="absolute top-3 right-3 z-10"
              onClick={(e) => e.stopPropagation()}
            >
              <ImageEditButton
                kind="banner"
                url={bannerUrl ?? null}
                brand={imageBrand}
                onSaved={onBrandSaved}
                locked={brandLocked}
                onLockedClick={onLockedImageClick}
              />
            </div>
          )}
        </div>

        {/* Profile header: avatar overlapping bottom-left + display name */}
        <section className="fc-tip-profile relative z-[2]">
          <div className="fc-tip-av relative rounded-full">
            <div
              className="h-full w-full overflow-hidden rounded-full"
              style={{
                border: `5px solid ${p.bg}`,
                background: avatarUrl ? p.surface : p.glow,
              }}
            >
              {avatarUrl ? (
                <img src={avatarUrl} alt="" className="block h-full w-full object-cover" />
              ) : (
                <span
                  aria-hidden="true"
                  className="fc-tip-av-fallback grid h-full w-full place-items-center font-extrabold select-none"
                  style={{
                    color: p.accent,
                    fontFamily: 'ui-rounded, system-ui, -apple-system, "Segoe UI", sans-serif',
                  }}
                >
                  {firstInitial(name)}
                </span>
              )}
            </div>
            {canEditImages && onBrandSaved && (
              <div
                data-testid="slot-avatar"
                className="absolute -right-1.5 -bottom-1 z-10"
                onClick={(e) => e.stopPropagation()}
              >
                <ImageEditButton
                  kind="avatar"
                  url={avatarUrl ?? null}
                  brand={imageBrand}
                  onSaved={onBrandSaved}
                  locked={brandLocked}
                  onLockedClick={onLockedImageClick}
                />
              </div>
            )}
          </div>

          <div className="fc-tip-who min-w-0">
            <ZoneShell
              zone="profile"
              label="profile"
              interactive={true}
              selected={selectedZone === 'profile'}
              onSelect={onSelectZone}
              className="inline-flex max-w-full items-center rounded-[14px] px-2 py-1 -mx-2 -my-1"
            >
              <h1
                className="fc-tip-name m-0 leading-[1.06] font-extrabold tracking-[-0.025em] [overflow-wrap:anywhere]"
                style={{
                  fontFamily: 'ui-rounded, system-ui, -apple-system, "Segoe UI", sans-serif',
                  ...textHlStyle,
                }}
              >
                {name}
              </h1>
            </ZoneShell>
          </div>
        </section>

        {hasCreatorLive && (
          <ZoneShell
            zone="creator_live"
            label="live now"
            interactive={live}
            selected={selectedZone === 'creator_live' || selectedZone === 'creator'}
            onSelect={onSelectZone}
            className="mt-5 rounded-[20px]"
          >
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border px-[18px] py-[14px]"
              data-testid="creator-preview-live"
              style={{
                background: p.surface,
                borderColor: p.line,
              }}
            >
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ background: p.accent }}
                />
                <h2
                  className="m-0 text-[15px] leading-[1.2] font-extrabold tracking-[-0.015em]"
                  style={{
                    fontFamily: 'ui-rounded, system-ui, -apple-system, "Segoe UI", sans-serif',
                    ...textHlStyle,
                  }}
                >
                  Live now
                </h2>
              </div>
              {liveLinks.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {liveLinks.map((item, idx) => (
                    <a
                      key={`${item.platform}-${idx}`}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-bold"
                      style={{
                        background: p.accent,
                        color: p.onAccent,
                        ...accentHlStyle,
                      }}
                    >
                      {BRAND_ICON_PLATFORMS.has(item.platform) ? (
                        <BrandIcon name={item.platform as IconName} size={14} />
                      ) : (
                        <LinkSimple size={14} aria-hidden="true" />
                      )}
                      <span>{CREATOR_LINK_PLATFORM_NAMES[item.platform]}</span>
                    </a>
                  ))}
                </div>
              )}
            </div>
          </ZoneShell>
        )}

        {/* Two-column body: About + Goal on left, Support card on right (or Support first on phone) */}
        <div className="fc-tip-cols">
          <div className="grid min-w-0 gap-4 sm:gap-5">
            {/* The same order as the page itself (relay `tips/mod.rs`). */}
            {hasCreatorNext && creator && (
              <ZoneShell
                zone="creator_next"
                label="next stream"
                interactive={live}
                selected={selectedZone === 'creator_next' || selectedZone === 'creator'}
                onSelect={onSelectZone}
                className="rounded-[22px]"
              >
                <div
                  className="fc-tip-card border"
                  data-testid="creator-preview-next"
                  style={{
                    background: p.surface,
                    borderColor: p.line,
                  }}
                >
                  <h2
                    className="m-0 mb-1 text-[17px] leading-[1.2] font-extrabold tracking-[-0.02em]"
                    style={{
                      fontFamily: 'ui-rounded, system-ui, -apple-system, "Segoe UI", sans-serif',
                      ...textHlStyle,
                    }}
                  >
                    Next stream
                  </h2>
                  {creator.next.title && (
                    <p
                      className="m-0 text-[14.5px] font-semibold [overflow-wrap:anywhere]"
                      style={textHlStyle}
                    >
                      {creator.next.title}
                    </p>
                  )}
                  <p className="m-0 mt-1 text-[13px] tabular-nums" style={{ color: p.muted }}>
                    {nextTime
                      ? nextTime.sameZone
                        ? nextTime.local
                        : `${nextTime.local} (${nextTime.utc})`
                      : 'Time not set'}
                  </p>
                </div>
              </ZoneShell>
            )}

            <ZoneShell
              zone="about"
              label="about"
              interactive={true}
              selected={selectedZone === 'about'}
              onSelect={onSelectZone}
              className="rounded-[22px]"
            >
              <div
                className="fc-tip-card border"
                style={{ background: p.surface, borderColor: p.line }}
              >
                <h2
                  className="m-0 mb-2.5 text-[19px] leading-[1.2] font-extrabold tracking-[-0.02em]"
                  style={{
                    fontFamily: 'ui-rounded, system-ui, -apple-system, "Segoe UI", sans-serif',
                    ...textHlStyle,
                  }}
                >
                  About
                </h2>
                <p
                  className="m-0 text-[15.5px] leading-[1.55] [overflow-wrap:anywhere]"
                  style={{ color: message ? p.fg : p.muted }}
                >
                  {message || 'Say what tips go towards'}
                </p>
              </div>
            </ZoneShell>

            {goal ? (
              <ZoneShell
                zone="goal"
                label="goal"
                interactive={live}
                selected={selectedZone === 'goal'}
                onSelect={onSelectZone}
                className="rounded-[22px]"
              >
                <div
                  className="fc-tip-card border"
                  style={{ background: p.surface, borderColor: p.line }}
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <h2
                      className="m-0 text-[19px] leading-[1.2] font-extrabold tracking-[-0.02em] [overflow-wrap:anywhere]"
                      style={{
                        fontFamily: 'ui-rounded, system-ui, -apple-system, "Segoe UI", sans-serif',
                        ...textHlStyle,
                      }}
                    >
                      {goal.title}
                    </h2>
                    <span className="shrink-0 font-bold tabular-nums" style={{ color: p.muted }}>
                      {goal.pct}%
                    </span>
                  </div>
                  <div
                    className="fc-tip-raised mt-3.5 leading-none font-extrabold tracking-[-0.03em] tabular-nums [overflow-wrap:anywhere]"
                    style={{
                      fontFamily: 'ui-rounded, system-ui, -apple-system, "Segoe UI", sans-serif',
                    }}
                  >
                    {goal.raised}{' '}
                    <small
                      className="text-[15px] font-medium tracking-normal"
                      style={{
                        color: p.muted,
                        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
                      }}
                    >
                      of {goal.target}
                    </small>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={goal.title}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={goal.pct}
                    className="mt-3.5 h-[11px] overflow-hidden rounded-full"
                    style={{ background: p.glow, ...accentHlStyle }}
                  >
                    <span
                      className="block h-full rounded-full transition-[width] duration-300"
                      style={{ width: `${Math.max(goal.pct, 2)}%`, background: p.accent }}
                    />
                  </div>
                </div>
              </ZoneShell>
            ) : (
              showGoalSlot && (
                <ZoneShell
                  zone="goal"
                  label="goal"
                  interactive={live}
                  selected={selectedZone === 'goal'}
                  onSelect={onSelectZone}
                  className="rounded-[22px]"
                >
                  <div
                    className="fc-tip-card flex min-h-[76px] items-center justify-center gap-2 border-[1.5px] border-dashed text-[14.5px] font-semibold"
                    style={{
                      borderColor: p.line,
                      color: p.muted,
                      background: 'transparent',
                    }}
                  >
                    <Plus size={16} weight="bold" aria-hidden="true" />
                    <span>Add a goal</span>
                  </div>
                </ZoneShell>
              )
            )}

            {menu.length > 0 ? (
              <ZoneShell
                zone="menu"
                label="menu"
                interactive={live}
                selected={selectedZone === 'menu'}
                onSelect={onSelectZone}
                className="rounded-[22px]"
              >
                <div
                  className="fc-tip-card border"
                  style={{
                    background: p.surface,
                    borderColor: p.line,
                  }}
                >
                  <h2
                    className="m-0 mb-[14px] text-[19px] leading-[1.2] font-extrabold tracking-[-0.02em]"
                    style={{
                      fontFamily: 'ui-rounded, system-ui, -apple-system, "Segoe UI", sans-serif',
                      ...textHlStyle,
                    }}
                  >
                    Menu
                  </h2>
                  <div className="fc-tip-menu-list">
                    {menu.map((item, idx) => (
                      <div
                        key={item.code || `${idx}-${item.title}`}
                        className="fc-tip-menu-item"
                        style={{
                          background: p.surface,
                          border: `1px solid ${p.line}`,
                          color: p.fg,
                        }}
                      >
                        <span className="fc-tip-menu-main">
                          <span className="fc-tip-menu-title" style={textHlStyle}>
                            {item.title}
                          </span>
                        </span>
                        <span className="fc-tip-menu-side">
                          <span className="fc-tip-menu-price tabular-nums">{item.price}</span>
                          <span
                            className={
                              item.available ? 'fc-tip-menu-act' : 'fc-tip-menu-act is-off'
                            }
                            style={
                              item.available
                                ? {
                                    background: p.accent,
                                    color: p.onAccent,
                                    ...accentHlStyle,
                                  }
                                : {
                                    background: p.surface,
                                    color: p.fg,
                                    border: `1px solid ${p.line}`,
                                  }
                            }
                          >
                            {item.available ? 'Request' : 'Not available'}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </ZoneShell>
            ) : (
              showMenuSlot && (
                <ZoneShell
                  zone="menu"
                  label="menu"
                  interactive={live}
                  selected={selectedZone === 'menu'}
                  onSelect={onSelectZone}
                  className="rounded-[22px]"
                >
                  <div
                    className="fc-tip-card flex min-h-[76px] items-center justify-center gap-2 border-[1.5px] border-dashed text-[14.5px] font-semibold"
                    style={{
                      borderColor: p.line,
                      color: p.muted,
                      background: 'transparent',
                    }}
                  >
                    <Plus size={16} weight="bold" aria-hidden="true" />
                    <span>Add a menu</span>
                  </div>
                </ZoneShell>
              )
            )}

            {hasCreatorWork && creator && (
              <ZoneShell
                zone="creator_work"
                label="work with me"
                interactive={live}
                selected={selectedZone === 'creator_work' || selectedZone === 'creator'}
                onSelect={onSelectZone}
                className="rounded-[22px]"
              >
                <div
                  className="fc-tip-card border"
                  data-testid="creator-preview-work"
                  style={{
                    background: p.surface,
                    borderColor: p.line,
                  }}
                >
                  <h2
                    className="m-0 mb-1.5 text-[17px] leading-[1.2] font-extrabold tracking-[-0.02em]"
                    style={{
                      fontFamily: 'ui-rounded, system-ui, -apple-system, "Segoe UI", sans-serif',
                      ...textHlStyle,
                    }}
                  >
                    Work with me
                  </h2>
                  {creator.work.text && (
                    <p
                      className="m-0 text-[14px] leading-[1.5] whitespace-pre-wrap [overflow-wrap:anywhere]"
                      style={{ color: p.muted }}
                    >
                      {creator.work.text}
                    </p>
                  )}
                  {workContactHref && (
                    <a
                      href={workContactHref}
                      target={workContactHref.startsWith('https://') ? '_blank' : undefined}
                      rel={
                        workContactHref.startsWith('https://') ? 'noopener noreferrer' : undefined
                      }
                      className="mt-3 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold"
                      style={{
                        background: p.accent,
                        color: p.onAccent,
                        ...accentHlStyle,
                      }}
                    >
                      <span>Contact</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </a>
                  )}
                </div>
              </ZoneShell>
            )}

            {hasCreatorLinks && creator && (
              <ZoneShell
                zone="creator_links"
                label="links"
                interactive={live}
                selected={selectedZone === 'creator_links' || selectedZone === 'creator'}
                onSelect={onSelectZone}
                className="rounded-[22px]"
              >
                <div
                  className="fc-tip-card border"
                  data-testid="creator-preview-links"
                  style={{
                    background: p.surface,
                    borderColor: p.line,
                  }}
                >
                  <h2
                    className="m-0 mb-2.5 text-[17px] leading-[1.2] font-extrabold tracking-[-0.02em]"
                    style={{
                      fontFamily: 'ui-rounded, system-ui, -apple-system, "Segoe UI", sans-serif',
                      ...textHlStyle,
                    }}
                  >
                    Links
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {creator.links.items.map((item, idx) => {
                      const safeHref = checkedCreatorLinkUrl(item.platform, item.url) ?? undefined
                      return (
                        <a
                          key={`${item.platform}-${idx}`}
                          href={safeHref}
                          target={safeHref ? '_blank' : undefined}
                          rel={safeHref ? 'noopener noreferrer' : undefined}
                          className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] font-medium"
                          style={{
                            background: p.surface,
                            borderColor: p.line,
                            color: p.fg,
                          }}
                        >
                          {BRAND_ICON_PLATFORMS.has(item.platform) ? (
                            <BrandIcon name={item.platform as IconName} size={14} />
                          ) : (
                            <LinkSimple size={14} aria-hidden="true" />
                          )}
                          <span>{CREATOR_LINK_PLATFORM_NAMES[item.platform]}</span>
                        </a>
                      )
                    })}
                  </div>
                </div>
              </ZoneShell>
            )}

            {!hasAnyCreatorSection && showCreatorSlot && (
              <ZoneShell
                zone="creator"
                label="creator page"
                interactive={live}
                selected={selectedZone === 'creator'}
                onSelect={onSelectZone}
                className="rounded-[22px]"
              >
                <div
                  className="fc-tip-card flex min-h-[76px] items-center justify-center gap-2 border-[1.5px] border-dashed text-[14.5px] font-semibold"
                  style={{
                    borderColor: p.line,
                    color: p.muted,
                    background: 'transparent',
                  }}
                >
                  <Plus size={16} weight="bold" aria-hidden="true" />
                  <span>Add creator page</span>
                </div>
              </ZoneShell>
            )}
          </div>

          <ZoneShell
            zone="pay"
            label="ways to pay"
            interactive={live}
            selected={selectedZone === 'pay'}
            onSelect={onSelectZone}
            className="fc-tip-support-col rounded-[28px]"
          >
            <div className="fc-tip-support min-w-0" style={{ background: p.glow }}>
              <div
                className="fc-tip-card rounded-[22px]"
                style={{
                  background: p.surface,
                  boxShadow: cardShadow,
                }}
              >
                <h2
                  className="m-0 mb-1 text-[21px] leading-[1.2] font-extrabold tracking-[-0.02em] [overflow-wrap:anywhere]"
                  style={{
                    fontFamily: 'ui-rounded, system-ui, -apple-system, "Segoe UI", sans-serif',
                    ...textHlStyle,
                  }}
                >
                  Support {name}
                </h2>
                {buttons.length > 0 ? (
                  <>
                    <p className="m-0 mb-3.5 text-[14px]" style={{ color: p.muted }}>
                      Your name and message show on stream.
                    </p>
                    <div className="grid gap-2.5">
                      {buttons.map((b, i) => {
                        const main = i === 0
                        return (
                          <div
                            key={b.key}
                            className="flex items-center gap-3 rounded-[16px] border p-3 transition-colors duration-200"
                            style={{
                              background: main ? p.accent : p.surface,
                              borderColor: main ? p.accent : p.line,
                              color: main ? p.onAccent : p.fg,
                              ...(main ? accentHlStyle : undefined),
                            }}
                          >
                            <span
                              aria-hidden="true"
                              className="grid size-10 shrink-0 place-items-center rounded-[12px]"
                              style={{
                                background: main ? 'rgba(255, 255, 255, 0.95)' : logoBg,
                                color: PROVIDER_BRAND_COLOR[b.key],
                              }}
                            >
                              <BrandIcon name={b.key} size={22} />
                            </span>
                            <span className="min-w-0 flex-1">
                              <b className="block text-[14.5px] leading-[1.25]">{b.label}</b>
                              <span
                                className="block text-[13px]"
                                style={{ color: main ? p.onAccent : p.muted }}
                              >
                                {b.hint}
                              </span>
                            </span>
                            <ArrowRight
                              size={17}
                              aria-hidden="true"
                              className="ml-auto shrink-0"
                              style={{ color: main ? p.onAccent : p.muted }}
                            />
                          </div>
                        )
                      })}
                    </div>
                    <p
                      className="m-0 mt-3.5 text-center text-[12.5px] leading-[1.45] [overflow-wrap:anywhere]"
                      style={{ color: p.muted }}
                    >
                      Paid straight to {name}. Ferrocast never sees your card or bank details.
                    </p>
                  </>
                ) : (
                  <p className="m-0 mt-2.5 text-[14.5px]" style={{ color: p.muted }}>
                    Tips aren’t set up yet.
                  </p>
                )}
              </div>
            </div>
          </ZoneShell>
        </div>
      </div>

      <footer className="pb-5 text-center text-[13px]" style={{ color: p.muted }}>
        Tip page by Ferrocast
      </footer>
    </article>
  )
}
