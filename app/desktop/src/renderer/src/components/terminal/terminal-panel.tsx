// Terminal panel at the bottom or right (⌃`): the terminals of the session you are in (its setup, services, the agent's
// commands, the shells opened from it) plus the project's own, in tabs. Those of the other sessions stay alive and are
// one click away in the "N in other sessions" menu. They stay alive when you switch project or close the panel; they close
// on request (the ×, a tab's menu or that menu), except the agent's oldest finished commands, which the host closes.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Check, ChevronDown, ChevronRight, CircleAlert, CircleStop, Layers, PanelBottom, PanelRight, Play, Plus, RotateCcw, SquareTerminal, X } from 'lucide-react'
import type { TerminalInfo } from '@shared/protocol'
import { request, send } from '@/lib/host-client'
import { disposeTerminal, focusNextTerminal, focusTerminal } from '@/lib/terminal-registry'
import { cn } from '@/lib/utils'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { DEFAULT_TERMINAL_HEIGHT, DEFAULT_TERMINAL_WIDTH, useApp } from '@/store/app-store'
import { TerminalView } from './terminal-view'
import { t } from '@shared/i18n'

const NO_TERMINALS: TerminalInfo[] = []
/**
 * Projects whose panel has already been shown since it was last opened. Outside the component: switching between a session,
 * a file and a new chat mounts another panel, and that must not open a shell as if the panel had just appeared.
 */
const shownPanels = new Set<string>()

/** Start actions and worktree services are processes launched by Ladder: same icon, port and restart. */
const launched = (terminal: TerminalInfo) => terminal.kind === 'run' || terminal.kind === 'service'

/** Ended for good. A stopped service isn't: its tab is where it gets restarted. */
const isFinished = (terminal: TerminalInfo) => terminal.state !== 'running' && terminal.kind !== 'service'

const endedLabel = (terminal: TerminalInfo): string => (terminal.state === 'stopped' ? t('stopped') : terminal.exitCode ? t('exited {code}', { code: terminal.exitCode }) : t('done'))

/** What the terminal is while it runs, how it ended afterwards: one icon, so a tab needs no room for the state. */
function TerminalIcon({ terminal }: { terminal: TerminalInfo }) {
  if (terminal.state === 'running') return launched(terminal) ? <Play aria-hidden className="size-3 shrink-0" /> : <SquareTerminal aria-hidden className="size-3 shrink-0" />
  const failed = terminal.state === 'exited' && !!terminal.exitCode
  const Icon = terminal.state === 'stopped' ? CircleStop : failed ? CircleAlert : Check
  return <Icon role="img" aria-label={endedLabel(terminal)} className={cn('size-3 shrink-0', failed ? 'text-destructive' : 'text-faint')} />
}

/** A terminal in a menu: there is room for the port and the state in words. */
function TerminalEntry({ terminal }: { terminal: TerminalInfo }) {
  return (
    <>
      {launched(terminal) ? <Play aria-hidden className="size-3 shrink-0" /> : <SquareTerminal aria-hidden className="size-3 shrink-0" />}
      <span className="min-w-0 truncate">{terminal.title}</span>
      {terminal.kind === 'service' && terminal.port && <span className="shrink-0 font-mono text-xs text-faint">:{terminal.port}</span>}
      {terminal.state !== 'running' && <span className={cn('ml-auto shrink-0 pl-2 text-xs', terminal.exitCode ? 'text-destructive' : 'text-faint')}>{endedLabel(terminal)}</span>}
    </>
  )
}

/** Panel terminals for a project: shells, actions and services, not the CLIs of terminal sessions. */
export function usePanelTerminals(projectId: string | null): TerminalInfo[] {
  const terminals = useApp((s) => s.terminals)
  return useMemo(() => {
    if (!projectId) return NO_TERMINALS
    const list = Object.values(terminals).filter((t) => t.projectId === projectId && t.kind !== 'agent')
    return list.length ? list.sort((a, b) => a.createdAt - b.createdAt) : NO_TERMINALS
  }, [terminals, projectId])
}

/**
 * Splits the project's terminals into those of this panel and those of the other sessions. Terminals with no session,
 * or whose session is gone or archived, belong to the project and show everywhere.
 */
function useSessionTerminals(all: TerminalInfo[], sessionId: string | null): { here: TerminalInfo[]; elsewhere: { sessionId: string; title: string; terminals: TerminalInfo[] }[] } {
  const owners = useApp(useShallow((s) => Object.fromEntries(all.filter((t) => t.sessionId).map((t) => [t.sessionId as string, s.sessions[t.sessionId as string] && !s.sessions[t.sessionId as string].archived ? s.sessions[t.sessionId as string].title : null]))))
  return useMemo(() => {
    const here: TerminalInfo[] = []
    const groups = new Map<string, TerminalInfo[]>()
    for (const terminal of all) {
      const owner = terminal.sessionId && owners[terminal.sessionId] != null ? terminal.sessionId : null
      if (owner === null || owner === sessionId) here.push(terminal)
      else groups.set(owner, [...(groups.get(owner) ?? []), terminal])
    }
    const elsewhere = [...groups].map(([id, terminals]) => ({ sessionId: id, title: owners[id] ?? '', terminals }))
    return { here, elsewhere }
  }, [all, owners, sessionId])
}

export async function newShell(projectId: string, sessionId: string | null, cwd?: string): Promise<TerminalInfo> {
  focusNextTerminal()
  const terminal = await request<TerminalInfo>({ type: 'terminal.create', projectId, sessionId, cwd })
  useApp.getState().setTerminalPanel(projectId, { open: true, active: terminal.id })
  return terminal
}

/** Selects a terminal and gives it the keyboard. The one already shown is not mounted again, so it is focused directly. */
function showTerminal(projectId: string, id: string, current: string | undefined): void {
  if (id === current) {
    requestAnimationFrame(() => focusTerminal(id))
    return
  }
  focusNextTerminal()
  useApp.getState().setTerminalPanel(projectId, { active: id })
}

export function closeTerminal(id: string): void {
  disposeTerminal(id)
  send({ type: 'terminal.close', id })
}

interface TerminalPanelProps {
  projectId: string
  sessionId: string | null
  cwd: string
  composerKey: string | null
}

export function TerminalPanel({ projectId, sessionId, cwd, composerKey }: TerminalPanelProps) {
  const panel = useApp((s) => s.ui[projectId]?.terminal)
  const setPanel = useApp((s) => s.setTerminalPanel)
  const { here: terminals, elsewhere } = useSessionTerminals(usePanelTerminals(projectId), sessionId)
  const elsewhereIds = elsewhere.flatMap((group) => group.terminals.map((terminal) => terminal.id))
  const elsewhereCount = elsewhereIds.length
  const elsewhereFinished = elsewhere.flatMap((group) => group.terminals.filter(isFinished).map((terminal) => terminal.id))
  const height = panel?.height ?? DEFAULT_TERMINAL_HEIGHT
  const width = panel?.width ?? DEFAULT_TERMINAL_WIDTH
  const right = panel?.side === 'right'
  const active = terminals.find((t) => t.id === panel?.active) ?? terminals[terminals.length - 1] ?? null
  const [opening, setOpening] = useState(false)
  const tabsRef = useRef<HTMLDivElement>(null)
  const finished = terminals.filter(isFinished).map((terminal) => terminal.id)

  // Tabs out of sight: the strip has no scrollbar, so a menu with all of them appears next to it.
  const [overflowing, setOverflowing] = useState(false)
  useEffect(() => {
    const strip = tabsRef.current
    if (!strip) return
    const check = () => setOverflowing(strip.scrollWidth > strip.clientWidth + 1)
    check()
    const observer = new ResizeObserver(check)
    observer.observe(strip)
    return () => observer.disconnect()
  }, [terminals])

  // With many terminals the strip scrolls: the active tab is kept in view, also when the menu takes some of its room.
  useEffect(() => {
    if (!active) return
    tabsRef.current?.querySelector<HTMLElement>(`[data-terminal-id="${CSS.escape(active.id)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active?.id, overflowing])

  /** Closing every terminal hides the panel instead of opening a new one. */
  const closeMany = (ids: string[]) => {
    if (ids.length === 0) return
    if (ids.length >= terminals.length) setPanel(projectId, { open: false, active: null })
    for (const id of ids) closeTerminal(id)
  }

  // Panel opened with no terminals here: one is opened in the session's folder. Only when the panel appears (or the project
  // changes), not when you move to another session with the panel open: that would leave a shell in every session you visit.
  const [checkedFor, setCheckedFor] = useState<string | null>(null)
  const openShell = () => {
    if (opening) return
    setOpening(true)
    void newShell(projectId, sessionId, cwd).finally(() => setOpening(false))
  }
  useEffect(() => {
    setCheckedFor(projectId)
    if (shownPanels.has(projectId)) return
    shownPanels.add(projectId)
    if (terminals.length === 0) openShell()
  }, [projectId])
  // Closed by hand (not just another view): the next time it appears it opens a shell again if there is none.
  useEffect(
    () => () => {
      if (!useApp.getState().ui[projectId]?.terminal?.open) shownPanels.delete(projectId)
    },
    [projectId]
  )

  const startResize = (event: React.PointerEvent) => {
    event.preventDefault()
    const startX = event.clientX
    const startY = event.clientY
    const startHeight = height
    const startWidth = width
    const max = Math.round(window.innerHeight * 0.7)
    const maxWidth = Math.round(window.innerWidth * 0.6)
    const move = (e: PointerEvent) =>
      right
        ? setPanel(projectId, { width: Math.min(maxWidth, Math.max(280, startWidth + startX - e.clientX)) })
        : setPanel(projectId, { height: Math.min(max, Math.max(120, startHeight + startY - e.clientY)) })
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return (
    <section aria-label={t('Terminals')} className={cn('relative flex shrink-0 flex-col border-border bg-background', right ? 'border-l' : 'border-t')} style={right ? { width } : { height }}>
      <div
        role="separator"
        aria-orientation={right ? 'vertical' : 'horizontal'}
        aria-label={t('Resize terminal panel')}
        onPointerDown={startResize}
        className={cn('absolute z-10', right ? 'top-0 bottom-0 -left-1 w-2 cursor-col-resize' : 'right-0 -top-1 left-0 h-2 cursor-row-resize')}
      />
      <div className={cn('flex shrink-0 items-center gap-0.5 border-b border-border px-2 [&_button]:no-drag', right ? 'drag h-11' : 'h-8')}>
        <div ref={tabsRef} role="tablist" aria-label={t('Project terminals')} className="no-scrollbar flex min-w-0 items-center gap-0.5 overflow-x-auto">
          {terminals.map((terminal, index) => {
            const selected = terminal.id === active?.id
            const others = terminals.filter((other) => other.id !== terminal.id).map((other) => other.id)
            const toRight = terminals.slice(index + 1).map((other) => other.id)
            return (
              <ContextMenu key={terminal.id}>
                <ContextMenuTrigger
                  data-terminal-id={terminal.id}
                  className={cn(
                    // A minimum width that always leaves room for part of the title: with many terminals the strip scrolls
                    // instead of squeezing tabs into each other.
                    'group flex h-6 max-w-[200px] shrink items-center gap-1 rounded-md pr-0.5 pl-2 text-xs select-none',
                    terminal.kind === 'service' && terminal.port ? 'min-w-[152px]' : 'min-w-[120px]',
                    selected ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground data-[popup-open]:bg-accent/60'
                  )}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => showTerminal(projectId, terminal.id, active?.id)}
                    title={`${terminal.command ?? terminal.title} · ${terminal.cwd}${terminal.port ? ` · LADDER_PORT ${terminal.port}` : ''}${terminal.state !== 'running' ? ` · ${endedLabel(terminal)}` : ''}`}
                    className="flex min-w-0 flex-1 items-center gap-1.5 outline-none focus-visible:underline"
                  >
                    <TerminalIcon terminal={terminal} />
                    <span className="min-w-0 truncate">{terminal.title}</span>
                    {/* Only services have a port of their own: the others share the folder's, shown once at the end of the bar. */}
                    {terminal.kind === 'service' && terminal.port && <span className="shrink-0 font-mono text-xs text-faint">:{terminal.port}</span>}
                  </button>
                  <button
                    type="button"
                    aria-label={t('Close {title}', { title: terminal.title })}
                    onClick={() => closeMany([terminal.id])}
                    className="grid size-5 shrink-0 place-items-center rounded opacity-60 outline-none hover:bg-background/60 hover:opacity-100 focus-visible:opacity-100"
                  >
                    <X className="size-3" />
                  </button>
                </ContextMenuTrigger>
                <ContextMenuContent>
                  <ContextMenuItem onClick={() => closeMany([terminal.id])}>{t('Close')}</ContextMenuItem>
                  <ContextMenuItem disabled={others.length === 0} onClick={() => closeMany(others)}>
                    {t('Close others')}
                  </ContextMenuItem>
                  <ContextMenuItem disabled={toRight.length === 0} onClick={() => closeMany(toRight)}>
                    {t('Close to the right')}
                  </ContextMenuItem>
                  {finished.length > 0 && <ContextMenuItem onClick={() => closeMany(finished)}>{t('Close finished ({n})', { n: finished.length })}</ContextMenuItem>}
                  {elsewhereCount > 0 && (
                    <ContextMenuItem onClick={() => elsewhereIds.forEach(closeTerminal)}>{t('Close terminals of other sessions ({n})', { n: elsewhereCount })}</ContextMenuItem>
                  )}
                  <ContextMenuSeparator />
                  <ContextMenuItem variant="destructive" onClick={() => closeMany(terminals.map((other) => other.id))}>
                    {t('Close all')}
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            )
          })}
        </div>
        {overflowing && (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={t('All terminals ({n})', { n: terminals.length })}
              title={t('All terminals ({n})', { n: terminals.length })}
              className="inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md px-1.5 text-xs text-muted-foreground tabular-nums outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 data-[popup-open]:bg-accent"
            >
              {terminals.length}
              <ChevronDown aria-hidden className="size-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-auto max-w-80 min-w-56">
              {finished.length > 0 && (
                <>
                  <DropdownMenuItem onClick={() => closeMany(finished)} className="text-sm">
                    {t('Close finished ({n})', { n: finished.length })}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              {terminals.map((terminal) => (
                <DropdownMenuItem
                  key={terminal.id}
                  aria-current={terminal.id === active?.id || undefined}
                  onClick={() => showTerminal(projectId, terminal.id, active?.id)}
                  className={cn('gap-2 text-sm', terminal.id === active?.id && 'font-medium')}
                >
                  <TerminalEntry terminal={terminal} />
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <button
          type="button"
          aria-label={t('New terminal')}
          title={t('New terminal')}
          onClick={() => void newShell(projectId, sessionId, cwd)}
          className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <Plus className="size-3.5" />
        </button>
        {elsewhereCount > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger
              title={t('Terminals of the other sessions')}
              className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 data-[popup-open]:bg-accent"
            >
              <Layers aria-hidden className="size-3" />
              {t('{n} in other sessions', { n: elsewhereCount })}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-auto max-w-80 min-w-56">
              {/* The actions come first: the list can be long. */}
              {elsewhereFinished.length > 0 && elsewhereFinished.length < elsewhereCount && (
                <DropdownMenuItem onClick={() => elsewhereFinished.forEach(closeTerminal)} className="text-sm">
                  {t('Close finished ({n})', { n: elsewhereFinished.length })}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem variant="destructive" onClick={() => elsewhereIds.forEach(closeTerminal)} className="text-sm">
                {t('Close all ({n})', { n: elsewhereCount })}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {elsewhere.map((group) => (
                <DropdownMenuGroup key={group.sessionId}>
                  <DropdownMenuLabel className="truncate">{group.title}</DropdownMenuLabel>
                  {group.terminals.map((terminal) => (
                    <DropdownMenuItem
                      key={terminal.id}
                      // Opens the session it belongs to, with this terminal in front.
                      onClick={() => {
                        setPanel(projectId, { active: terminal.id })
                        useApp.getState().select({ kind: 'session', projectId, sessionId: group.sessionId })
                      }}
                      className="gap-2 text-sm"
                    >
                      <TerminalEntry terminal={terminal} />
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1 whitespace-nowrap pl-1">
          {active && active.state !== 'running' && launched(active) && (
            <button
              type="button"
              onClick={() => send({ type: 'terminal.restart', id: active.id })}
              className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <RotateCcw className="size-3" />
              {t('Restart')}
            </button>
          )}
          {active?.port && active.kind !== 'service' && <span className="font-mono text-xs text-faint">LADDER_PORT {active.port}</span>}
          <button
            type="button"
            aria-label={right ? t('Move terminal to the bottom') : t('Move terminal to the right')}
            title={right ? t('Move terminal to the bottom') : t('Move terminal to the right')}
            onClick={() => setPanel(projectId, { side: right ? 'bottom' : 'right' })}
            className="grid size-6 place-items-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            {right ? <PanelBottom className="size-3.5" /> : <PanelRight className="size-3.5" />}
          </button>
          <button
            type="button"
            aria-label={t('Hide terminal panel')}
            title={t('Hide (⌃`)')}
            onClick={() => setPanel(projectId, { open: false })}
            className="grid size-6 place-items-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            {right ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </button>
        </div>
      </div>
      {active ? (
        <TerminalView key={active.id} id={active.id} composerKey={composerKey} className="flex-1 px-2 pt-1" />
      ) : (
        <div className="grid flex-1 place-items-center text-sm text-muted-foreground">
          {opening || checkedFor !== projectId ? (
            t('Opening a terminal…')
          ) : (
            <div className="flex flex-col items-center gap-2">
              <p>{sessionId ? t('No terminals in this session.') : t('No terminals in this project.')}</p>
              <button type="button" onClick={openShell} className="inline-flex h-7 items-center gap-1.5 rounded-md border border-input px-2 text-xs text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50">
                <Plus className="size-3.5" />
                {t('New terminal')}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
