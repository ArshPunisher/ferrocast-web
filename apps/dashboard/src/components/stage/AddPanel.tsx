import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import {
  Bell,
  ChartBar,
  ChatsCircle,
  FilmStrip,
  FrameCorners,
  Gift,
  Hash,
  ImageSquare,
  ListBullets,
  MagnifyingGlass,
  MusicNotes,
  Shapes,
  Sparkle,
  SpeakerHigh,
  SquaresFour,
  Target,
  TextT,
  Timer,
  UsersThree,
  VideoCamera,
  WarningCircle,
  X,
} from '@phosphor-icons/react'
import { isMediaRef, type Media, type Widget } from '@ferrocast/api'
import { fontStack } from '@ferrocast/overlays'
import { Button, cx } from '@ferrocast/ui'
import { isTextEditingElement } from '../../lib/keys'
import {
  ADD_CATEGORIES,
  ADD_ITEMS,
  WIDGET_LIMIT_HINT,
  WIDGET_LIMIT_MESSAGE,
  buildThemedWidget,
  countByCategory,
  extractThemeTokens,
  filterAddItems,
  isLimitReached,
  isVisibleColor,
  pickContrastingColor,
  type AddCategoryId,
  type AddItemSpec,
  type AddPanelOverlay,
  type AddPanelTheme,
  type ThemeTokens,
} from './add-items'

export type { AddPanelOverlay, AddPanelTheme }

export interface AddPanelProps {
  overlay: AddPanelOverlay
  theme?: AddPanelTheme | undefined
  media?: readonly Media[] | undefined
  onPickImage?: (() => void) | undefined
  onInsert: (widget: Widget) => void
  onClose: () => void
}

const CATEGORY_ICON: Record<AddCategoryId, typeof SquaresFour> = {
  all: SquaresFour,
  text: TextT,
  media: ImageSquare,
  alerts: Bell,
  chat: ChatsCircle,
  goals: Target,
  timers: Timer,
  shapes: Shapes,
  other: Sparkle,
}

const ITEM_ICON: Record<string, typeof Bell> = {
  alerts: Bell,
  chat: ChatsCircle,
  chat_highlight: ChatsCircle,
  subtitles: TextT,
  goal: Target,
  text: TextT,
  label: TextT,
  text_rotator: TextT,
  image: ImageSquare,
  video: FilmStrip,
  counter: Hash,
  countdown: Timer,
  timer_ring: Timer,
  timer_bar: Timer,
  hype_train: Timer,
  webcam: VideoCamera,
  frame: FrameCorners,
  shape_rect: Shapes,
  shape_ellipse: Shapes,
  shape_line: Shapes,
  events: ListBullets,
  viewers: UsersThree,
  poll: ChartBar,
  giveaway: Gift,
  end_credits: ListBullets,
  emote_wall: Sparkle,
  fx: Sparkle,
  music: MusicNotes,
  sound: SpeakerHigh,
}

const PREVIEW_OVERLAY = { width: 1920, height: 1080, widgets: [] as readonly Widget[] }

function detectGridColumns(): number {
  if (typeof window === 'undefined') return 1
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(min-width: 640px)').matches ? 2 : 1
  }
  return window.innerWidth >= 640 ? 2 : 1
}

const DIALOG_OR_MENU_SELECTOR = 'dialog[open], [role="dialog"], [role="alertdialog"], [role="menu"]'

function hasCompetingDialogOrMenu(ownPanel: HTMLElement | null): boolean {
  if (typeof document === 'undefined') return false
  const nodes = document.querySelectorAll(DIALOG_OR_MENU_SELECTOR)
  for (const node of nodes) {
    if (ownPanel && (node === ownPanel || node.contains(ownPanel))) continue
    return true
  }
  return false
}

function AddPoster({
  item,
  widget,
  tokens,
}: {
  item: AddItemSpec
  widget: Widget
  tokens: ThemeTokens
}) {
  const backdropStyle: CSSProperties = {
    backgroundColor: tokens.sceneBackground,
  }
  const hairlineColor = tokens.isLight ? 'rgb(0 0 0 / 0.1)' : 'rgb(255 255 255 / 0.12)'
  const badgeTextFor = (bgHex: string, preferred?: string) =>
    pickContrastingColor(
      preferred ?? tokens.sceneBackground,
      ['#0a0b0d', '#000000', '#ffffff'],
      bgHex,
      tokens.sceneBackground,
      4.5,
    )
  const readableOn = (preferred: string | undefined, bgHex: string, minRatio = 4.5) =>
    pickContrastingColor(
      preferred,
      [tokens.text, '#1c1d20', '#0a0b0d', '#000000', '#eef0f4', '#ffffff'],
      bgHex,
      tokens.sceneBackground,
      minRatio,
    )

  if (widget.kind !== 'layer') {
    const s = (
      widget.config as {
        style?: {
          font?: string
          text?: string
          accent?: string
          background?: string
          track?: string
          muted?: string
          radius?: number
          uppercase?: boolean
        }
      }
    ).style
    const cardBg = isVisibleColor(s?.background) ? s.background : tokens.background
    const ink = s?.text ?? tokens.text
    const accent = s?.accent ?? tokens.accent
    const track = s?.track ?? tokens.track
    const muted = s?.muted ?? tokens.muted
    const r = Math.min(14, Math.max(4, Math.round((s?.radius ?? tokens.radius) * 0.6)))
    const font = fontStack(s?.font ?? tokens.bodyFont)

    switch (widget.kind) {
      case 'alerts':
        return (
          <div
            aria-hidden="true"
            style={backdropStyle}
            className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line p-2"
          >
            <div
              style={{
                backgroundColor: cardBg,
                color: ink,
                borderRadius: r,
                border: `1px solid ${hairlineColor}`,
                borderBottom: `3px solid ${accent}`,
                fontFamily: fontStack(tokens.displayFont),
              }}
              className="flex w-full max-w-[200px] items-center gap-2 px-2.5 py-2"
            >
              <span
                style={{
                  backgroundColor: accent,
                  color: badgeTextFor(accent),
                }}
                className="flex size-7 shrink-0 items-center justify-center rounded-[7px]"
              >
                <Bell size={14} weight="fill" />
              </span>
              <div className="min-w-0 leading-tight">
                <div className="truncate text-[12px] font-bold">Neela followed</div>
                <div style={{ color: muted }} className="truncate text-[12px]">
                  Welcome in
                </div>
              </div>
            </div>
          </div>
        )

      case 'chat':
        return (
          <div
            aria-hidden="true"
            style={backdropStyle}
            className="relative flex h-[84px] w-full flex-col justify-center gap-1.5 overflow-hidden rounded-[8px] border border-line px-2.5 py-2"
          >
            {[
              { user: 'Tarun', msg: 'Clean overlay' },
              { user: 'Neela', msg: 'GG!' },
            ].map((row) => (
              <div
                key={row.user}
                style={{
                  backgroundColor: cardBg,
                  color: ink,
                  borderRadius: Math.min(10, r),
                  fontFamily: font,
                }}
                className="flex items-center gap-1.5 truncate px-2 py-1 text-[12px]"
              >
                <span style={{ color: accent }} className="shrink-0 font-bold">
                  {row.user}
                </span>
                <span className="truncate">{row.msg}</span>
              </div>
            ))}
          </div>
        )

      case 'subtitles':
        return (
          <div
            aria-hidden="true"
            style={backdropStyle}
            className="relative flex h-[84px] w-full items-end justify-center overflow-hidden rounded-[8px] border border-line p-2.5"
          >
            <div
              style={{
                backgroundColor: 'rgba(14, 15, 20, 0.78)',
                color: '#f5f6fa',
                borderRadius: 6,
                fontFamily: font,
              }}
              className="px-2.5 py-1 text-center text-[11px] font-bold leading-snug"
            >
              Live captions appear here
            </div>
          </div>
        )

      case 'chat_highlight':
        return (
          <div
            aria-hidden="true"
            style={backdropStyle}
            className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line p-2.5"
          >
            <div
              style={{
                backgroundColor: cardBg,
                color: ink,
                borderRadius: r,
                borderLeft: `3px solid ${accent}`,
                fontFamily: font,
              }}
              className="w-full px-2.5 py-1.5 text-[12px] leading-snug"
            >
              <div style={{ color: accent }} className="font-bold">
                Tarun.exe
              </div>
              <div className="truncate">That play was unreal</div>
            </div>
          </div>
        )

      case 'counter':
        return (
          <div
            aria-hidden="true"
            style={backdropStyle}
            className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line px-3"
          >
            <div
              style={{
                backgroundColor: cardBg,
                color: ink,
                borderRadius: r,
                border: `1px solid ${hairlineColor}`,
                fontFamily: font,
              }}
              className="flex w-full flex-col items-center gap-0.5 px-2.5 py-2"
            >
              <span style={{ color: accent }} className="text-[22px] leading-none font-extrabold">
                1,284
              </span>
              <span className="text-[12px] font-semibold">Followers</span>
            </div>
          </div>
        )

      case 'goal':
        return (
          <div
            aria-hidden="true"
            style={backdropStyle}
            className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line px-3"
          >
            <div
              style={{
                backgroundColor: cardBg,
                color: ink,
                borderRadius: r,
                border: `1px solid ${hairlineColor}`,
                fontFamily: font,
              }}
              className="flex w-full flex-col gap-1.5 px-2.5 py-2"
            >
              <div className="flex items-center justify-between text-[12px] font-semibold">
                <span>Sub goal</span>
                <span style={{ color: accent }}>32 / 50</span>
              </div>
              <div
                style={{ backgroundColor: track }}
                className="h-2.5 w-full overflow-hidden rounded-full"
              >
                <div
                  style={{ backgroundColor: accent, width: '64%' }}
                  className="h-full rounded-full"
                />
              </div>
            </div>
          </div>
        )

      case 'label': {
        const isTrain = widget.config.source === 'hype_train'
        return (
          <div
            aria-hidden="true"
            style={backdropStyle}
            className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line px-3"
          >
            <div
              style={{
                backgroundColor: cardBg,
                color: ink,
                borderRadius: r,
                border: `1px solid ${accent}`,
                fontFamily: font,
                textTransform: s?.uppercase ? 'uppercase' : undefined,
              }}
              className="flex items-center gap-2 px-3 py-1.5 text-[12px] font-semibold"
            >
              <span style={{ backgroundColor: accent }} className="size-2 shrink-0 rounded-full" />
              <span className="truncate">{isTrain ? 'Lv.2 · 01:45' : 'Latest: Neela'}</span>
            </div>
          </div>
        )
      }

      case 'events':
        return (
          <div
            aria-hidden="true"
            style={backdropStyle}
            className="relative flex h-[84px] w-full flex-col justify-center gap-1.5 overflow-hidden rounded-[8px] border border-line px-3 py-2"
          >
            {['Neela followed', 'Rohan subscribed'].map((ev) => (
              <div
                key={ev}
                style={{
                  backgroundColor: cardBg,
                  color: ink,
                  borderRadius: Math.min(8, r),
                  fontFamily: font,
                }}
                className="flex items-center gap-2 px-2 py-1 text-[12px]"
              >
                <span
                  style={{ backgroundColor: accent }}
                  className="size-1.5 shrink-0 rounded-full"
                />
                <span className="truncate">{ev}</span>
              </div>
            ))}
          </div>
        )

      case 'viewers':
        return (
          <div
            aria-hidden="true"
            style={backdropStyle}
            className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line px-3"
          >
            <div
              style={{
                backgroundColor: cardBg,
                color: ink,
                borderRadius: r,
                border: `1px solid ${hairlineColor}`,
                fontFamily: font,
              }}
              className="flex items-center gap-2 px-3.5 py-1.5 text-[14px] font-bold"
            >
              <span style={{ backgroundColor: accent }} className="size-2 shrink-0 rounded-full" />
              <span>1,240</span>
            </div>
          </div>
        )

      case 'poll':
        return (
          <div
            aria-hidden="true"
            style={backdropStyle}
            className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line p-2"
          >
            <div
              style={{
                backgroundColor: cardBg,
                color: ink,
                borderRadius: r,
                border: `1px solid ${hairlineColor}`,
                fontFamily: font,
              }}
              className="flex w-full flex-col gap-1.5 px-2.5 py-2"
            >
              <div className="flex items-center justify-between text-[12px] font-semibold">
                <span>Arena</span>
                <span style={{ color: accent }}>68%</span>
              </div>
              <div style={{ backgroundColor: track }} className="h-2 w-full rounded-full">
                <div
                  style={{ backgroundColor: accent, width: '68%' }}
                  className="h-full rounded-full"
                />
              </div>
              <div style={{ backgroundColor: track }} className="h-2 w-full rounded-full">
                <div
                  style={{ backgroundColor: muted, width: '32%' }}
                  className="h-full rounded-full"
                />
              </div>
            </div>
          </div>
        )

      case 'giveaway':
        return (
          <div
            aria-hidden="true"
            style={backdropStyle}
            className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line p-2"
          >
            <div
              style={{
                backgroundColor: cardBg,
                color: ink,
                borderRadius: r,
                border: `1px solid ${accent}`,
                fontFamily: font,
              }}
              className="flex items-center gap-2 px-3 py-2 text-[12px] font-semibold"
            >
              <Gift size={16} style={{ color: accent }} className="shrink-0" />
              <span>Winner: Aria</span>
            </div>
          </div>
        )

      case 'end_credits': {
        const creditsBg = isVisibleColor(widget.config.background)
          ? widget.config.background
          : cardBg
        const creditsInk = readableOn(widget.config.text_color ?? ink, creditsBg)
        const creditsAccent = readableOn(widget.config.accent_color ?? accent, creditsBg, 3)
        return (
          <div
            aria-hidden="true"
            style={backdropStyle}
            className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line p-2"
          >
            <div
              style={{
                backgroundColor: creditsBg,
                color: creditsInk,
                borderRadius: r,
                border: `1px solid ${hairlineColor}`,
                fontFamily: fontStack(widget.config.font || tokens.bodyFont),
              }}
              className="flex w-full flex-col items-center justify-center gap-0.5 px-3 py-1.5 text-center"
            >
              <div
                style={{ color: creditsAccent }}
                className="text-[12px] font-bold tracking-wide uppercase"
              >
                Credits
              </div>
              <div className="text-[12px] opacity-85">Neela · Tarun · Aria</div>
            </div>
          </div>
        )
      }

      case 'emote_wall':
        return (
          <div
            aria-hidden="true"
            style={backdropStyle}
            className="relative flex h-[84px] w-full items-center justify-around overflow-hidden rounded-[8px] border border-line px-4"
          >
            <span style={{ color: accent }} className="text-[18px] font-bold">
              ★
            </span>
            <span style={{ color: tokens.accent2 }} className="translate-y-2 text-[16px] font-bold">
              ◆
            </span>
            <span style={{ color: accent }} className="-translate-y-2 text-[18px] font-bold">
              ●
            </span>
            <span style={{ color: tokens.text }} className="translate-y-1 text-[16px] font-bold">
              ✦
            </span>
          </div>
        )
    }
  }

  const c = widget.config
  switch (c.type) {
    case 'text': {
      if (c.countdown) {
        const fg = readableOn(
          c.color ?? tokens.accent,
          tokens.sceneBackground,
          c.countdown_look === 'ring' ? 4.5 : 3,
        )
        const tr = c.color2 ?? tokens.track
        const monoStyle: CSSProperties = {
          fontFamily: fontStack(c.font ?? tokens.monoFont),
          color: fg,
        }
        if (c.countdown_look === 'ring') {
          return (
            <div
              aria-hidden="true"
              style={backdropStyle}
              className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line"
            >
              <svg viewBox="0 0 64 64" className="size-14 -rotate-90">
                <circle cx="32" cy="32" r="24" fill="none" stroke={tr} strokeWidth="5" />
                <circle
                  cx="32"
                  cy="32"
                  r="24"
                  fill="none"
                  stroke={fg}
                  strokeWidth="5"
                  strokeDasharray="150"
                  strokeDashoffset="38"
                  strokeLinecap="round"
                />
              </svg>
              <span style={monoStyle} className="absolute text-[12px] font-bold">
                05:00
              </span>
            </div>
          )
        }
        if (c.countdown_look === 'bar') {
          return (
            <div
              aria-hidden="true"
              style={backdropStyle}
              className="relative flex h-[84px] w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-[8px] border border-line px-4"
            >
              <span style={monoStyle} className="text-[16px] font-bold">
                05:00
              </span>
              <div style={{ backgroundColor: tr }} className="h-2 w-full rounded-full">
                <div
                  style={{ backgroundColor: fg, width: '72%' }}
                  className="h-full rounded-full"
                />
              </div>
            </div>
          )
        }
        return (
          <div
            aria-hidden="true"
            style={backdropStyle}
            className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line"
          >
            <span style={monoStyle} className="text-[22px] font-extrabold tracking-tight">
              05:00
            </span>
          </div>
        )
      }

      if (c.rotate && c.rotate.length > 0) {
        return (
          <div
            aria-hidden="true"
            style={backdropStyle}
            className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line px-3"
          >
            <div
              style={{
                backgroundColor: tokens.background,
                color: readableOn(c.color ?? tokens.text, tokens.background),
                fontFamily: fontStack(c.font ?? tokens.bodyFont),
                textTransform: c.uppercase ? 'uppercase' : undefined,
                border: `1px solid ${hairlineColor}`,
              }}
              className="rounded-full px-3 py-1 text-[12px] font-semibold"
            >
              @ferrocast
            </div>
          </div>
        )
      }

      return (
        <div
          aria-hidden="true"
          style={backdropStyle}
          className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line px-3"
        >
          <span
            style={{
              color: readableOn(c.color ?? tokens.text, tokens.sceneBackground),
              fontFamily: fontStack(c.font ?? tokens.displayFont),
              fontStyle: c.italic ? 'italic' : undefined,
            }}
            className="truncate text-[20px] font-extrabold tracking-tight"
          >
            Your text
          </span>
        </div>
      )
    }

    case 'image':
      return (
        <div
          aria-hidden="true"
          style={backdropStyle}
          className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line p-2.5"
        >
          <div
            style={{
              borderRadius: Math.min(14, c.radius ?? tokens.radius),
              borderColor: tokens.track,
              backgroundColor: tokens.surface,
              color: tokens.muted,
            }}
            className="flex h-full w-24 items-center justify-center border border-dashed"
          >
            <ImageSquare size={24} />
          </div>
        </div>
      )

    case 'video':
      return (
        <div
          aria-hidden="true"
          style={backdropStyle}
          className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line p-2.5"
        >
          <div
            style={{
              borderRadius: Math.min(14, c.radius ?? tokens.radius),
              borderColor: tokens.track,
              backgroundColor: tokens.surface,
              color: tokens.muted,
            }}
            className="flex h-full w-24 items-center justify-center border border-dashed"
          >
            <FilmStrip size={24} />
          </div>
        </div>
      )

    case 'webcam':
    case 'frame': {
      const col = c.color ?? tokens.accent
      const acc = c.accent ?? tokens.accent2
      return (
        <div
          aria-hidden="true"
          style={backdropStyle}
          className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line p-3"
        >
          <div
            style={{
              borderRadius: Math.min(12, c.radius ?? tokens.radius),
              borderColor: col,
              boxShadow: c.style === 'glow' ? `0 0 12px ${col}` : undefined,
              borderStyle: c.style === 'double' ? 'double' : 'solid',
              borderWidth: c.style === 'double' ? 4 : 2,
            }}
            className="relative flex h-full w-28 items-center justify-center"
          >
            {item.id === 'webcam' && (
              <span
                style={{
                  backgroundColor: col,
                  color: badgeTextFor(col),
                }}
                className="rounded-full px-2 py-0.5 text-[12px] font-bold"
              >
                LIVE
              </span>
            )}
            <span
              style={{ backgroundColor: acc }}
              className="absolute -right-1 -bottom-1 size-2 rounded-full"
            />
          </div>
        </div>
      )
    }

    case 'shape':
      if (c.shape === 'line') {
        const lineStart = c.fill ?? tokens.accent
        const lineEnd = c.fill2 ?? tokens.accent2
        const lineBg = `linear-gradient(90deg, ${lineStart}, ${lineEnd})`
        return (
          <div
            aria-hidden="true"
            style={backdropStyle}
            className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line px-4"
          >
            <div style={{ background: lineBg }} className="h-1 w-full rounded-full" />
          </div>
        )
      }
      if (c.shape === 'ellipse') {
        return (
          <div
            aria-hidden="true"
            style={backdropStyle}
            className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line"
          >
            <div
              style={{
                backgroundColor: c.fill ?? tokens.surface,
                border: `2px solid ${c.stroke ?? tokens.accent}`,
              }}
              className="size-12 rounded-full"
            />
          </div>
        )
      }
      return (
        <div
          aria-hidden="true"
          style={backdropStyle}
          className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line p-3"
        >
          <div
            style={{
              backgroundColor: c.fill ?? tokens.surface,
              border: `1px solid ${c.stroke ?? tokens.track}`,
              borderRadius: Math.min(14, c.radius ?? tokens.radius),
            }}
            className="h-11 w-28"
          />
        </div>
      )

    case 'fx': {
      const fxBase = c.background ?? tokens.sceneBackground
      const fxGlow = c.color ?? tokens.accent
      const fxSecondary = c.color2 ?? tokens.accent2
      const fxBackground = [
        `radial-gradient(circle at 30% 35%, ${fxGlow}, transparent 60%)`,
        `radial-gradient(circle at 75% 70%, ${fxSecondary}, ${fxBase} 75%)`,
      ].join(', ')
      return (
        <div
          aria-hidden="true"
          style={{ background: fxBackground }}
          className="flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line"
        >
          <Sparkle size={22} weight="fill" style={{ color: readableOn(tokens.text, fxBase) }} />
        </div>
      )
    }

    case 'music': {
      const barCol = c.color ?? tokens.accent
      const barCol2 = c.color2 ?? tokens.accent2
      return (
        <div
          aria-hidden="true"
          style={backdropStyle}
          className="relative flex h-[84px] w-full items-center justify-center overflow-hidden rounded-[8px] border border-line px-3"
        >
          <div
            style={{
              backgroundColor: c.background ?? tokens.background,
              color: c.text_color ?? tokens.text,
              fontFamily: fontStack(c.font ?? tokens.bodyFont),
              borderRadius: Math.min(12, tokens.radius),
              border: `1px solid ${hairlineColor}`,
            }}
            className="flex w-full items-center justify-between gap-2 px-2.5 py-2"
          >
            <span className="truncate text-[12px] font-semibold">Now playing</span>
            <span className="flex h-5 items-end gap-0.5" aria-hidden="true">
              <span style={{ backgroundColor: barCol }} className="h-2.5 w-1 rounded-full" />
              <span style={{ backgroundColor: barCol2 }} className="h-4.5 w-1 rounded-full" />
              <span style={{ backgroundColor: barCol }} className="h-3.5 w-1 rounded-full" />
              <span style={{ backgroundColor: barCol2 }} className="h-5 w-1 rounded-full" />
            </span>
          </div>
        </div>
      )
    }

    case 'sound': {
      const soundAccent = readableOn(tokens.accent, tokens.sceneBackground, 3)
      const soundInk = readableOn(tokens.text, tokens.sceneBackground)
      return (
        <div
          aria-hidden="true"
          style={backdropStyle}
          className="relative flex h-[84px] w-full items-center justify-center gap-2 overflow-hidden rounded-[8px] border border-line px-3"
        >
          <SpeakerHigh size={18} style={{ color: soundAccent }} />
          <span style={{ color: soundInk }} className="text-[12px] font-semibold">
            Whoosh SFX
          </span>
        </div>
      )
    }

    default:
      return null
  }
}

export function AddPanel({ overlay, theme, media, onPickImage, onInsert, onClose }: AddPanelProps) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<AddCategoryId>('all')
  const [activeIndex, setActiveIndex] = useState(0)

  const searchId = useId()
  const listboxId = useId()
  const limitId = useId()

  const panelRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const listboxRef = useRef<HTMLDivElement>(null)
  const optionRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  const limitReached = isLimitReached(overlay)
  const counts = useMemo(() => countByCategory(ADD_ITEMS), [])
  const visibleCategories = useMemo(
    () => ADD_CATEGORIES.filter((cat) => cat.id === 'all' || counts[cat.id] > 0),
    [counts],
  )
  const filtered = useMemo(() => filterAddItems(ADD_ITEMS, query, category), [query, category])
  const tokens = useMemo(() => extractThemeTokens(theme), [theme])
  const previewWidgets = useMemo(() => {
    const map = new Map<string, Widget>()
    for (const item of ADD_ITEMS) {
      map.set(item.id, buildThemedWidget(item, PREVIEW_OVERLAY, theme))
    }
    return map
  }, [theme])

  const clampedIndex =
    filtered.length > 0 ? Math.min(Math.max(activeIndex, 0), filtered.length - 1) : -1
  const activeItem = clampedIndex >= 0 ? filtered[clampedIndex] : undefined
  const activeOptionId = activeItem ? `${listboxId}-${activeItem.id}` : undefined

  // Focus search box on open so keyboard filtering works immediately.
  useEffect(() => {
    searchRef.current?.focus({ preventScroll: true })
  }, [])

  // Handle Escape even when focus rests outside the panel root.
  useEffect(() => {
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (
        e.key !== 'Escape' ||
        e.isComposing ||
        e.keyCode === 229 ||
        e.defaultPrevented ||
        hasCompetingDialogOrMenu(panelRef.current)
      ) {
        return
      }
      e.preventDefault()
      onCloseRef.current()
    }
    window.addEventListener('keydown', onWindowKeyDown)
    return () => window.removeEventListener('keydown', onWindowKeyDown)
  }, [])

  const selectOptionAt = (index: number) => {
    const target = filtered[index]
    if (!target) return
    setActiveIndex(index)
    const el = optionRefs.current.get(target.id)
    el?.scrollIntoView?.({ block: 'nearest' })
  }

  const focusOptionAt = (index: number) => {
    const target = filtered[index]
    if (!target) return
    selectOptionAt(index)
    optionRefs.current.get(target.id)?.focus({ preventScroll: true })
  }

  const insertItem = (item: AddItemSpec) => {
    if (limitReached) return
    if (item.layerType === 'image') {
      const firstImage = media?.find((m) => m.kind === 'image' && isMediaRef(m.id))
      if (!firstImage && onPickImage) {
        onPickImage()
        return
      }
    }
    onInsert(buildThemedWidget(item, overlay, theme, { media }))
  }

  const handlePanelKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
    if (e.key === 'Escape') {
      if (hasCompetingDialogOrMenu(panelRef.current)) return
      e.preventDefault()
      e.stopPropagation()
      onClose()
      return
    }
    if (e.key === '/' && e.target !== searchRef.current && !isTextEditingElement(e.target)) {
      e.preventDefault()
      searchRef.current?.focus({ preventScroll: true })
    }
  }

  const handleSearchKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
    if (e.key === 'ArrowDown') {
      if (filtered.length === 0 || e.altKey || e.ctrlKey || e.metaKey) return
      e.preventDefault()
      selectOptionAt(Math.min(filtered.length - 1, Math.max(0, clampedIndex) + 1))
      return
    }
    if (e.key === 'ArrowUp') {
      if (filtered.length === 0 || e.altKey || e.ctrlKey || e.metaKey) return
      e.preventDefault()
      selectOptionAt(Math.max(0, clampedIndex - 1))
      return
    }
    if (e.key === 'Enter') {
      if (!activeItem) return
      e.preventDefault()
      insertItem(activeItem)
    }
  }

  const handleOptionKeyDown = (index: number, e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
    const total = filtered.length
    if (total === 0) return
    const cols = detectGridColumns()

    switch (e.key) {
      case 'ArrowRight': {
        e.preventDefault()
        focusOptionAt(Math.min(total - 1, index + 1))
        break
      }
      case 'ArrowLeft': {
        e.preventDefault()
        focusOptionAt(Math.max(0, index - 1))
        break
      }
      case 'ArrowDown': {
        e.preventDefault()
        focusOptionAt(Math.min(total - 1, index + cols))
        break
      }
      case 'ArrowUp': {
        e.preventDefault()
        if (index - cols >= 0) {
          focusOptionAt(index - cols)
        } else {
          searchRef.current?.focus({ preventScroll: true })
        }
        break
      }
      case 'Home': {
        e.preventDefault()
        focusOptionAt(0)
        break
      }
      case 'End': {
        e.preventDefault()
        focusOptionAt(total - 1)
        break
      }
      case 'Enter':
      case ' ': {
        e.preventDefault()
        const item = filtered[index]
        if (item) insertItem(item)
        break
      }
    }
  }

  const handleResetFilters = () => {
    if (query.trim().length > 0) {
      setQuery('')
    } else {
      setCategory('all')
    }
    setActiveIndex(0)
    if (listboxRef.current) listboxRef.current.scrollTop = 0
    searchRef.current?.focus({ preventScroll: true })
  }

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Add widget"
      aria-modal="false"
      onKeyDown={handlePanelKeyDown}
      className="flex max-h-[min(88dvh,640px)] min-h-0 w-full max-w-[640px] min-w-0 flex-col overflow-hidden rounded-panel border border-line bg-surface-1 text-text shadow-pop"
    >
      {/* Search bar */}
      <div className="flex shrink-0 items-center gap-2 border-b border-line bg-surface-1 px-3 py-2.5">
        <MagnifyingGlass size={16} className="shrink-0 text-icon" aria-hidden="true" />
        <label htmlFor={searchId} className="sr-only">
          Search widgets
        </label>
        <input
          ref={searchRef}
          id={searchId}
          type="text"
          role="combobox"
          aria-expanded={filtered.length > 0}
          aria-autocomplete="list"
          value={query}
          data-keep-placeholder
          placeholder="Search widgets, effects, styles"
          aria-label="Search widgets"
          aria-controls={filtered.length > 0 ? listboxId : undefined}
          aria-activedescendant={filtered.length > 0 ? activeOptionId : undefined}
          onChange={(e) => {
            setQuery(e.target.value)
            setActiveIndex(0)
            if (listboxRef.current) listboxRef.current.scrollTop = 0
          }}
          onKeyDown={handleSearchKeyDown}
          className="h-8 min-w-0 flex-1 rounded-control bg-transparent px-1 text-[14px] text-text placeholder:text-text-3 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
        />
        {query.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setQuery('')
              setActiveIndex(0)
              if (listboxRef.current) listboxRef.current.scrollTop = 0
              searchRef.current?.focus({ preventScroll: true })
            }}
            aria-label="Clear search"
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-control text-icon hover:bg-surface-3 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
          >
            <X size={14} weight="bold" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Add panel"
          className="inline-flex shrink-0 items-center rounded-[6px] border border-line bg-surface-2 px-2 py-0.5 font-mono text-[12px] font-semibold text-text-2 hover:border-line-strong hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
        >
          esc
        </button>
      </div>

      {/* Limit notice */}
      {limitReached && (
        <div
          id={limitId}
          role="status"
          className="flex shrink-0 items-center gap-2 border-b border-line bg-warn-soft px-3.5 py-2.5 text-[13px] text-text"
        >
          <WarningCircle
            size={16}
            weight="fill"
            className="shrink-0 text-warn"
            aria-hidden="true"
          />
          <span>
            <strong className="font-semibold">{WIDGET_LIMIT_MESSAGE}</strong>{' '}
            <span className="text-text-2">{WIDGET_LIMIT_HINT}</span>
          </span>
        </div>
      )}

      {/* Kinds rail on left (desktop) / strip on top (mobile) + results grid */}
      <div className="flex min-h-0 flex-1 flex-col sm:grid sm:grid-cols-[190px_minmax(0,1fr)] sm:grid-rows-[minmax(0,1fr)]">
        <div
          role="group"
          aria-label="Widget kinds"
          className="fc-scroll flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-line bg-surface-1 px-3 py-2 sm:min-h-0 sm:flex-col sm:items-stretch sm:gap-0.5 sm:overflow-x-visible sm:overflow-y-auto sm:border-r sm:border-b-0 sm:p-1.5"
        >
          {visibleCategories.map((cat) => {
            const selected = category === cat.id
            const Icon = CATEGORY_ICON[cat.id]
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  setCategory((prev) => (prev === cat.id && cat.id !== 'all' ? 'all' : cat.id))
                  setActiveIndex(0)
                  if (listboxRef.current) listboxRef.current.scrollTop = 0
                }}
                className={cx(
                  'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-semibold whitespace-nowrap transition-colors sm:h-8 sm:w-full sm:rounded-[10px] sm:px-2.5 sm:text-[13px]',
                  'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                  selected
                    ? 'border-pick bg-pick text-on-pick'
                    : 'border-line bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text sm:border-transparent sm:bg-transparent',
                )}
              >
                <Icon size={14} className="shrink-0" aria-hidden="true" />
                <span className="truncate">{cat.label}</span>
                <span className={cx('sm:ml-auto', selected ? 'text-on-pick/80' : 'text-text-3')}>
                  {counts[cat.id]}
                </span>
              </button>
            )
          })}
        </div>

        {/* Results grid or empty state */}
        <div className="flex min-h-0 flex-1 flex-col">
          {filtered.length === 0 ? (
            <div
              role="status"
              className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2.5 overflow-y-auto bg-surface-1 px-4 py-6 text-center"
            >
              <p className="text-[14px] font-semibold text-text">No match</p>
              <p className="text-[13px] text-text-2">Try another keyword or clear filters.</p>
              <Button variant="outline" size="sm" onClick={handleResetFilters}>
                Clear search
              </Button>
            </div>
          ) : (
            <div
              ref={listboxRef}
              id={listboxId}
              role="listbox"
              aria-label="Widgets"
              aria-disabled={limitReached || undefined}
              className="fc-scroll grid min-h-0 flex-1 grid-cols-1 content-start gap-2.5 overflow-y-auto bg-surface-1 p-3 sm:grid-cols-2"
            >
              {filtered.map((item, idx) => {
                const isSelected = idx === clampedIndex
                const Icon = ITEM_ICON[item.id] ?? SquaresFour
                const previewWidget = previewWidgets.get(item.id)
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      if (el) optionRefs.current.set(item.id, el)
                      else optionRefs.current.delete(item.id)
                    }}
                    id={`${listboxId}-${item.id}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={limitReached || undefined}
                    aria-describedby={limitReached ? limitId : undefined}
                    tabIndex={isSelected ? 0 : -1}
                    onFocus={() => setActiveIndex(idx)}
                    onClick={() => insertItem(item)}
                    onKeyDown={(e) => handleOptionKeyDown(idx, e)}
                    className={cx(
                      'flex min-w-0 flex-col gap-2 rounded-[12px] border bg-surface-2 p-2 text-left transition-colors',
                      'focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none',
                      limitReached
                        ? 'cursor-not-allowed border-line opacity-55'
                        : isSelected
                          ? 'border-[var(--fc-accent-line)] bg-surface-3 ring-1 ring-[var(--fc-accent-line)]'
                          : 'border-line hover:border-line-strong hover:bg-surface-3',
                    )}
                  >
                    {previewWidget && (
                      <AddPoster item={item} widget={previewWidget} tokens={tokens} />
                    )}
                    <div className="flex min-w-0 items-center justify-between gap-2 px-0.5">
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-semibold text-text">
                          {item.name}
                        </div>
                        <div className="truncate text-[12px] text-text-2">{item.subtitle}</div>
                      </div>
                      <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-control border border-line bg-surface-1 text-icon">
                        <Icon size={15} aria-hidden="true" />
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
