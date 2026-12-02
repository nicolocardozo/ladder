// Files panel: tree of the session folder with git state, filter, read-only viewer.
// Files touched by the session carry the turn that last modified them.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { AtSign, ChevronDown, ChevronRight, Copy, ExternalLink, File, Folder, FolderOpen, FolderSearch, MessageSquarePlus, PanelTop, Search, SquareTerminal, X, Pencil } from 'lucide-react'
import { themeById } from '@shared/themes.generated'
import { useSettings } from '@/hooks/use-theme'
import type { ChatItem, FileContent, FileTree, FsDirEntry, FsDirListing, GitStatusCode } from '@shared/protocol'
import { resolveLang } from '@/components/chat/highlighter'
import { request } from '@/lib/host-client'
import { cn } from '@/lib/utils'
import { useApp, type InspectorRequest } from '@/store/app-store'
import { plural, t } from '@shared/i18n'
import { PanelNote, ToolbarButton } from './changes-panel'
import { CodeText, useFileTokens } from './code-lines'
import { EDITOR_NAME, openInEditor, useEditorOf } from './open-file'
import { BinaryNote, MediaView, PreviewToggle } from '@/components/media-preview'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { itemClass } from '@/components/session-menu'
import { mentionToken } from '@/components/composer/file-index'
import { newShell } from '@/components/terminal/terminal-panel'

interface TreeNode {
  name: string
  path: string
  dir: boolean
  children: TreeNode[]
  /** Ignored by git (or skipped without git): shown dimmed. */
  ignored?: boolean
  /** Ignored folder whose entries are read from disk when it is opened. */
  lazy?: boolean
  /** Not a file: a line of text inside a lazy folder (reading, error, cut list). */
  note?: string
}

/**
 * Entries of the lazy folders opened so far. `nodes` stays on screen while a newer tree re-reads the folder; `gen` is
 * the tree generation the entries come from, `asked` the last one a read was started for.
 */
type LazyEntry = { nodes: TreeNode[] | null; gen: number; asked: number }
type LazyEntries = Map<string, LazyEntry>

interface Row {
  node: TreeNode
  depth: number
}

type FileIcons = typeof import('@/lib/file-icons')
// The icon maps weigh several hundred KB: loaded with the first files panel, not with the app.
let fileIcons: FileIcons | null = null
let loadingIcons: Promise<FileIcons> | null = null

function useFileIcons(): FileIcons | null {
  const [icons, setIcons] = useState(fileIcons)
  useEffect(() => {
    if (icons) return
    loadingIcons ??= import('@/lib/file-icons').then((module) => (fileIcons = module))
    let cancelled = false
    loadingIcons.then((module) => !cancelled && setIcons(module)).catch(() => {})
    return () => {
      cancelled = true
    }
  }, [icons])
  return icons
}

/** Icon of a tree row: the Material Icon Theme picture, or the plain outline until the icons load or if there is none. */
function TreeIcon({ icons, name, dir, open, lightTheme, className }: { icons: FileIcons | null; name: string; dir: boolean; open: boolean; lightTheme: boolean; className?: string }) {
  const url = icons ? (dir ? icons.folderIconUrl(name, open, lightTheme) : icons.fileIconUrl(name, lightTheme)) : null
  if (url) return <img src={url} alt="" aria-hidden draggable={false} className={cn('size-4 shrink-0', className)} />
  const Fallback = dir ? (open ? FolderOpen : Folder) : File
  return <Fallback aria-hidden className={cn('size-3.5 shrink-0 text-muted-foreground', className)} />
}

const STATUS_LABEL: Record<GitStatusCode, string> = { M: 'Modified', A: 'Added', D: 'Deleted', '?': 'Untracked', U: 'Conflicted' }
const expandedByRoot = new Map<string, Set<string>>()
/** File open in the viewer per folder: it stays when you switch tabs and come back. */
const openByRoot = new Map<string, { path: string; line: number | null; nonce: number } | null>()
let handledNonce = 0

function buildTree(files: string[], ignored: string[]): TreeNode {
  const root: TreeNode = { name: '', path: '', dir: true, children: [] }
  const dirs = new Map<string, TreeNode>([['', root]])
  const add = (entry: string, flag: boolean) => {
    const folder = entry.endsWith('/')
    const parts = (folder ? entry.slice(0, -1) : entry).split('/')
    let parent = root
    let prefix = ''
    for (let i = 0; i < parts.length - 1; i++) {
      prefix = prefix ? `${prefix}/${parts[i]}` : parts[i]
      let dir = dirs.get(prefix)
      if (!dir) {
        dir = { name: parts[i], path: prefix, dir: true, children: [] }
        dirs.set(prefix, dir)
        parent.children.push(dir)
      }
      parent = dir
    }
    const name = parts[parts.length - 1]
    const path = prefix ? `${prefix}/${name}` : name
    if (folder) {
      if (dirs.has(path)) return
      const dir: TreeNode = { name, path, dir: true, children: [], ignored: true, lazy: true }
      dirs.set(path, dir)
      parent.children.push(dir)
    } else parent.children.push({ name, path, dir: false, children: [], ...(flag ? { ignored: true } : {}) })
  }
  for (const file of files) add(file, false)
  for (const entry of ignored) add(entry, true)
  const sort = (node: TreeNode) => {
    node.children.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1))
    for (const child of node.children) if (child.dir) sort(child)
  }
  sort(root)
  return root
}

const noteNode = (parent: string, note: string): TreeNode => ({ name: note, path: `${parent}/\0${note}`, dir: false, children: [], note })

function childrenOf(node: TreeNode, lazy: LazyEntries): TreeNode[] {
  if (!node.lazy) return node.children
  return lazy.get(node.path)?.nodes ?? [noteNode(node.path, t('Reading folder…'))]
}

function flatten(node: TreeNode, expanded: Set<string>, lazy: LazyEntries, depth = 0, out: Row[] = []): Row[] {
  for (const child of childrenOf(node, lazy)) {
    out.push({ node: child, depth })
    if (child.dir && expanded.has(child.path)) flatten(child, expanded, lazy, depth + 1, out)
  }
  return out
}

const lazyNode = (parent: string, entry: FsDirEntry): TreeNode => ({
  name: entry.name,
  path: `${parent}/${entry.name}`,
  dir: entry.dir,
  children: [],
  ignored: true,
  ...(entry.dir ? { lazy: true } : {})
})

/** Last turn that touched each file, numbered as in the chat. */
function touchedByTurn(items: ChatItem[]): Map<string, number> {
  const map = new Map<string, number>()
  let index = 0
  for (const item of items) {
    if (item.kind !== 'turn-end') continue
    index++
    for (const file of item.files) map.set(file.path, index)
  }
  return map
}

interface FilesPanelProps {
  projectId: string
  /** Session whose folder this is: a terminal opened from the tree belongs to it. */
  sessionId: string | null
  root: string
  items: ChatItem[]
  composerKey: string | null
  request: InspectorRequest | null
}

export function FilesPanel({ projectId, sessionId, root, items, composerKey, request: openRequest }: FilesPanelProps) {
  const [tree, setTree] = useState<FileTree | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState('')
  const [open, setOpenState] = useState<{ path: string; line: number | null; nonce: number } | null>(() => {
    if (openRequest?.tab === 'files' && openRequest.path && openRequest.nonce > handledNonce) {
      handledNonce = openRequest.nonce
      return { path: openRequest.path, line: openRequest.line ?? null, nonce: openRequest.nonce }
    }
    return openByRoot.get(root) ?? null
  })
  const setOpen = (value: { path: string; line: number | null; nonce: number } | null) => {
    openByRoot.set(root, value)
    setOpenState(value)
  }
  const [expanded, setExpanded] = useState<Set<string>>(() => expandedByRoot.get(root) ?? new Set())
  const [lazy, setLazy] = useState<LazyEntries>(() => new Map())
  // Bumped by every tree read: the open ignored folders are read again, without emptying them meanwhile.
  const [treeGen, setTreeGen] = useState(0)
  const lightTheme = useSettings((s) => themeById(s.theme).appearance === 'light')
  const icons = useFileIcons()
  const version = useApp((s) => s.fsVersion[root] ?? 0)
  const touched = useMemo(() => touchedByTurn(items), [items])
  const scroller = useRef<HTMLDivElement>(null)
  // Row the context menu acts on: null is the folder itself (a click on the empty part of the tree).
  const [menuFor, setMenuFor] = useState<{ path: string; dir: boolean } | null>(null)
  const filterInput = useRef<HTMLInputElement>(null)

  // "Search in project" (shortcut or palette): focus goes to the filter, with the text already typed selected.
  const focusRequest = useApp((s) => (s.filesFilterFocus?.projectId === projectId ? s.filesFilterFocus : null))
  useEffect(() => {
    if (!focusRequest || error) return
    filterInput.current?.focus()
    filterInput.current?.select()
    useApp.getState().consumeFilesFilterFocus(focusRequest.nonce)
  }, [focusRequest, error])

  useEffect(() => {
    setExpanded(expandedByRoot.get(root) ?? new Set())
    if (open) revealInTree(open.path)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root])

  useEffect(() => {
    let cancelled = false
    request<FileTree>({ type: 'fs.tree', root })
      .then((data) => {
        if (!cancelled) {
          setTree(data)
          setTreeGen((gen) => gen + 1)
          setError(null)
        }
      })
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [root, version])

  // External request (chip in the chat, ⌘P, diff): opens the file and its folders.
  useEffect(() => {
    if (!openRequest || openRequest.tab !== 'files' || !openRequest.path || openRequest.nonce <= handledNonce) return
    handledNonce = openRequest.nonce
    setOpen({ path: openRequest.path, line: openRequest.line ?? null, nonce: openRequest.nonce })
    revealInTree(openRequest.path)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRequest])

  const toggle = (path: string, force?: boolean) =>
    setExpanded((current) => {
      const next = new Set(current)
      if (force ?? !next.has(path)) next.add(path)
      else next.delete(path)
      expandedByRoot.set(root, next)
      return next
    })

  const revealInTree = (path: string) =>
    setExpanded((current) => {
      const next = new Set(current)
      const parts = path.split('/')
      for (let i = 1; i < parts.length; i++) next.add(parts.slice(0, i).join('/'))
      expandedByRoot.set(root, next)
      return next
    })

  const root_ = useMemo(() => (tree ? buildTree(tree.files, tree.ignored ?? []) : null), [tree])

  // Open ignored folders are read from disk once per tree: node_modules is never listed up front.
  const lazyWanted = useMemo(() => {
    if (!root_) return []
    const lazyPaths: string[] = []
    const visit = (node: TreeNode) => {
      for (const child of childrenOf(node, lazy)) {
        if (!child.dir || !expanded.has(child.path)) continue
        if (child.lazy && (lazy.get(child.path)?.asked ?? -1) < treeGen) lazyPaths.push(child.path)
        visit(child)
      }
    }
    visit(root_)
    return lazyPaths
  }, [root_, lazy, expanded, treeGen])
  useEffect(() => {
    if (lazyWanted.length === 0) return
    const gen = treeGen
    setLazy((current) => {
      const next = new Map(current)
      for (const path of lazyWanted) next.set(path, { nodes: current.get(path)?.nodes ?? null, gen: current.get(path)?.gen ?? -1, asked: gen })
      return next
    })
    for (const path of lazyWanted) {
      request<FsDirListing>({ type: 'fs.dir', root, path })
        .then(({ entries, truncated }) => [
          ...entries.map((entry) => lazyNode(path, entry)),
          ...(truncated ? [noteNode(path, t('First {n} entries', { n: entries.length.toLocaleString() }))] : [])
        ])
        .catch((error: Error) => [noteNode(path, error.message)])
        .then((nodes) =>
          setLazy((current) => {
            const entry = current.get(path)
            // An answer to an older tree read never replaces a newer one.
            if (entry && entry.gen > gen) return current
            return new Map(current).set(path, { nodes, gen, asked: Math.max(entry?.asked ?? gen, gen) })
          })
        )
    }
  }, [lazyWanted, root, treeGen])
  const changedDirs = useMemo(() => {
    const set = new Set<string>()
    for (const path of Object.keys(tree?.status ?? {})) {
      const parts = path.split('/')
      for (let i = 1; i < parts.length; i++) set.add(parts.slice(0, i).join('/'))
    }
    return set
  }, [tree])
  const rows = useMemo<Row[]>(() => {
    if (!root_ || !tree) return []
    const query = filter.trim().toLowerCase()
    if (query) {
      const ignoredFiles = (tree.ignored ?? []).filter((p) => !p.endsWith('/'))
      return [...tree.files.map((path) => ({ path, ignored: false })), ...ignoredFiles.map((path) => ({ path, ignored: true }))]
        .filter((f) => f.path.toLowerCase().includes(query))
        .slice(0, 400)
        .map(({ path, ignored }) => ({ node: { name: path, path, dir: false, children: [], ...(ignored ? { ignored } : {}) }, depth: 0 }))
    }
    return flatten(root_, expanded, lazy)
  }, [root_, tree, filter, expanded, lazy])

  const virtualizer = useVirtualizer({ count: rows.length, getScrollElement: () => scroller.current, estimateSize: () => 24, overscan: 12 })

  // The file just opened scrolls into view in the tree, once: it may appear a moment later, when its folders open or
  // the tree arrives, but opening another folder afterwards must not pull the view back to it.
  const scrolledFor = useRef<number | null>(null)
  useEffect(() => {
    if (!open || scrolledFor.current === open.nonce) return
    const index = rows.findIndex((r) => r.node.path === open.path)
    if (index < 0) return
    scrolledFor.current = open.nonce
    virtualizer.scrollToIndex(index, { align: 'auto' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open?.nonce, rows])

  if (error) return <PanelNote tone="error">{error}</PanelNote>

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1.5 border-b border-border px-2 py-1.5">
        <Search className="size-3.5 shrink-0 text-faint" />
        <input
          ref={filterInput}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setFilter('')}
          placeholder={t('Filter files…  (⌘P opens by name)')}
          aria-label={t('Filter files')}
          className="h-6 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-faint"
        />
        {tree?.truncated && <span className="text-xs text-faint">{t('first 20,000')}</span>}
      </div>
      <ContextMenu>
      <ContextMenuTrigger
        render={<div ref={scroller} />}
        onContextMenuCapture={() => setMenuFor(null)}
        className={cn('min-h-0 overflow-y-auto select-auto', open ? 'h-[38%] shrink-0 border-b border-border' : 'flex-1')}
        role="tree"
        aria-label={t('Folder files')}
      >
        {!tree ? (
          <p className="px-3 py-2 text-xs text-muted-foreground">{t('Reading folder…')}</p>
        ) : rows.length === 0 ? (
          <PanelNote>{filter ? t('No files match “{filter}”.', { filter }) : t('The folder is empty.')}</PanelNote>
        ) : (
          <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
            {virtualizer.getVirtualItems().map((v) => {
              const { node, depth } = rows[v.index]
              const status = tree.status[node.path]
              const turn = touched.get(node.path)
              const selected = open?.path === node.path
              const isOpen = node.dir && expanded.has(node.path)
              if (node.note) {
                return (
                  <div
                    key={node.path}
                    role="treeitem"
                    aria-disabled
                    style={{ position: 'absolute', top: 0, left: 0, right: 0, height: v.size, transform: `translateY(${v.start}px)`, paddingLeft: 26 + depth * 14 }}
                    className="flex items-center pr-2 text-xs text-muted-foreground"
                  >
                    <span className="min-w-0 truncate">{node.note}</span>
                  </div>
                )
              }
              return (
                <button
                  key={node.path}
                  type="button"
                  role="treeitem"
                  aria-expanded={node.dir ? isOpen : undefined}
                  aria-selected={selected}
                  onClick={(event) => {
                    if (node.dir) toggle(node.path)
                    else if (event.altKey) openInEditor(projectId, `${root}/${node.path}`)
                    else setOpen({ path: node.path, line: null, nonce: Date.now() })
                  }}
                  onDoubleClick={() => !node.dir && useApp.getState().openFile(projectId, root, node.path)}
                  onContextMenu={() => setMenuFor({ path: node.path, dir: node.dir })}
                  title={status ? `${node.path} · ${t(STATUS_LABEL[status])}` : node.ignored ? `${node.path} · ${tree.isGit ? t('Ignored by git') : t('Dependencies or build output')}` : node.path}
                  style={{ position: 'absolute', top: 0, left: 0, right: 0, height: v.size, transform: `translateY(${v.start}px)`, paddingLeft: 8 + depth * 14 }}
                  className={cn(
                    'flex items-center gap-1.5 pr-2 text-left text-sm outline-none hover:bg-accent/60 focus-visible:bg-accent',
                    selected && 'bg-accent text-accent-foreground'
                  )}
                >
                  {node.dir ? (
                    <>
                      {isOpen ? <ChevronDown className="size-3 shrink-0 text-faint" /> : <ChevronRight className="size-3 shrink-0 text-faint" />}
                      <TreeIcon icons={icons} name={node.name} dir open={isOpen} lightTheme={lightTheme} className={cn(node.ignored && 'opacity-50')} />
                    </>
                  ) : (
                    <TreeIcon icons={icons} name={filter ? node.name.slice(node.name.lastIndexOf('/') + 1) : node.name} dir={false} open={false} lightTheme={lightTheme} className={cn(!filter && 'ml-[18px]', node.ignored && 'opacity-50')} />
                  )}
                  <span className={cn('min-w-0 flex-1 truncate', (status === 'D' || node.ignored) && 'text-muted-foreground', status === 'D' && 'line-through', filter && 'font-mono text-xs')}>{node.name}</span>
                  {node.dir && changedDirs.has(node.path) && <span aria-label={t('Contains changes')} className="size-1.5 shrink-0 rounded-full bg-muted-foreground" />}
                  {turn && (
                    <span title={t('Modified in turn {turn}', { turn })} className="shrink-0 rounded border border-border px-1 font-mono text-xs text-muted-foreground">
                      T{turn}
                    </span>
                  )}
                  {status && (
                    <span aria-label={t(STATUS_LABEL[status])} className={cn('w-3 shrink-0 text-center font-mono text-xs', status === 'U' ? 'text-destructive' : 'text-muted-foreground')}>
                      {status}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        )}
      </ContextMenuTrigger>
      <FileMenuContent projectId={projectId} sessionId={sessionId} root={root} target={menuFor} composerKey={composerKey} onOpen={(path) => setOpen({ path, line: null, nonce: Date.now() })} />
      </ContextMenu>
      {open && (
        <FileViewer
          key={`${root}|${open.path}`}
          projectId={projectId}
          root={root}
          path={open.path}
          line={open.line}
          lineNonce={open.nonce}
          version={version}
          composerKey={composerKey}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  )
}

interface FileMenuProps {
  projectId: string
  sessionId: string | null
  root: string
  target: { path: string; dir: boolean } | null
  composerKey: string | null
  onOpen: (path: string) => void
}

/** Right click on the tree: a file or folder, or the folder itself when the click is on the empty part. */
function FileMenuContent({ projectId, sessionId, root, target, composerKey, onOpen }: FileMenuProps) {
  const editorName = EDITOR_NAME[useEditorOf(projectId)]
  const path = target?.path ?? ''
  const dir = target?.dir ?? true
  const absolute = path ? `${root}/${path}` : root
  const copy = (text: string) => void navigator.clipboard.writeText(text).catch(() => {})
  return (
    <ContextMenuContent>
      {!dir && (
        <>
          <ContextMenuItem className={itemClass} onClick={() => onOpen(path)}>
            <File />
            {t('Open')}
          </ContextMenuItem>
          <ContextMenuItem className={itemClass} onClick={() => useApp.getState().openFile(projectId, root, path)}>
            <PanelTop />
            {t('Open in a tab')}
          </ContextMenuItem>
        </>
      )}
      <ContextMenuItem className={itemClass} onClick={() => openInEditor(projectId, absolute)}>
        <ExternalLink />
        {t('Open in {editor}', { editor: editorName })}
      </ContextMenuItem>
      {dir && (
        <ContextMenuItem className={itemClass} onClick={() => void newShell(projectId, sessionId, absolute).catch(() => {})}>
          <SquareTerminal />
          {t('Open terminal here')}
        </ContextMenuItem>
      )}
      <ContextMenuSeparator />
      {path && composerKey && (
        <ContextMenuItem className={itemClass} onClick={() => useApp.getState().insertIntoComposer(composerKey, `${mentionToken(dir ? `${path}/` : path)} `, true)}>
          <AtSign />
          {t('Mention in chat')}
        </ContextMenuItem>
      )}
      <ContextMenuItem className={itemClass} onClick={() => copy(absolute)}>
        <Copy />
        {t('Copy path')}
      </ContextMenuItem>
      {path && (
        <ContextMenuItem className={itemClass} onClick={() => copy(path)}>
          <Copy />
          {t('Copy relative path')}
        </ContextMenuItem>
      )}
      <ContextMenuSeparator />
      <ContextMenuItem className={itemClass} onClick={() => (path ? void request({ type: 'fs.reveal', root, path }).catch(() => {}) : void window.ladder?.reveal(root))}>
        <FolderSearch />
        {t('Show in Finder')}
      </ContextMenuItem>
    </ContextMenuContent>
  )
}

interface FileViewerProps {
  projectId: string
  root: string
  path: string
  line: number | null
  lineNonce: number
  version: number
  composerKey: string | null
  onClose: () => void
}

function FileViewer({ projectId, root, path, line, lineNonce, version, composerKey, onClose }: FileViewerProps) {
  const [content, setContent] = useState<FileContent | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selection, setSelection] = useState<{ from: number; to: number; text: string } | null>(null)
  const insert = useApp((s) => s.insertIntoComposer)
  const scroller = useRef<HTMLDivElement>(null)
  // SVG: drawn as an image, or its code (if the request asks for a line we start from the code).
  const [svgView, setSvgView] = useState<'preview' | 'code'>(line ? 'code' : 'preview')
  const editorName = EDITOR_NAME[useEditorOf(projectId)]

  useEffect(() => {
    let cancelled = false
    request<FileContent>({ type: 'fs.read', root, path })
      .then((data) => {
        if (!cancelled) {
          setContent(data)
          setError(null)
        }
      })
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [root, path, version])

  const lines = useMemo(() => {
    const all = (content?.text ?? '').split('\n')
    // The trailing newline is not an extra line.
    if (all.length > 1 && all[all.length - 1] === '') all.pop()
    return all
  }, [content?.text])
  const tokens = useFileTokens(content?.text ?? null, path)
  const virtualizer = useVirtualizer({ count: content?.text != null ? lines.length : 0, getScrollElement: () => scroller.current, estimateSize: () => 19, overscan: 30 })

  useEffect(() => {
    if (line && content?.text != null) virtualizer.scrollToIndex(Math.max(0, line - 1), { align: 'center' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineNonce, content?.text != null])

  // Selection in the viewer: start and end lines from the data-line attributes.
  const onMouseUp = () => {
    const sel = window.getSelection()
    const text = sel?.toString() ?? ''
    if (!sel || !text.trim() || !scroller.current?.contains(sel.anchorNode)) {
      setSelection(null)
      return
    }
    const lineOf = (node: Node | null) => Number((node instanceof Element ? node : node?.parentElement)?.closest('[data-line]')?.getAttribute('data-line') ?? 0)
    const a = lineOf(sel.anchorNode)
    const b = lineOf(sel.focusNode)
    if (!a || !b) return
    setSelection({ from: Math.min(a, b), to: Math.max(a, b), text })
  }

  const addToChat = () => {
    if (!selection || !composerKey) return
    const range = selection.from === selection.to ? `${selection.from}` : `${selection.from}-${selection.to}`
    const lang = resolveLang(path) ?? ''
    insert(composerKey, `\`${path}:${range}\`\n\`\`\`${lang}\n${selection.text.replace(/\n$/, '')}\n\`\`\`\n`)
    window.getSelection()?.removeAllRanges()
    setSelection(null)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-8 shrink-0 items-center gap-1 border-b border-border pr-1 pl-3">
        <span className="min-w-0 flex-1 truncate font-mono text-xs" title={path}>
          {path}
        </span>
        {content?.media?.kind === 'svg' && <PreviewToggle value={svgView} onChange={setSvgView} />}
        {content?.text != null && <span className="shrink-0 text-xs text-faint">{plural(lines.length, '{n} line', '{n} lines')}</span>}
        {content?.text != null && (
          <ToolbarButton label={t('Edit file')} onClick={() => useApp.getState().openFile(projectId, root, path)}>
            <Pencil className="size-3.5" />
          </ToolbarButton>
        )}
        <ToolbarButton label={t('Open in {editor}', { editor: editorName })} onClick={() => openInEditor(projectId, `${root}/${path}`, line ?? undefined)}>
          <ExternalLink className="size-3.5" />
        </ToolbarButton>
        <ToolbarButton label={t('Close file')} onClick={onClose}>
          <X className="size-3.5" />
        </ToolbarButton>
      </div>
      <div className="relative min-h-0 flex-1">
        {selection && composerKey && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={addToChat}
            className="absolute top-2 right-3 z-10 inline-flex h-7 items-center whitespace-nowrap gap-1.5 rounded-md border border-input bg-popover px-2 text-xs text-popover-foreground shadow-sm outline-none hover:bg-accent"
          >
            <MessageSquarePlus className="size-3.5" />
            {selection.from === selection.to
              ? t('Add to chat · line {range}', { range: selection.from })
              : t('Add to chat · lines {range}', { range: `${selection.from}–${selection.to}` })}
          </button>
        )}
        <div ref={scroller} onMouseUp={onMouseUp} className="absolute inset-0 overflow-auto bg-code-bg">
          {error ? (
            <PanelNote tone="error">{error}</PanelNote>
          ) : !content ? (
            <p className="px-3 py-2 text-xs text-muted-foreground">{t('Opening file…')}</p>
          ) : content.media && (content.binary || (content.media.kind === 'svg' && svgView === 'preview')) ? (
            <MediaView root={root} path={path} media={content.media} />
          ) : content.binary ? (
            <BinaryNote root={root} path={path} size={content.size} />
          ) : content.tooLarge ? (
            <PanelNote>{t('File too large for the viewer ({size} KB). Open it in the editor.', { size: Math.round(content.size / 1024) })}</PanelNote>
          ) : (
            <div style={{ height: virtualizer.getTotalSize(), position: 'relative', minWidth: 'max-content' }} className="font-mono text-xs leading-[19px]">
              {virtualizer.getVirtualItems().map((v) => {
                const n = v.index + 1
                return (
                  <div
                    key={v.index}
                    data-line={n}
                    style={{ position: 'absolute', top: 0, left: 0, right: 0, height: v.size, transform: `translateY(${v.start}px)` }}
                    className={cn('flex whitespace-pre', n === line && 'bg-[color-mix(in_oklab,var(--ladder-waiting)_18%,transparent)]')}
                  >
                    <span className="sticky left-0 w-12 shrink-0 bg-code-bg pr-3 text-right text-faint select-none tabular-nums">{n}</span>
                    <span className="pr-4">
                      <CodeText text={lines[v.index]} tokens={tokens?.[v.index]} />
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
