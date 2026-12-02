// System rows for background sub-agents: "waiting for N agents" below the last turn
// and the end of agents with the coordinator stopped (row with "Continue").
import { Bot, CornerDownRight, SquareTerminal } from 'lucide-react'
import { memo, useEffect, useState } from 'react'
import { plural, t } from '@shared/i18n'
import { Button } from '@/components/ui/button'
import { Spinner } from './bits'
import { useChatActions } from './chat-context'
import type { AgentsFinishedItem } from './turns'

/**
 * The coordinator is stopped but work it started goes on: background agents (it waits for them, not for you) and
 * commands it left running. A command can also be a server that never ends, so it is described as running, not awaited.
 */
export function WaitingAgentsLine({ count, commands = 0 }: { count: number; commands?: number }) {
  const parts = [
    count > 0 ? plural(count, 'Waiting for 1 background agent', 'Waiting for {n} background agents') : null,
    commands > 0 ? plural(commands, '1 command running in the background', '{n} commands running in the background') : null
  ].filter(Boolean)
  return (
    <div role="status" className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
      {count > 0 ? <Spinner label={t('Running')} /> : <SquareTerminal aria-hidden className="size-3.5 shrink-0 text-running" strokeWidth={1.9} />}
      <span className="min-w-0 truncate">{parts.join(' · ')}</span>
    </div>
  )
}

/** After the click the button stays off until the host updates the row; if it does not, it turns back on after a few seconds. */
const RETRY_AFTER_MS = 4000

function ContinueButton({ itemId }: { itemId: string }) {
  const { continueSession } = useChatActions()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!pending) return
    const id = window.setTimeout(() => setPending(false), RETRY_AFTER_MS)
    return () => window.clearTimeout(id)
  }, [pending])
  if (!continueSession) return null
  const run = () => {
    if (pending) return
    setPending(true)
    setError(null)
    continueSession(itemId).catch((e: unknown) => {
      setPending(false)
      setError(e instanceof Error ? e.message : t('Couldn’t continue the session.'))
    })
  }
  return (
    <>
      <Button type="button" size="sm" variant="secondary" disabled={pending} aria-busy={pending} onClick={run} className="ml-auto h-7 shrink-0 text-sm font-medium">
        {t('Continue')}
      </Button>
      {error ? (
        <p role="alert" className="basis-full pl-[22px] text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </>
  )
}

/** End of background sub-agents. 'dismissed' is not shown; 'resumed' disappears if the turn opened by the agent already has its row. */
export const AgentsFinishedLine = memo(function AgentsFinishedLine({ item, hideResumed }: { item: AgentsFinishedItem; hideResumed: boolean }) {
  if (item.state === 'dismissed') return null
  if (item.state === 'resumed' && hideResumed) return null

  if (item.state === 'continued') {
    return (
      <div data-item-id={item.id} className="flex min-w-0 items-start gap-2 text-sm leading-[1.5] text-muted-foreground">
        <CornerDownRight aria-hidden className="mt-[2px] size-[14px] shrink-0" strokeWidth={1.9} />
        <p className="min-w-0">{t('Continued')}</p>
      </div>
    )
  }

  if (item.state === 'resumed') {
    return (
      <div data-item-id={item.id} className="flex min-w-0 items-start gap-2 text-sm leading-[1.5] text-muted-foreground">
        <Bot aria-hidden className="mt-[2px] size-[14px] shrink-0" strokeWidth={1.8} />
        <p className="min-w-0 break-words">
          {plural(item.finished, 'The agent picked up after 1 background agent finished', 'The agent picked up after {n} background agents finished')}
        </p>
      </div>
    )
  }

  return (
    <div data-item-id={item.id} role="group" aria-label={t('Background agents finished')} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <div className="flex min-w-0 items-center gap-2 text-sm leading-[1.5] text-muted-foreground">
        <Bot aria-hidden className="size-[14px] shrink-0" strokeWidth={1.8} />
        <p className="min-w-0 break-words">
          {plural(item.finished, '1 background agent finished', '{n} background agents finished')}
          {item.failed > 0 ? (
            <span className="text-destructive">
              {' · '}
              {plural(item.failed, '1 failed', '{n} failed')}
            </span>
          ) : null}
        </p>
      </div>
      <ContinueButton itemId={item.id} />
      <p className="basis-full pl-[22px] text-xs text-muted-foreground">{t('The agent didn’t start again on its own, so it’s waiting for you.')}</p>
    </div>
  )
})
