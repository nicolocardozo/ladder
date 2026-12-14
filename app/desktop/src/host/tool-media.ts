// Pictures, videos and MCP Apps views produced by tools, kept on disk so the chat can show them: the image blocks of a tool
// result (Read of a picture, MCP tools, screenshots), the media links in MCP outputs (generated images hosted elsewhere) and the
// `ui://` page an MCP tool declares. Everything sits in `<data>/tool-media/<session id>/`, a root main serves with ladder-file.
import { createHash } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { createWriteStream } from 'node:fs'
import { copyFile, mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import type { ToolAppRef, ToolAppView, ToolMedia } from '@shared/protocol'
import { SNIFF_BYTES, sniffType } from '@shared/file-type'
import { dataDir } from './downloads'
import { privateAddress, publicHttps } from './tool-media-links'

const MAX_IMAGE_BYTES = 30 * 1024 * 1024
const MAX_VIDEO_BYTES = 100 * 1024 * 1024
const MAX_REDIRECTS = 5
/** Remembered downloads, by session and link: past this the oldest are forgotten (the file stays). */
const DOWNLOADS_KEPT = 500
/** Sessions whose folder hasn't changed for this long lose their pictures at the next start: it is a cache, not an archive. */
const KEEP_MS = 60 * 24 * 60 * 60 * 1000
const DOWNLOAD_TIMEOUT_MS = 90_000
const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/
const IMAGE_EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif' }
const VIDEO_EXT: Record<string, string> = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' }

export interface ToolImage {
  mime: string
  /** Base64, as the tool result carries it. */
  data: string
}

/** An MCP Apps view as the adapter reads it from the server. */
export interface ToolAppSource {
  tool: string
  html: string
  /** Ready CSP for the page, built from the domains the server declared. */
  csp: string
  prefersBorder: boolean
  input: unknown
  result: ToolAppView['result']
}

export class ToolMediaStore {
  readonly root = join(dataDir(), 'tool-media')
  /** Downloads already done or in flight, by session and link: the same picture returned by two tools is fetched once. */
  private downloads = new Map<string, Promise<ToolMedia | null>>()

  private folder(sessionId: string): string {
    if (!SAFE_ID.test(sessionId)) throw new Error('bad session id')
    return join(this.root, sessionId)
  }

  /** Image blocks of a tool result: kept only if the bytes really are a raster image. */
  async saveImages(sessionId: string, toolId: string, images: ToolImage[]): Promise<ToolMedia[]> {
    if (!SAFE_ID.test(toolId)) return []
    const folder = this.folder(sessionId)
    await mkdir(folder, { recursive: true })
    const out: ToolMedia[] = []
    for (const [index, image] of images.entries()) {
      const bytes = Buffer.from(image.data, 'base64')
      if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) continue
      const type = sniffType(bytes.subarray(0, SNIFF_BYTES), '')
      const ext = type ? IMAGE_EXT[type.mime] : undefined
      if (!ext) continue
      const name = `${toolId}-${index}.${ext}`
      await writeFile(join(folder, name), bytes)
      out.push({ root: this.root, path: `${sessionId}/${name}`, kind: 'image', source: null })
    }
    return out
  }

  /**
   * A picture or video on disk outside the folders Ladder serves (an agent's temporary file), copied into the session's
   * media folder so the chat can show it. Null if it isn't a raster image or video, or is too large.
   */
  async copyLocal(sessionId: string, path: string): Promise<ToolMedia | null> {
    if (!isAbsolute(path)) return null
    const info = await stat(path).catch(() => null)
    if (!info?.isFile() || info.size === 0 || info.size > MAX_VIDEO_BYTES) return null
    const handle = await open(path, 'r')
    const head = Buffer.alloc(Math.min(SNIFF_BYTES, info.size))
    try {
      await handle.read(head, 0, head.length, 0)
    } finally {
      await handle.close()
    }
    const type = sniffType(head, path)
    const kind = type && IMAGE_EXT[type.mime] ? 'image' : type && VIDEO_EXT[type.mime] ? 'video' : null
    if (!type || !kind || (kind === 'image' && info.size > MAX_IMAGE_BYTES)) return null
    // Size and modification time in the name: an edited file gets a new copy, an unchanged one is copied once.
    const base = createHash('sha256').update(`${path}\n${info.size}\n${info.mtimeMs}`).digest('hex').slice(0, 32)
    const name = `local-${base}.${IMAGE_EXT[type.mime] ?? VIDEO_EXT[type.mime]}`
    const folder = this.folder(sessionId)
    await mkdir(folder, { recursive: true })
    const target = join(folder, name)
    if (!(await stat(target).catch(() => null))) await copyFile(path, target)
    return { root: this.root, path: `${sessionId}/${name}`, kind, source: null }
  }

  /** Downloads the links in parallel; the ones that fail or aren't pictures or videos are left out. */
  async saveLinks(sessionId: string, links: string[]): Promise<ToolMedia[]> {
    const results = await Promise.all(links.map((link) => this.download(sessionId, link)))
    return results.filter((m): m is ToolMedia => m !== null)
  }

  private download(sessionId: string, link: string): Promise<ToolMedia | null> {
    const key = `${sessionId}\n${link}`
    let pending = this.downloads.get(key)
    if (!pending) {
      pending = this.fetchMedia(sessionId, link).catch(() => null)
      this.downloads.set(key, pending)
      if (this.downloads.size > DOWNLOADS_KEPT) this.downloads.delete(this.downloads.keys().next().value as string)
      // A failed download may work later (expired link refreshed, network back).
      void pending.then((m) => m ?? this.downloads.delete(key))
    }
    return pending
  }

  private async fetchMedia(sessionId: string, link: string): Promise<ToolMedia | null> {
    const folder = this.folder(sessionId)
    await mkdir(folder, { recursive: true })
    const response = await this.get(link)
    if (!response) return null
    const declared = Number(response.headers.get('content-length') ?? 0)
    if (!response.ok || !response.body || declared > MAX_VIDEO_BYTES) {
      await response.body?.cancel().catch(() => undefined)
      return null
    }
    const base = createHash('sha256').update(link).digest('hex').slice(0, 32)
    const temp = join(folder, `${base}.part`)
    let written = 0
    const file = createWriteStream(temp)
    try {
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        written += chunk.length
        if (written > MAX_VIDEO_BYTES) throw new Error('too large')
        if (!file.write(chunk)) await new Promise((resolve) => file.once('drain', resolve))
      }
      await new Promise<void>((resolve, reject) => file.end((error?: Error | null) => (error ? reject(error) : resolve())))
      const head = Buffer.alloc(Math.min(SNIFF_BYTES, written))
      const handle = await open(temp, 'r')
      await handle.read(head, 0, head.length, 0).finally(() => handle.close())
      const type = sniffType(head, new URL(link).pathname)
      const kind = type && IMAGE_EXT[type.mime] ? 'image' : type && VIDEO_EXT[type.mime] ? 'video' : null
      if (!type || !kind || (kind === 'image' && written > MAX_IMAGE_BYTES)) throw new Error('not media')
      const name = `${base}.${IMAGE_EXT[type.mime] ?? VIDEO_EXT[type.mime]}`
      await rename(temp, join(folder, name))
      return { root: this.root, path: `${sessionId}/${name}`, kind, source: link }
    } catch {
      file.destroy()
      await rm(temp, { force: true })
      return null
    }
  }

  /**
   * GET that follows redirects by hand, so every hop is checked before any request leaves: https, public host,
   * and a name that doesn't resolve to a private address. null: refused or too many hops.
   */
  private async get(link: string): Promise<Response | null> {
    let url = new URL(link)
    const signal = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!publicHttps(url)) return null
      const addresses = await lookup(url.hostname.replace(/^\[|\]$/g, ''), { all: true }).catch(() => [])
      if (addresses.length === 0 || addresses.some((a) => privateAddress(a.address))) return null
      const response = await fetch(url, { redirect: 'manual', signal, headers: { accept: 'image/*,video/*' } })
      const location = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null
      if (!location) return response
      await response.body?.cancel().catch(() => undefined)
      url = new URL(location, url)
    }
    return null
  }

  /** Drops the folders of sessions untouched for two months. Errors are ignored: it runs again at the next start. */
  async prune(): Promise<void> {
    const entries = await readdir(this.root, { withFileTypes: true }).catch(() => [])
    const now = Date.now()
    for (const entry of entries) {
      if (!entry.isDirectory() || !SAFE_ID.test(entry.name)) continue
      const folder = join(this.root, entry.name)
      const info = await stat(folder).catch(() => null)
      if (info && now - info.mtimeMs > KEEP_MS) await rm(folder, { recursive: true, force: true }).catch(() => undefined)
    }
  }

  /** Saves the page and, next to it, what the view needs to start: CSP for main, input and result for the frame. */
  async saveApp(sessionId: string, toolId: string, app: ToolAppSource): Promise<ToolAppRef | null> {
    if (!SAFE_ID.test(toolId)) return null
    const folder = this.folder(sessionId)
    await mkdir(folder, { recursive: true })
    await writeFile(join(folder, `${toolId}.app.html`), app.html)
    await writeFile(join(folder, `${toolId}.app.csp`), app.csp)
    await writeFile(join(folder, `${toolId}.app.json`), JSON.stringify({ tool: app.tool, input: app.input, result: app.result, prefersBorder: app.prefersBorder }))
    return { root: this.root, path: `${sessionId}/${toolId}.app.html` }
  }

  /** The saved view, with the URL main serves it at. */
  async readApp(path: string, url: (path: string) => string): Promise<ToolAppView | null> {
    const match = /^([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})\.app\.html$/.exec(path)
    if (!match) return null
    const meta = await readFile(join(this.root, match[1], `${match[2]}.app.json`), 'utf8').catch(() => null)
    if (!meta) return null
    const saved = JSON.parse(meta) as Omit<ToolAppView, 'url'>
    return { url: url(path), tool: saved.tool, input: saved.input, result: saved.result, prefersBorder: saved.prefersBorder === true }
  }
}
