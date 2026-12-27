import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { MotionConfigContext, motion, useReducedMotion } from 'motion/react'
import { Camera, Trash, UploadSimple, Warning } from '@phosphor-icons/react'
import {
  TIP_IMAGE_TYPES,
  describeError,
  tipBrandApi,
  tipImageProblem,
  type TipBrand,
  type TipImageKind,
} from '@ferrocast/api'
import {
  Button,
  Dialog,
  PopoverSurface,
  Skeleton,
  cx,
  safeViewportBounds,
  toast,
} from '@ferrocast/ui'
import { useClient } from '../../lib/hooks'
import {
  boxToSourceRect,
  clampCropBox,
  cornerPoint,
  cropAspect,
  fitImageRect,
  initialCropBox,
  moveCropBox,
  outputSize,
  rescaleCropBox,
  resizeCropBoxFromCorner,
  scaleCropBoxAroundCenter,
  type Corner,
  type Point,
  type Rect,
  type Size,
} from '../../lib/crop'

export interface ImageEditProps {
  kind: TipImageKind
  /** Current image URL, or null when none is set. */
  url: string | null
  brand: TipBrand
  onSaved: (b: TipBrand) => void
  /** Not Pro: the button shows but opens nothing (or triggers `onLockedClick` when given). */
  locked?: boolean
  onLockedClick?: (() => void) | undefined
  className?: string
}

type SaveProblem = { message: string; hint: string | null }

interface GestureEventLike extends UIEvent {
  scale: number
  clientX: number
  clientY: number
}

const EASE_OUT = [0.22, 1, 0.36, 1] as const
const KEY_MOVE_STEP = 4
const KEY_MOVE_FAST_STEP = 20
const KEY_SCALE_STEP = 1.12

function useMotionReduced(): boolean {
  const osReduce = useReducedMotion()
  const config = useContext(MotionConfigContext)
  return config.reducedMotion === 'always' || Boolean(osReduce)
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Failed to encode cropped image.'))
      },
      type,
      quality,
    )
  })
}

function canvasHasTransparency(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): boolean {
  try {
    const { data } = ctx.getImageData(0, 0, width, height)
    for (let i = 3; i < data.length; i += 4) {
      if ((data[i] ?? 255) < 255) return true
    }
    return false
  } catch {
    return false
  }
}

async function encodeCropCanvas(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  kind: TipImageKind,
  sourceType: string,
): Promise<File> {
  let blob = await canvasToBlob(canvas, 'image/webp', 0.92)
  if (blob.type !== 'image/webp') {
    const keepPng =
      kind === 'avatar' &&
      sourceType === 'image/png' &&
      canvasHasTransparency(ctx, canvas.width, canvas.height)
    if (keepPng) {
      if (blob.type !== 'image/png') {
        blob = await canvasToBlob(canvas, 'image/png')
      }
    } else {
      blob = await canvasToBlob(canvas, 'image/jpeg', 0.92)
    }
  }
  const mime =
    blob.type === 'image/png'
      ? 'image/png'
      : blob.type === 'image/jpeg'
        ? 'image/jpeg'
        : 'image/webp'
  const ext = mime === 'image/png' ? 'png' : mime === 'image/jpeg' ? 'jpg' : 'webp'
  return new File([blob], `${kind}.${ext}`, { type: mime })
}

/** Avatar: a round camera button for the photo corner. Banner: a glass "Change banner" pill. */
export function ImageEditButton({
  kind,
  url,
  brand,
  onSaved,
  locked = false,
  onLockedClick,
  className,
}: ImageEditProps) {
  const client = useClient()
  const reduce = useMotionReduced()
  const menuId = useId()
  const btnRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const mountedRef = useRef(true)

  const [menuOpen, setMenuOpen] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [cropFile, setCropFile] = useState<File | null>(null)
  const [objectUrl, setObjectUrl] = useState<string | null>(null)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // The picture's shape, read before the crop window opens so the window
  // appears at its final size instead of opening tall and then shrinking.
  // `false` = not known (it opens anyway after a short wait or on an error).
  const [cropAspect, setCropAspect] = useState<number | false | null>(null)

  useEffect(() => {
    setCropAspect(null)
    if (!cropFile) {
      setObjectUrl(null)
      return
    }
    const nextUrl = URL.createObjectURL(cropFile)
    setObjectUrl(nextUrl)
    let settled = false
    const settle = (a: number | false) => {
      if (settled) return
      settled = true
      setCropAspect(a)
    }
    const probe = new Image()
    probe.onload = () =>
      settle(
        probe.naturalWidth > 0 && probe.naturalHeight > 0
          ? probe.naturalWidth / probe.naturalHeight
          : false,
      )
    probe.onerror = () => settle(false)
    probe.src = nextUrl
    const fallback = window.setTimeout(() => settle(false), 400)
    return () => {
      settled = true
      window.clearTimeout(fallback)
      probe.onload = null
      probe.onerror = null
      URL.revokeObjectURL(nextUrl)
    }
  }, [cropFile])

  useEffect(() => {
    if ((locked || !url) && menuOpen) setMenuOpen(false)
  }, [locked, url, menuOpen])

  const hasImage = Boolean(url)
  const isDisabled = removing || (locked && !onLockedClick)

  const handleButtonClick = () => {
    if (removing) return
    if (locked) {
      onLockedClick?.()
      return
    }
    if (!hasImage) {
      inputRef.current?.click()
      return
    }
    setMenuOpen((prev) => !prev)
  }

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || locked) return
    const problem = tipImageProblem(kind, file)
    if (problem) {
      setMenuOpen(false)
      toast({ tone: 'error', message: problem })
      return
    }
    setMenuOpen(false)
    btnRef.current?.focus({ preventScroll: true })
    setCropFile(file)
  }

  const handleUploadNew = () => {
    setMenuOpen(false)
    btnRef.current?.focus({ preventScroll: true })
    inputRef.current?.click()
  }

  const handleRemove = async () => {
    setMenuOpen(false)
    btnRef.current?.focus({ preventScroll: true })
    setRemoving(true)
    try {
      await tipBrandApi(client).deleteImage(kind)
      // Read the brand back rather than patching our copy: another save (the other picture,
      // colours) may have finished meanwhile, and an old copy would undo it on screen.
      const fresh = await tipBrandApi(client)
        .brand()
        .catch(() => ({
          ...brand,
          [kind === 'avatar' ? 'avatar_url' : 'banner_url']: null,
          changes: [],
        }))
      if (!mountedRef.current) return
      onSaved(fresh)
    } catch (err) {
      if (!mountedRef.current) return
      const d = describeError(err)
      toast({ tone: 'error', message: d.message, hint: d.hint })
    } finally {
      if (mountedRef.current) setRemoving(false)
    }
  }

  const closeCrop = useCallback(() => {
    setCropFile(null)
  }, [])

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={kind === 'avatar' ? (hasImage ? 'Change photo' : 'Upload photo') : undefined}
        aria-disabled={isDisabled || undefined}
        aria-busy={removing || undefined}
        aria-haspopup={hasImage && !locked ? 'menu' : undefined}
        aria-expanded={hasImage && !locked ? menuOpen : undefined}
        aria-controls={hasImage && !locked && menuOpen ? menuId : undefined}
        onClick={handleButtonClick}
        className={cx(
          'inline-flex shrink-0 items-center justify-center rounded-full border border-white/18 bg-[rgb(10_11_13/0.74)] text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_2px_10px_rgb(0_0_0/0.3)] backdrop-blur-md select-none',
          '[@media(prefers-reduced-transparency:reduce)]:bg-[rgb(10_11_13)] [@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none',
          'transition-[background-color,transform,opacity] duration-150 ease-out',
          'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
          kind === 'avatar'
            ? 'size-11'
            : 'h-11 gap-2 px-4 text-[14.5px] font-semibold whitespace-nowrap',
          isDisabled
            ? 'cursor-not-allowed opacity-65'
            : locked
              ? 'fc-press cursor-pointer opacity-75 hover:opacity-95'
              : 'fc-press cursor-pointer hover:bg-[rgb(10_11_13/0.88)]',
          className,
        )}
      >
        {removing ? (
          <span className="fc-busy" aria-hidden="true" />
        ) : (
          <Camera size={kind === 'avatar' ? 19 : 17} weight="fill" aria-hidden="true" />
        )}
        {kind === 'banner' && <span>Change banner</span>}
      </button>

      <input
        ref={inputRef}
        type="file"
        hidden
        data-testid={`file-${kind}`}
        accept={TIP_IMAGE_TYPES.join(',')}
        onChange={handleFileChange}
      />

      <div className="contents" onClick={(e) => e.stopPropagation()}>
        <ImageEditMenu
          open={menuOpen && hasImage && !locked}
          menuId={menuId}
          kind={kind}
          reduce={reduce}
          anchorRef={btnRef}
          onClose={(restoreFocus) => {
            setMenuOpen(false)
            if (restoreFocus) btnRef.current?.focus({ preventScroll: true })
          }}
          onUploadNew={handleUploadNew}
          onRemove={() => void handleRemove()}
        />

        <CropDialog
          open={cropFile !== null && cropAspect !== null}
          kind={kind}
          sourceFile={cropFile}
          objectUrl={objectUrl}
          initialAspect={cropAspect || null}
          reduce={reduce}
          onClose={closeCrop}
          onSaved={(nextBrand) => {
            onSaved(nextBrand)
            toast({
              tone: 'ok',
              message: kind === 'avatar' ? 'Photo saved.' : 'Banner saved.',
            })
            closeCrop()
          }}
        />
      </div>
    </>
  )
}

function ImageEditMenu({
  open,
  menuId,
  kind,
  reduce,
  anchorRef,
  onClose,
  onUploadNew,
  onRemove,
}: {
  open: boolean
  menuId: string
  kind: TipImageKind
  reduce: boolean
  anchorRef: React.RefObject<HTMLButtonElement | null>
  onClose: (restoreFocus: boolean) => void
  onUploadNew: () => void
  onRemove: () => void
}) {
  const listRef = useRef<HTMLUListElement>(null)
  const align = kind === 'banner' ? 'end' : 'start'

  // Compute the corner origin nearest to the button before the first paint.
  const rect = open ? anchorRef.current?.getBoundingClientRect() : undefined
  const bounds = open && typeof document !== 'undefined' ? safeViewportBounds(8) : undefined
  const openAbove =
    rect && bounds
      ? bounds.bottom - rect.bottom < 110 && rect.top - bounds.top > bounds.bottom - rect.bottom
      : false
  const openFromRight = align === 'end' || (rect && bounds ? rect.left + 190 > bounds.right : false)
  const origin = `${openFromRight ? '100%' : '0%'} ${openAbove ? '100%' : '0%'}`

  const onMenuKeyDown = (e: ReactKeyboardEvent<HTMLUListElement>) => {
    const buttons = Array.from(
      listRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
    )
    if (buttons.length === 0) return
    const idx = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      buttons[(idx + 1) % buttons.length]?.focus()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      buttons[(idx - 1 + buttons.length) % buttons.length]?.focus()
    } else if (e.key === 'Home') {
      e.preventDefault()
      buttons[0]?.focus()
    } else if (e.key === 'End') {
      e.preventDefault()
      buttons[buttons.length - 1]?.focus()
    }
  }

  return (
    <PopoverSurface
      open={open}
      onClose={(reason) => {
        const restore =
          reason === 'escape' ||
          reason === 'tab' ||
          ((reason === 'scroll' || reason === 'resize') &&
            Boolean(listRef.current?.contains(document.activeElement)))
        onClose(restore)
      }}
      anchorRef={anchorRef}
      placement="bottom"
      align={align}
      gap={6}
      edgePadding={8}
      closeOnTab
      focusOnOpen="first"
      className="z-[80] animate-none! overflow-visible border-0 bg-transparent p-0 shadow-none"
    >
      <motion.ul
        ref={listRef}
        id={menuId}
        role="menu"
        aria-label={kind === 'avatar' ? 'Photo options' : 'Banner options'}
        onKeyDown={onMenuKeyDown}
        initial={reduce ? false : { opacity: 0, scale: 0.86 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: reduce ? 0 : 0.18, ease: EASE_OUT }}
        style={{ transformOrigin: origin }}
        className="min-w-44 max-w-[calc(100vw-16px)] rounded-[12px] border border-line-strong bg-surface-1 p-1 shadow-pop"
      >
        <li role="none">
          <button
            type="button"
            role="menuitem"
            onClick={onUploadNew}
            className="group flex min-h-10 w-full items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left text-[15px] font-semibold text-text enabled:hover:bg-pick enabled:hover:text-on-pick focus-visible:bg-pick focus-visible:text-on-pick focus-visible:outline-none"
          >
            <UploadSimple
              size={16}
              aria-hidden="true"
              className="shrink-0 text-icon group-hover:text-inherit group-focus-visible:text-inherit"
            />
            <span>Upload new</span>
          </button>
        </li>
        <li role="none">
          <button
            type="button"
            role="menuitem"
            onClick={onRemove}
            className="group flex min-h-10 w-full items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left text-[15px] font-semibold text-danger enabled:hover:bg-danger-fill enabled:hover:text-white focus-visible:bg-danger-fill focus-visible:text-white focus-visible:outline-none"
          >
            <Trash
              size={16}
              aria-hidden="true"
              className="shrink-0 text-danger group-hover:text-inherit group-focus-visible:text-inherit"
            />
            <span>Remove</span>
          </button>
        </li>
      </motion.ul>
    </PopoverSurface>
  )
}

type DragState =
  | { mode: 'idle' }
  | { mode: 'move'; pointerId: number; last: Point }
  | { mode: 'resize'; pointerId: number; corner: Corner; startBox: Rect; grabOffset: Point }
  | { mode: 'pinch' }

interface StageMetrics {
  width: number
  height: number
  padLeft: number
  padTop: number
}

const CORNER_SPECS: ReadonlyArray<{
  corner: Corner
  cursor: string
  offsetX: number
  offsetY: number
  hBar: string
  vBar: string
}> = [
  {
    corner: 'nw',
    cursor: 'cursor-nwse-resize',
    offsetX: -14,
    offsetY: -14,
    hBar: 'left-[13px] top-[13px] h-[3px] w-[18px]',
    vBar: 'left-[13px] top-[13px] h-[18px] w-[3px]',
  },
  {
    corner: 'ne',
    cursor: 'cursor-nesw-resize',
    offsetX: -30,
    offsetY: -14,
    hBar: 'right-[13px] top-[13px] h-[3px] w-[18px]',
    vBar: 'right-[13px] top-[13px] h-[18px] w-[3px]',
  },
  {
    corner: 'sw',
    cursor: 'cursor-nesw-resize',
    offsetX: -14,
    offsetY: -30,
    hBar: 'left-[13px] bottom-[13px] h-[3px] w-[18px]',
    vBar: 'left-[13px] bottom-[13px] h-[18px] w-[3px]',
  },
  {
    corner: 'se',
    cursor: 'cursor-nwse-resize',
    offsetX: -30,
    offsetY: -30,
    hBar: 'right-[13px] bottom-[13px] h-[3px] w-[18px]',
    vBar: 'right-[13px] bottom-[13px] h-[18px] w-[3px]',
  },
]

function setHBarTransform(el: HTMLDivElement | null, x: number, y: number, w: number) {
  if (el) el.style.transform = `translate3d(${x}px, ${y}px, 0) scaleX(${w})`
}

function setVBarTransform(el: HTMLDivElement | null, x: number, y: number, h: number) {
  if (el) el.style.transform = `translate3d(${x}px, ${y}px, 0) scaleY(${h})`
}

function CropDialog({
  open,
  kind,
  sourceFile,
  objectUrl,
  initialAspect,
  reduce,
  onClose,
  onSaved,
}: {
  open: boolean
  kind: TipImageKind
  sourceFile: File | null
  objectUrl: string | null
  initialAspect: number | null
  reduce: boolean
  onClose: () => void
  onSaved: (b: TipBrand) => void
}) {
  const client = useClient()
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const imgElRef = useRef<HTMLImageElement>(null)
  const cropBoxElRef = useRef<HTMLDivElement>(null)
  const scrimPathRef = useRef<SVGPathElement>(null)
  const circleHaloRef = useRef<SVGCircleElement>(null)
  const circleRef = useRef<SVGCircleElement>(null)

  const edgeTopRef = useRef<HTMLDivElement>(null)
  const edgeBottomRef = useRef<HTMLDivElement>(null)
  const edgeLeftRef = useRef<HTMLDivElement>(null)
  const edgeRightRef = useRef<HTMLDivElement>(null)
  const focusTopRef = useRef<HTMLDivElement>(null)
  const focusBottomRef = useRef<HTMLDivElement>(null)
  const focusLeftRef = useRef<HTMLDivElement>(null)
  const focusRightRef = useRef<HTMLDivElement>(null)
  const gridV1Ref = useRef<HTMLDivElement>(null)
  const gridV2Ref = useRef<HTMLDivElement>(null)
  const gridH1Ref = useRef<HTMLDivElement>(null)
  const gridH2Ref = useRef<HTMLDivElement>(null)
  const handleRefs = useRef<Record<Corner, HTMLDivElement | null>>({
    nw: null,
    ne: null,
    sw: null,
    se: null,
  })

  const imgSizeRef = useRef<Size | null>(null)
  // The stage takes the picture's shape, so a wide banner isn't a thin strip
  // in a tall empty box on narrow windows.
  const [imgAspect, setImgAspect] = useState<number | null>(null)
  const canvasSizeRef = useRef<Size>({ width: 0, height: 0 })
  const canvasRectRef = useRef<DOMRect | null>(null)
  const stageMetricsRef = useRef<StageMetrics>({ width: 0, height: 0, padLeft: 0, padTop: 0 })
  const boundsRef = useRef<Rect | null>(null)
  const boxRef = useRef<Rect>({ x: 0, y: 0, width: 0, height: 0 })
  const initializedRef = useRef(false)
  const pointersRef = useRef<Map<number, Point>>(new Map())
  const dragRef = useRef<DragState>({ mode: 'idle' })
  const gestureLastScaleRef = useRef(1)
  const rafRef = useRef(0)
  const sessionRef = useRef(0)

  const [ready, setReady] = useState(false)
  const [decodeError, setDecodeError] = useState(false)
  const [saving, setSaving] = useState(false)
  // Native wheel/gesture listeners attach once; they read this ref so saving locks edits.
  const savingRef = useRef(false)
  savingRef.current = saving
  const [saveError, setSaveError] = useState<SaveProblem | null>(null)

  const aspect = cropAspect(kind)

  const cancelAnimation = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
    }
  }, [])

  const applyBoxNow = useCallback(() => {
    const { x, y, width: w, height: h } = boxRef.current
    if (w <= 0 || h <= 0) return

    const boxEl = cropBoxElRef.current
    if (boxEl) {
      boxEl.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${w / 100}, ${h / 100})`
    }

    const m = stageMetricsRef.current
    if (scrimPathRef.current && m.width > 0 && m.height > 0) {
      const sx = x + m.padLeft
      const sy = y + m.padTop
      scrimPathRef.current.setAttribute(
        'd',
        `M0 0 H${m.width} V${m.height} H0 Z M${sx} ${sy} H${sx + w} V${sy + h} H${sx} Z`,
      )
    }

    setHBarTransform(edgeTopRef.current, x, y, w)
    setHBarTransform(edgeBottomRef.current, x, y + h - 1.5, w)
    setVBarTransform(edgeLeftRef.current, x, y, h)
    setVBarTransform(edgeRightRef.current, x + w - 1.5, y, h)

    setHBarTransform(focusTopRef.current, x - 2, y - 2, w + 4)
    setHBarTransform(focusBottomRef.current, x - 2, y + h, w + 4)
    setVBarTransform(focusLeftRef.current, x - 2, y - 2, h + 4)
    setVBarTransform(focusRightRef.current, x + w, y - 2, h + 4)

    setVBarTransform(gridV1Ref.current, x + w / 3, y, h)
    setVBarTransform(gridV2Ref.current, x + (2 * w) / 3, y, h)
    setHBarTransform(gridH1Ref.current, x, y + h / 3, w)
    setHBarTransform(gridH2Ref.current, x, y + (2 * h) / 3, w)

    for (const spec of CORNER_SPECS) {
      const handleEl = handleRefs.current[spec.corner]
      if (!handleEl) continue
      const pt = cornerPoint(boxRef.current, spec.corner)
      handleEl.style.transform = `translate3d(${pt.x + spec.offsetX}px, ${pt.y + spec.offsetY}px, 0)`
    }

    if (kind === 'avatar') {
      const cx = x + w / 2
      const cy = y + h / 2
      const r = Math.max(0, w / 2 - 0.75)
      for (const circleEl of [circleHaloRef.current, circleRef.current]) {
        if (!circleEl) continue
        circleEl.setAttribute('cx', `${cx}`)
        circleEl.setAttribute('cy', `${cy}`)
        circleEl.setAttribute('r', `${r}`)
      }
    }
  }, [kind])

  const scheduleApply = useCallback(() => {
    if (rafRef.current) return
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0
      applyBoxNow()
    })
  }, [applyBoxNow])

  const syncStageMetrics = useCallback(() => {
    const stageEl = stageRef.current
    const canvasEl = canvasRef.current
    if (!stageEl || !canvasEl) return

    const stageRect = stageEl.getBoundingClientRect()
    const canvasRect = canvasEl.getBoundingClientRect()
    if (canvasRect.width <= 0 || canvasRect.height <= 0) return

    canvasRectRef.current = canvasRect
    stageMetricsRef.current = {
      width: stageRect.width,
      height: stageRect.height,
      padLeft: canvasRect.left - stageRect.left,
      padTop: canvasRect.top - stageRect.top,
    }

    const nextCanvas: Size = { width: canvasRect.width, height: canvasRect.height }
    const prevCanvas = canvasSizeRef.current
    const imgSize = imgSizeRef.current
    if (!imgSize) return

    const nextBounds = fitImageRect(imgSize, nextCanvas)

    if (!initializedRef.current) {
      canvasSizeRef.current = nextCanvas
      boundsRef.current = nextBounds
      boxRef.current = initialCropBox(nextBounds, aspect)
      initializedRef.current = true
      applyBoxNow()
      setReady(true)
      return
    }

    if (
      Math.abs(prevCanvas.width - nextCanvas.width) > 0.5 ||
      Math.abs(prevCanvas.height - nextCanvas.height) > 0.5
    ) {
      const prevBounds = boundsRef.current
      canvasSizeRef.current = nextCanvas
      boundsRef.current = nextBounds
      boxRef.current = prevBounds
        ? rescaleCropBox(boxRef.current, prevBounds, nextBounds, aspect)
        : initialCropBox(nextBounds, aspect)
      applyBoxNow()
    } else {
      applyBoxNow()
    }
  }, [aspect, applyBoxNow])

  // Apply initial transforms as soon as the ready overlay mounts.
  useLayoutEffect(() => {
    if (ready && initializedRef.current) applyBoxNow()
  }, [ready, applyBoxNow])

  // Reset synchronously during commit before any blob image load/error callback can run.
  useLayoutEffect(() => {
    sessionRef.current += 1
    cancelAnimation()
    pointersRef.current.clear()
    dragRef.current = { mode: 'idle' }
    gestureLastScaleRef.current = 1
    imgSizeRef.current = null
    setImgAspect(null)
    canvasSizeRef.current = { width: 0, height: 0 }
    canvasRectRef.current = null
    stageMetricsRef.current = { width: 0, height: 0, padLeft: 0, padTop: 0 }
    boundsRef.current = null
    boxRef.current = { x: 0, y: 0, width: 0, height: 0 }
    initializedRef.current = false
    setReady(false)
    setDecodeError(false)
    setSaving(false)
    setSaveError(null)
    if (stageRef.current) delete stageRef.current.dataset.interacting
    return () => {
      cancelAnimation()
    }
  }, [open, objectUrl, cancelAnimation])

  // Observe stage dimensions and attach non-passive wheel + Safari gesture listeners.
  useLayoutEffect(() => {
    if (!open || decodeError) return
    const stageEl = stageRef.current
    const canvasEl = canvasRef.current
    if (!stageEl || !canvasEl) return

    // Pick up synchronous image loads (e.g. cached blob URLs).
    const imgEl = imgElRef.current
    if (imgEl && imgEl.complete && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0) {
      imgSizeRef.current = { width: imgEl.naturalWidth, height: imgEl.naturalHeight }
      setImgAspect(imgEl.naturalWidth / imgEl.naturalHeight)
    }

    syncStageMetrics()
    const rafInit = requestAnimationFrame(syncStageMetrics)

    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(syncStageMetrics) : null
    ro?.observe(canvasEl)
    ro?.observe(stageEl)
    window.addEventListener('resize', syncStageMetrics)

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      if (savingRef.current || !initializedRef.current || !boundsRef.current) return
      const raw = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 320 : e.deltaY
      if (!Number.isFinite(raw) || raw === 0) return
      const sensitivity = e.ctrlKey ? 0.01 : 0.0022
      const factor = Math.min(2, Math.max(0.5, Math.exp(-raw * sensitivity)))
      boxRef.current = scaleCropBoxAroundCenter(boxRef.current, factor, boundsRef.current, aspect)
      scheduleApply()
    }

    const onGestureStart = (e: Event) => {
      e.preventDefault()
      const ge = e as GestureEventLike
      gestureLastScaleRef.current = Number.isFinite(ge.scale) && ge.scale > 0 ? ge.scale : 1
      if (initializedRef.current && boundsRef.current) {
        boxRef.current = clampCropBox(boxRef.current, boundsRef.current, aspect)
      }
    }

    const onGestureChange = (e: Event) => {
      e.preventDefault()
      if (savingRef.current || !initializedRef.current || !boundsRef.current) return
      const ge = e as GestureEventLike
      const nextScale = Number.isFinite(ge.scale) && ge.scale > 0 ? ge.scale : 1
      const prevScale = gestureLastScaleRef.current > 0 ? gestureLastScaleRef.current : 1
      gestureLastScaleRef.current = nextScale
      const factor = nextScale / prevScale
      boxRef.current = scaleCropBoxAroundCenter(boxRef.current, factor, boundsRef.current, aspect)
      scheduleApply()
    }

    const onGestureEnd = (e: Event) => {
      e.preventDefault()
      gestureLastScaleRef.current = 1
    }

    stageEl.addEventListener('wheel', onWheel, { passive: false })
    stageEl.addEventListener('gesturestart', onGestureStart, { passive: false })
    stageEl.addEventListener('gesturechange', onGestureChange, { passive: false })
    stageEl.addEventListener('gestureend', onGestureEnd, { passive: false })

    return () => {
      cancelAnimationFrame(rafInit)
      ro?.disconnect()
      window.removeEventListener('resize', syncStageMetrics)
      stageEl.removeEventListener('wheel', onWheel)
      stageEl.removeEventListener('gesturestart', onGestureStart)
      stageEl.removeEventListener('gesturechange', onGestureChange)
      stageEl.removeEventListener('gestureend', onGestureEnd)
    }
  }, [open, decodeError, objectUrl, aspect, syncStageMetrics, scheduleApply])

  const handleImgLoad = () => {
    const imgEl = imgElRef.current
    if (!imgEl || imgEl.naturalWidth <= 0 || imgEl.naturalHeight <= 0) {
      setDecodeError(true)
      return
    }
    imgSizeRef.current = { width: imgEl.naturalWidth, height: imgEl.naturalHeight }
    setImgAspect(imgEl.naturalWidth / imgEl.naturalHeight)
    syncStageMetrics()
  }

  const handleImgError = () => {
    setReady(false)
    setDecodeError(true)
  }

  const toCanvasPoint = (clientX: number, clientY: number): Point | null => {
    const rect = canvasRectRef.current ?? canvasRef.current?.getBoundingClientRect() ?? null
    if (!rect) return null
    canvasRectRef.current = rect
    return { x: clientX - rect.left, y: clientY - rect.top }
  }

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!ready || saving || !boundsRef.current) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const stageEl = stageRef.current
    const canvasEl = canvasRef.current
    if (!stageEl || !canvasEl) return

    const cr = canvasEl.getBoundingClientRect()
    canvasRectRef.current = cr
    const pt: Point = { x: e.clientX - cr.left, y: e.clientY - cr.top }

    try {
      stageEl.setPointerCapture(e.pointerId)
    } catch {
      // Synthetic pointer events in tests may not map to an active browser pointer.
    }

    pointersRef.current.set(e.pointerId, pt)

    if (pointersRef.current.size >= 2) {
      dragRef.current = { mode: 'pinch' }
      stageEl.dataset.interacting = 'true'
      return
    }

    const target = e.target as HTMLElement | null
    const handleAttr = target?.closest<HTMLElement>('[data-handle]')?.dataset.handle as
      Corner | undefined
    if (handleAttr) {
      const c = cornerPoint(boxRef.current, handleAttr)
      dragRef.current = {
        mode: 'resize',
        pointerId: e.pointerId,
        corner: handleAttr,
        startBox: boxRef.current,
        grabOffset: { x: c.x - pt.x, y: c.y - pt.y },
      }
      stageEl.dataset.interacting = 'true'
      cropBoxElRef.current?.focus({ preventScroll: true })
      return
    }

    const b = boxRef.current
    const insideBox =
      Boolean(target?.closest('[data-crop-box]')) ||
      (pt.x >= b.x && pt.x <= b.x + b.width && pt.y >= b.y && pt.y <= b.y + b.height)
    if (insideBox) {
      dragRef.current = { mode: 'move', pointerId: e.pointerId, last: pt }
      stageEl.dataset.interacting = 'true'
      cropBoxElRef.current?.focus({ preventScroll: true })
      return
    }

    dragRef.current = { mode: 'idle' }
  }

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!ready || saving || !boundsRef.current) return
    if (!pointersRef.current.has(e.pointerId)) return
    const pt = toCanvasPoint(e.clientX, e.clientY)
    if (!pt) return

    if (pointersRef.current.size >= 2) {
      const entries = Array.from(pointersRef.current.entries())
      const first = entries[0]
      const second = entries[1]
      if (!first || !second) return
      const [idA, prevA] = first
      const [idB, prevB] = second
      pointersRef.current.set(e.pointerId, pt)
      if (e.pointerId !== idA && e.pointerId !== idB) return

      const curA = e.pointerId === idA ? pt : prevA
      const curB = e.pointerId === idB ? pt : prevB
      const prevDist = Math.hypot(prevB.x - prevA.x, prevB.y - prevA.y)
      const curDist = Math.hypot(curB.x - curA.x, curB.y - curA.y)
      const factor = prevDist > 4 && curDist > 4 ? curDist / prevDist : 1
      const prevMid = { x: (prevA.x + prevB.x) / 2, y: (prevA.y + prevB.y) / 2 }
      const curMid = { x: (curA.x + curB.x) / 2, y: (curA.y + curB.y) / 2 }

      const scaled = scaleCropBoxAroundCenter(boxRef.current, factor, boundsRef.current, aspect)
      boxRef.current = moveCropBox(
        scaled,
        { x: curMid.x - prevMid.x, y: curMid.y - prevMid.y },
        boundsRef.current,
        aspect,
      )
      scheduleApply()
      return
    }

    pointersRef.current.set(e.pointerId, pt)
    const drag = dragRef.current
    if (drag.mode === 'move' && drag.pointerId === e.pointerId) {
      const dx = pt.x - drag.last.x
      const dy = pt.y - drag.last.y
      drag.last = pt
      boxRef.current = moveCropBox(boxRef.current, { x: dx, y: dy }, boundsRef.current, aspect)
      scheduleApply()
    } else if (drag.mode === 'resize' && drag.pointerId === e.pointerId) {
      const targetCorner = { x: pt.x + drag.grabOffset.x, y: pt.y + drag.grabOffset.y }
      boxRef.current = resizeCropBoxFromCorner(
        drag.startBox,
        drag.corner,
        targetCorner,
        boundsRef.current,
        aspect,
      )
      scheduleApply()
    }
  }

  const handlePointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const stageEl = stageRef.current
    if (!pointersRef.current.has(e.pointerId)) return
    pointersRef.current.delete(e.pointerId)

    if (stageEl) {
      try {
        if (stageEl.hasPointerCapture(e.pointerId)) stageEl.releasePointerCapture(e.pointerId)
      } catch {
        // Ignore if capture was already released.
      }
      if (pointersRef.current.size === 0) {
        dragRef.current = { mode: 'idle' }
        delete stageEl.dataset.interacting
      } else if (dragRef.current.mode === 'pinch') {
        dragRef.current = { mode: 'idle' }
      }
    }
  }

  const handleBoxKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!ready || saving || !boundsRef.current) return
    const step = e.shiftKey ? KEY_MOVE_FAST_STEP : KEY_MOVE_STEP
    let delta: Point | null = null
    if (e.key === 'ArrowLeft') delta = { x: -step, y: 0 }
    else if (e.key === 'ArrowRight') delta = { x: step, y: 0 }
    else if (e.key === 'ArrowUp') delta = { x: 0, y: -step }
    else if (e.key === 'ArrowDown') delta = { x: 0, y: step }

    if (delta) {
      e.preventDefault()
      boxRef.current = moveCropBox(boxRef.current, delta, boundsRef.current, aspect)
      scheduleApply()
      return
    }

    if (e.key === '+' || e.key === '=') {
      e.preventDefault()
      boxRef.current = scaleCropBoxAroundCenter(
        boxRef.current,
        KEY_SCALE_STEP,
        boundsRef.current,
        aspect,
      )
      scheduleApply()
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault()
      boxRef.current = scaleCropBoxAroundCenter(
        boxRef.current,
        1 / KEY_SCALE_STEP,
        boundsRef.current,
        aspect,
      )
      scheduleApply()
    }
  }

  const handleSave = async () => {
    const imgEl = imgElRef.current
    const imgSize = imgSizeRef.current
    const bounds = boundsRef.current
    if (!sourceFile || !imgEl || !imgSize || !bounds || !ready || saving) return

    cancelAnimation()
    pointersRef.current.clear()
    dragRef.current = { mode: 'idle' }
    if (stageRef.current) delete stageRef.current.dataset.interacting
    boxRef.current = clampCropBox(boxRef.current, bounds, aspect)
    applyBoxNow()

    const rect = boxToSourceRect(boxRef.current, bounds, imgSize, aspect)
    const out = outputSize(kind, rect)

    setSaveError(null)
    setSaving(true)
    const activeSession = sessionRef.current

    try {
      const canvas = document.createElement('canvas')
      canvas.width = out.width
      canvas.height = out.height
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas 2D context unavailable.')
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(imgEl, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, out.width, out.height)

      const encoded = await encodeCropCanvas(canvas, ctx, kind, sourceFile.type)
      const problem = tipImageProblem(kind, encoded)
      if (problem) {
        if (sessionRef.current === activeSession) {
          setSaveError({ message: problem, hint: null })
        }
        return
      }

      const result = await tipBrandApi(client).uploadImage(kind, encoded)
      if (sessionRef.current !== activeSession) return
      onSaved(result)
    } catch (err) {
      if (sessionRef.current !== activeSession) return
      setSaveError(describeError(err))
    } finally {
      if (sessionRef.current === activeSession) {
        setSaving(false)
      }
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!saving) onClose()
      }}
      title={kind === 'avatar' ? 'Crop photo' : 'Crop banner'}
      size="md"
      flush
      panelClassName="sm:max-w-[min(960px,94vw)]!"
      footer={
        decodeError ? (
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        ) : (
          <>
            <Button variant="ghost" disabled={saving} onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              busy={saving}
              disabled={!ready}
              onClick={() => void handleSave()}
            >
              Save
            </Button>
          </>
        )
      }
    >
      {decodeError ? (
        <div
          role="alert"
          className="mx-4 my-4 flex items-start gap-2.5 rounded-control border border-danger/35 bg-danger-soft px-3.5 py-3 text-[15px] leading-snug text-danger sm:mx-6"
        >
          <Warning size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="font-semibold">
            This image can&apos;t be opened. Use PNG, JPEG or WebP.
          </span>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div
            className={cx(
              'flex min-h-0 shrink flex-col px-0 pt-1 [container-type:inline-size] sm:px-6',
              saveError ? 'pb-0 sm:pb-3' : 'pb-0 sm:pb-5',
            )}
          >
            <div
              ref={stageRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              onLostPointerCapture={handlePointerEnd}
              style={
                (imgAspect ?? initialAspect)
                  ? {
                      height: `min(68dvh, 620px, max(240px, calc(100cqw / ${imgAspect ?? initialAspect})))`,
                    }
                  : undefined
              }
              className="group/stage relative h-[min(68dvh,620px)] w-full shrink touch-none overflow-hidden bg-[#24272e] p-4 select-none sm:rounded-[12px] sm:p-5"
            >
              {!ready && <Skeleton className="absolute inset-0 rounded-none" />}
              {ready && (
                <svg
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-10 size-full"
                >
                  <path ref={scrimPathRef} fill="rgb(0 0 0 / 0.55)" fillRule="evenodd" />
                </svg>
              )}
              <div ref={canvasRef} className="relative h-full w-full">
                {objectUrl && (
                  <img
                    ref={imgElRef}
                    src={objectUrl}
                    alt=""
                    draggable={false}
                    onLoad={handleImgLoad}
                    onError={handleImgError}
                    className={cx(
                      'pointer-events-none block h-full w-full object-contain select-none',
                      ready ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                )}
                {ready && (
                  <>
                    <div
                      ref={cropBoxElRef}
                      tabIndex={0}
                      role="application"
                      aria-label="Crop area"
                      data-crop-box
                      onKeyDown={handleBoxKeyDown}
                      className={cx(
                        'peer absolute top-0 left-0 z-20 size-[100px] origin-top-left touch-none outline-none',
                        saving
                          ? 'cursor-default'
                          : 'cursor-grab group-data-[interacting=true]/stage:cursor-grabbing',
                      )}
                    />
                    {kind === 'avatar' && (
                      <svg
                        aria-hidden="true"
                        data-crop-circle-guide
                        className="pointer-events-none absolute inset-0 z-[25] size-full overflow-visible"
                      >
                        <circle
                          ref={circleHaloRef}
                          fill="none"
                          stroke="rgb(0 0 0 / 0.35)"
                          strokeWidth={2.5}
                        />
                        <circle
                          ref={circleRef}
                          fill="none"
                          stroke="rgb(255 255 255 / 0.78)"
                          strokeWidth={1.5}
                        />
                      </svg>
                    )}
                    <div
                      aria-hidden="true"
                      className={cx(
                        'pointer-events-none absolute inset-0 z-30 opacity-0 group-data-[interacting=true]/stage:opacity-100',
                        reduce ? 'transition-none' : 'transition-opacity duration-150',
                      )}
                    >
                      <div
                        ref={gridV1Ref}
                        className="absolute top-0 left-0 h-px w-px origin-top-left bg-white/35"
                      />
                      <div
                        ref={gridV2Ref}
                        className="absolute top-0 left-0 h-px w-px origin-top-left bg-white/35"
                      />
                      <div
                        ref={gridH1Ref}
                        className="absolute top-0 left-0 h-px w-px origin-top-left bg-white/35"
                      />
                      <div
                        ref={gridH2Ref}
                        className="absolute top-0 left-0 h-px w-px origin-top-left bg-white/35"
                      />
                    </div>
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 z-30 drop-shadow-[0_0_1px_rgb(0_0_0/0.75)]"
                    >
                      <div
                        ref={edgeTopRef}
                        className="absolute top-0 left-0 h-[1.5px] w-px origin-top-left bg-white/90"
                      />
                      <div
                        ref={edgeBottomRef}
                        className="absolute top-0 left-0 h-[1.5px] w-px origin-top-left bg-white/90"
                      />
                      <div
                        ref={edgeLeftRef}
                        className="absolute top-0 left-0 h-px w-[1.5px] origin-top-left bg-white/90"
                      />
                      <div
                        ref={edgeRightRef}
                        className="absolute top-0 left-0 h-px w-[1.5px] origin-top-left bg-white/90"
                      />
                    </div>
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 z-30 opacity-0 drop-shadow-[0_0_1px_rgb(0_0_0/0.85)] peer-focus-visible:opacity-100"
                    >
                      <div
                        ref={focusTopRef}
                        className="absolute top-0 left-0 h-[2px] w-px origin-top-left bg-[#ffa424]"
                      />
                      <div
                        ref={focusBottomRef}
                        className="absolute top-0 left-0 h-[2px] w-px origin-top-left bg-[#ffa424]"
                      />
                      <div
                        ref={focusLeftRef}
                        className="absolute top-0 left-0 h-px w-[2px] origin-top-left bg-[#ffa424]"
                      />
                      <div
                        ref={focusRightRef}
                        className="absolute top-0 left-0 h-px w-[2px] origin-top-left bg-[#ffa424]"
                      />
                    </div>
                    {CORNER_SPECS.map((spec) => (
                      <div
                        key={spec.corner}
                        ref={(el) => {
                          handleRefs.current[spec.corner] = el
                        }}
                        aria-hidden="true"
                        data-handle={spec.corner}
                        className={cx(
                          'absolute top-0 left-0 z-40 size-11 touch-none',
                          saving ? 'pointer-events-none cursor-default' : spec.cursor,
                        )}
                      >
                        <span className="pointer-events-none absolute inset-0 drop-shadow-[0_1px_2px_rgb(0_0_0/0.85)]">
                          <span className={cx('absolute rounded-[1px] bg-white', spec.hBar)} />
                          <span className={cx('absolute rounded-[1px] bg-white', spec.vBar)} />
                        </span>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </div>
          </div>

          {saveError && (
            <div
              role="alert"
              className="mx-4 my-3 flex shrink-0 gap-2 rounded-control border border-danger/35 bg-danger-soft px-3 py-2.5 text-[14.5px] leading-snug text-danger sm:mx-6 sm:mt-0 sm:mb-4"
            >
              <Warning size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                <span className="font-semibold">{saveError.message}</span>
                {saveError.hint && (
                  <span className="mt-0.5 block font-normal text-text-2">{saveError.hint}</span>
                )}
              </span>
            </div>
          )}
        </div>
      )}
    </Dialog>
  )
}
