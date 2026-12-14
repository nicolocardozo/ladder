// What tools produced, shown under the turn: pictures and videos (a picture read, an MCP tool's images, generated media
// downloaded by the host) and MCP Apps views, the HTML page an MCP tool declares, run in a sandboxed frame.
import { useEffect, useRef, useState } from 'react'
import { Play } from 'lucide-react'
import type { FileMedia, ToolAppView, ToolMedia } from '@shared/protocol'
import { localeTag, plural, t } from '@shared/i18n'
import { MediaView } from '@/components/media-preview'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { openSecure } from '@/lib/agent-catalog'
import { request } from '@/lib/host-client'
import { cn } from '@/lib/utils'
import type { ToolItem } from './turns'

/** Thumbnails shown before "Show N more": a turn that reads fifty icons stays readable. */
const VISIBLE = 8

const mediaCache = new Map<string, Promise<FileMedia>>()

/** Tool media files never change once saved: the description is asked once. */
function loadToolMedia(root: string, path: string): Promise<FileMedia> {
  const key = `${root}|${path}`
  let cached = mediaCache.get(key)
  if (!cached) {
    cached = request<FileMedia>({ type: 'fs.media', root, path })
    cached.catch(() => mediaCache.delete(key))
    mediaCache.set(key, cached)
    if (mediaCache.size > 300) mediaCache.delete(mediaCache.keys().next().value as string)
  }
  return cached
}

function useToolMedia(item: ToolMedia): FileMedia | null | 'error' {
  const [media, setMedia] = useState<FileMedia | null | 'error'>(null)
  useEffect(() => {
    let cancelled = false
    loadToolMedia(item.root, item.path)
      .then((m) => !cancelled && setMedia(m.url ? m : 'error'))
      .catch(() => !cancelled && setMedia('error'))
    return () => {
      cancelled = true
    }
  }, [item.root, item.path])
  return media
}

/** Pictures and videos of the turn's tools, without repeats (the same file can come back from two tools). */
export function turnMedia(tools: ToolItem[]): ToolMedia[] {
  const seen = new Set<string>()
  const out: ToolMedia[] = []
  for (const tool of tools) {
    for (const media of tool.media ?? []) {
      if (seen.has(media.path)) continue
      seen.add(media.path)
      out.push(media)
    }
  }
  return out
}

export function TurnMedia({ media }: { media: ToolMedia[] }) {
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState<ToolMedia | null>(null)
  const shown = all ? media : media.slice(0, VISIBLE)
  return (
    <div role="group" aria-label={t('Pictures and videos from the tools')} className="flex min-w-0 flex-wrap items-end gap-2">
      {shown.map((item) => (
        <Thumbnail key={item.path} item={item} onOpen={() => setOpen(item)} />
      ))}
      {media.length > shown.length ? (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="h-8 rounded-md px-2 text-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          {plural(media.length - shown.length, 'Show 1 more', 'Show {n} more')}
        </button>
      ) : null}
      <MediaDialog item={open} onClose={() => setOpen(null)} />
    </div>
  )
}

/** A picture or video of the tool media folder, large, in Ladder's viewer. */
export function MediaDialog({ item, onClose }: { item: ToolMedia | null; onClose: () => void }) {
  return (
    <Dialog open={item !== null} onOpenChange={(next) => !next && onClose()}>
      {/* The close button floats over the picture: a background keeps it visible on a zoomed-in picture. */}
      <DialogContent className="flex h-[min(82vh,900px)] w-[min(92vw,1200px)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none [&>[data-slot=dialog-close]]:bg-popover/90 [&>[data-slot=dialog-close]:hover]:bg-accent">
        <DialogTitle className="sr-only">{t('Preview')}</DialogTitle>
        {item ? <LargeView item={item} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function Thumbnail({ item, onOpen }: { item: ToolMedia; onOpen: () => void }) {
  const media = useToolMedia(item)
  const [broken, setBroken] = useState(false)
  if (media === 'error' || broken) return null
  const label = item.kind === 'video' ? t('Open video') : t('Open picture')
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={label}
      title={item.source ?? undefined}
      className="relative h-28 min-w-16 overflow-hidden rounded-md border border-border bg-muted outline-none hover:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      {media === null ? (
        <span aria-hidden className="block h-full w-40" />
      ) : item.kind === 'video' ? (
        <>
          <video src={media.url ?? undefined} muted preload="metadata" onError={() => setBroken(true)} className="block h-full w-auto max-w-72 object-cover" />
          <span aria-hidden className="absolute inset-0 grid place-items-center">
            <span className="grid size-8 place-items-center rounded-full bg-background/80 text-foreground">
              <Play className="size-4" strokeWidth={2} />
            </span>
          </span>
        </>
      ) : (
        <img src={media.url ?? undefined} alt="" loading="lazy" draggable={false} onError={() => setBroken(true)} className="block h-full w-auto max-w-72 object-cover" />
      )}
    </button>
  )
}

function LargeView({ item }: { item: ToolMedia }) {
  const media = useToolMedia(item)
  if (media === null) return null
  if (media === 'error') return <p className="m-auto text-sm text-muted-foreground">{t('The file is no longer available.')}</p>
  return <MediaView root={item.root} path={item.path} media={media} windowKeys />
}

// ── MCP Apps ─────────────────────────────────────────────────────────────────

const APP_PROTOCOL = '2026-01-26'
const MIN_HEIGHT = 80
const MAX_HEIGHT = 720
/** A view that hasn't said it is ready by now is treated as not working: the tool's pictures show instead. */
const READY_TIMEOUT_MS = 8000
/** A view opens a link only while it has focus (the user clicked in it), and at most one in this time. */
const LINK_GAP_MS = 3000

type Rpc = { jsonrpc?: string; id?: string | number; method?: string; params?: Record<string, unknown> }

/**
 * The tool's MCP Apps view. The page runs at an opaque origin (sandbox with scripts only, CSP from main) and talks to Ladder
 * only through postMessage. Read only: the view gets the tool's input and result, can open https links and resize itself;
 * calling tools or writing into the chat is refused: the agent SDK has no public method for a host to call a tool for a view.
 */
export function ToolAppFrame({ item, fallback }: { item: ToolItem; fallback: ToolMedia[] }) {
  const app = item.app
  const root = app?.root ?? null
  const path = app?.path ?? null
  const frame = useRef<HTMLIFrameElement>(null)
  const [view, setView] = useState<ToolAppView | null | 'error'>(null)
  const [height, setHeight] = useState(320)
  const [state, setState] = useState<'starting' | 'ready' | 'failed'>('starting')

  // Keyed on the strings: the row comes back as a new object at every update (media added, reconnection) and the view must not restart.
  useEffect(() => {
    if (!root || !path) return
    let cancelled = false
    request<ToolAppView | null>({ type: 'tool.app', root, path })
      .then((v) => !cancelled && setView(v ?? 'error'))
      .catch(() => !cancelled && setView('error'))
    return () => {
      cancelled = true
    }
  }, [root, path])

  useEffect(() => {
    if (!view || view === 'error') return
    const target = () => frame.current?.contentWindow ?? null
    // The page has an opaque origin ("null"): it can only be addressed with '*'. It receives only what the chat already shows.
    const post = (message: Record<string, unknown>) => target()?.postMessage({ jsonrpc: '2.0', ...message }, '*')
    const reply = (id: Rpc['id'], result: unknown) => post({ id, result })
    const refuse = (id: Rpc['id'], message: string) => post({ id, error: { code: -32601, message } })
    const timer = window.setTimeout(() => setState((s) => (s === 'starting' ? 'failed' : s)), READY_TIMEOUT_MS)
    let lastLink = 0

    function onMessage(event: MessageEvent) {
      if (event.source === null || event.source !== target()) return
      const message = event.data as Rpc
      if (!message || typeof message !== 'object' || typeof message.method !== 'string') return
      const params = message.params ?? {}
      const isRequest = message.id !== undefined && message.id !== null
      switch (message.method) {
        case 'ui/initialize':
          if (!isRequest || !view || view === 'error') return
          reply(message.id, {
            protocolVersion: typeof params.protocolVersion === 'string' ? params.protocolVersion : APP_PROTOCOL,
            hostCapabilities: { openLinks: {} },
            hostInfo: { name: 'Ladder', version: '1' },
            hostContext: {
              theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
              displayMode: 'inline',
              availableDisplayModes: ['inline'],
              containerDimensions: { maxHeight: MAX_HEIGHT },
              locale: localeTag(),
              platform: 'desktop',
              toolInfo: { tool: { name: view.tool } }
            }
          })
          return
        case 'ui/notifications/initialized':
          if (!view || view === 'error') return
          window.clearTimeout(timer)
          setState('ready')
          post({ method: 'ui/notifications/tool-input', params: { arguments: view.input ?? {} } })
          post({ method: 'ui/notifications/tool-result', params: view.result })
          return
        case 'ui/notifications/size-changed': {
          const next = Number(params.height)
          if (Number.isFinite(next) && next > 0) setHeight(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.ceil(next))))
          return
        }
        case 'ui/open-link': {
          // Never on its own: only right after the user interacted with the view, and not in bursts.
          const allowed = typeof params.url === 'string' && document.activeElement === frame.current && Date.now() - lastLink > LINK_GAP_MS
          if (allowed) {
            lastLink = Date.now()
            openSecure(params.url as string)
          }
          if (isRequest) (allowed ? reply(message.id, {}) : post({ id: message.id, error: { code: -32000, message: 'Links open only after a click in the view' } }))
          return
        }
        case 'ui/request-display-mode':
          if (isRequest) reply(message.id, { mode: 'inline' })
          return
        case 'ping':
          if (isRequest) reply(message.id, {})
          return
        default:
          if (isRequest) refuse(message.id, 'Not supported by Ladder')
      }
    }
    window.addEventListener('message', onMessage)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('message', onMessage)
      post({ id: `teardown-${Date.now()}`, method: 'ui/resource-teardown', params: {} })
    }
  }, [view])

  if (!app) return null
  if (view === 'error' || state === 'failed') return fallback.length ? <TurnMedia media={fallback} /> : null
  if (view === null) return null
  return (
    <iframe
      ref={frame}
      src={view.url}
      title={t('View of {tool}', { tool: toolLabel(view.tool) })}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      style={{ height }}
      className={cn('block w-full min-w-0 bg-transparent', view.prefersBorder && 'rounded-lg border border-border', state === 'starting' && 'opacity-0')}
    />
  )
}

/** `mcp__acme-media__show_gallery` → `acme-media · show_gallery`, as the tool rows write it. */
function toolLabel(name: string): string {
  const parts = name.split('__')
  return parts.length >= 3 ? `${parts[1]} · ${parts.slice(2).join('__')}` : name
}
