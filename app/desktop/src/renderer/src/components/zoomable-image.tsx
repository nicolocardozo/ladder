// A picture fitted to its frame on open, with zoom around the pointer and panning, for the Files panel, file tabs and
// the tool picture dialog. The picture is drawn at its natural size and scaled with a transform; the frame never scrolls.
import { Maximize, Minus, Plus } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { t } from '@shared/i18n'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface View {
  x: number
  y: number
  k: number
}
interface Size {
  w: number
  h: number
}

const MAX_ZOOM = 8
const STEP = 1.25
/** Space left around the picture when it is fitted, and kept at the edges when panning. */
const PAD = 12
const PAN_STEP = 48
const EPSILON = 0.001

/** Scale that shows the whole picture, never above 100%: a small picture stays sharp. */
function fitScale(natural: Size, frame: Size): number {
  return Math.min(1, (frame.w - PAD * 2) / natural.w, (frame.h - PAD * 2) / natural.h)
}

/** Centered on an axis that fits, otherwise kept so that no empty space beyond the padding shows on either side. */
function clampAxis(offset: number, content: number, frame: number): number {
  if (content <= frame - PAD * 2) return (frame - content) / 2
  return Math.min(PAD, Math.max(frame - PAD - content, offset))
}

const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))

export function ZoomableImage({
  src,
  alt,
  imageStyle,
  caption,
  windowKeys = false,
  onDims,
  onError
}: {
  src: string
  alt: string
  imageStyle?: CSSProperties
  /** Size and weight, shown in the bar under the picture next to the zoom controls. */
  caption?: ReactNode
  /** In a modal dialog the shortcuts work wherever focus is; in a panel only when focus is inside the viewer. */
  windowKeys?: boolean
  onDims?: (w: number, h: number) => void
  onError?: () => void
}) {
  const [frameEl, setFrameEl] = useState<HTMLDivElement | null>(null)
  const [frame, setFrame] = useState<Size>({ w: 0, h: 0 })
  const [natural, setNatural] = useState<Size | null>(null)
  const [view, setViewState] = useState<View>({ x: 0, y: 0, k: 1 })
  // While true the picture follows the frame when it is resized; any zoom or pan by the user turns it off.
  const [fitted, setFitted] = useState(true)
  const [announce, setAnnounce] = useState('')

  const viewRef = useRef(view)
  const frameRef = useRef(frame)
  frameRef.current = frame
  const naturalRef = useRef(natural)
  naturalRef.current = natural

  const apply = useCallback((next: View) => {
    const n = naturalRef.current
    const f = frameRef.current
    if (!n || !f.w || !f.h) return
    const min = Math.max(0.01, fitScale(n, f))
    const k = Math.min(MAX_ZOOM, Math.max(min, next.k))
    const v = { k, x: clampAxis(next.x, n.w * k, f.w), y: clampAxis(next.y, n.h * k, f.h) }
    viewRef.current = v
    setViewState(v)
    setFitted(Math.abs(k - min) < EPSILON)
  }, [])

  const fit = useCallback(() => apply({ k: 0, x: 0, y: 0 }), [apply])

  useLayoutEffect(() => {
    if (!frameEl) return
    const read = () => setFrame({ w: frameEl.clientWidth, h: frameEl.clientHeight })
    read()
    const ro = new ResizeObserver(read)
    ro.observe(frameEl)
    return () => ro.disconnect()
  }, [frameEl])

  // On load and on every resize: fitted again if it was, otherwise the same scale kept inside the new limits.
  useLayoutEffect(() => {
    if (!natural || !frame.w || !frame.h) return
    if (fitted) fit()
    else apply(viewRef.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [natural, frame.w, frame.h])

  const zoomTo = useCallback(
    (k: number, px: number, py: number) => {
      const v = viewRef.current
      apply({ k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k })
    },
    [apply]
  )
  const zoomCenter = (factor: number) => zoomTo(viewRef.current.k * factor, frameRef.current.w / 2, frameRef.current.h / 2)
  const pan = (dx: number, dy: number) => {
    const v = viewRef.current
    apply({ ...v, x: v.x + dx, y: v.y + dy })
  }

  // React registers wheel as passive: preventDefault needs a listener of its own.
  useEffect(() => {
    if (!frameEl) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      if (event.ctrlKey || event.metaKey) {
        // Trackpad pinch arrives as wheel with ctrl and small deltas: it goes faster than ⌘ and the mouse wheel.
        const speed = event.ctrlKey && !event.metaKey ? 0.01 : 0.0025
        const rect = frameEl.getBoundingClientRect()
        zoomTo(viewRef.current.k * Math.exp(-event.deltaY * speed), event.clientX - rect.left, event.clientY - rect.top)
      } else {
        const v = viewRef.current
        apply({ ...v, x: v.x - event.deltaX, y: v.y - event.deltaY })
      }
    }
    frameEl.addEventListener('wheel', onWheel, { passive: false })
    return () => frameEl.removeEventListener('wheel', onWheel)
  }, [frameEl, zoomTo, apply])

  const handleKey = (event: KeyboardEvent | ReactKeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || isTyping(event.target)) return
    const command = event.metaKey || event.ctrlKey
    if (event.key === '+' || event.key === '=') zoomCenter(STEP)
    else if (event.key === '-' || event.key === '_') zoomCenter(1 / STEP)
    else if (event.key === '0') fit()
    else if (command) return
    else if (event.key === 'ArrowLeft') pan(PAN_STEP, 0)
    else if (event.key === 'ArrowRight') pan(-PAN_STEP, 0)
    else if (event.key === 'ArrowUp') pan(0, PAN_STEP)
    else if (event.key === 'ArrowDown') pan(0, -PAN_STEP)
    else return
    // Also keeps ⌘+ and ⌘- from zooming the whole window through the View menu.
    event.preventDefault()
  }
  const handleKeyRef = useRef(handleKey)
  handleKeyRef.current = handleKey
  useEffect(() => {
    if (!windowKeys) return
    const onKey = (event: KeyboardEvent) => handleKeyRef.current(event)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [windowKeys])

  // Dragging is captured only beyond a few pixels, so a click on the picture stays a click.
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; id: number; moving: boolean } | null>(null)
  const justDragged = useRef(false)
  const [dragging, setDragging] = useState(false)
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    drag.current = { x: event.clientX, y: event.clientY, vx: viewRef.current.x, vy: viewRef.current.y, id: event.pointerId, moving: false }
  }
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== event.pointerId) return
    const dx = event.clientX - d.x
    const dy = event.clientY - d.y
    if (!d.moving) {
      if (Math.hypot(dx, dy) < 4) return
      d.moving = true
      event.currentTarget.setPointerCapture(event.pointerId)
      setDragging(true)
    }
    apply({ ...viewRef.current, x: d.vx + dx, y: d.vy + dy })
  }
  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== event.pointerId) return
    drag.current = null
    if (!d.moving) return
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    justDragged.current = true
    window.setTimeout(() => (justDragged.current = false), 0)
    setDragging(false)
  }

  const fitK = natural && frame.w && frame.h ? fitScale(natural, frame) : 1
  const zoomedIn = view.k > fitK + EPSILON
  // A click switches between the fitted picture and 100% at the point clicked; a picture already at 100% has nothing to switch to.
  const toggleable = zoomedIn || fitK < 1 - EPSILON
  const onImageClick = (event: ReactMouseEvent<HTMLImageElement>) => {
    if (justDragged.current || !frameEl || !toggleable) return
    if (zoomedIn) return fit()
    const rect = frameEl.getBoundingClientRect()
    zoomTo(1, event.clientX - rect.left, event.clientY - rect.top)
  }
  const canPan = natural ? natural.w * view.k > frame.w - PAD * 2 + 0.5 || natural.h * view.k > frame.h - PAD * 2 + 0.5 : false

  const zoomButton = (action: () => void) => () => {
    action()
    setAnnounce(`${Math.round(viewRef.current.k * 100)}%`)
  }
  const percent = `${Math.round(view.k * 100)}%`

  return (
    <div className="flex min-h-0 flex-1 flex-col" onKeyDown={windowKeys ? undefined : handleKey}>
      <div
        ref={setFrameEl}
        tabIndex={0}
        role="group"
        aria-label={t('{name}, zoom {percent}', { name: alt, percent })}
        aria-roledescription={t('image viewer')}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        // The view is the transform: if the browser scrolls the frame (focus, selection) it is put back.
        onScroll={(event) => {
          event.currentTarget.scrollLeft = 0
          event.currentTarget.scrollTop = 0
        }}
        className={cn(
          'relative min-h-0 flex-1 touch-none overflow-hidden outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset',
          dragging ? 'cursor-grabbing' : canPan ? 'cursor-grab' : toggleable ? 'cursor-zoom-in' : 'cursor-default'
        )}
      >
        <img
          src={src}
          alt={alt}
          decoding="async"
          draggable={false}
          onError={onError}
          onLoad={(event) => {
            const el = event.currentTarget
            // An SVG without its own size reports 0: the size the browser drew it at stands in.
            const w = el.naturalWidth || el.width || 300
            const h = el.naturalHeight || el.height || 150
            if (el.naturalWidth > 0) onDims?.(el.naturalWidth, el.naturalHeight)
            setNatural({ w, h })
          }}
          onClick={onImageClick}
          style={{
            ...imageStyle,
            width: natural?.w,
            height: natural?.h,
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`
          }}
          className={cn('absolute top-0 left-0 block max-w-none origin-top-left', !natural && 'opacity-0')}
        />
      </div>
      <div className="flex h-7 shrink-0 items-center gap-2 border-t border-border bg-background pr-1 pl-3 text-xs text-muted-foreground tabular-nums">
        <span className="min-w-0 flex-1 truncate">{caption}</span>
        {natural && (
          <div className="flex shrink-0 items-center gap-0.5">
            <Button variant="ghost" size="icon-xs" aria-label={t('Zoom out')} disabled={!zoomedIn} focusableWhenDisabled onClick={zoomButton(() => zoomCenter(1 / STEP))}>
              <Minus aria-hidden />
            </Button>
            <span className="w-10 text-center">{percent}</span>
            <span role="status" className="sr-only">
              {announce}
            </span>
            <Button variant="ghost" size="icon-xs" aria-label={t('Zoom in')} disabled={view.k >= MAX_ZOOM - EPSILON} focusableWhenDisabled onClick={zoomButton(() => zoomCenter(STEP))}>
              <Plus aria-hidden />
            </Button>
            <Button variant="ghost" size="icon-xs" aria-label={t('Fit to view')} title={t('Fit to view')} disabled={fitted} focusableWhenDisabled onClick={zoomButton(fit)}>
              <Maximize aria-hidden />
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
