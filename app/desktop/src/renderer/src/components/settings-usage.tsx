// Settings → Usage: what the agents' tokens would cost at API rates, by agent, project and model, with a bar per day
// (per hour over 24 hours). The host reads the agents' own logs, so sessions outside Ladder count too.
import { useEffect, useRef, useState } from 'react'
import type { UsageAgent, UsageRange, UsageReport } from '@shared/protocol'
import { localeTag, plural, t } from '@shared/i18n'
import { DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { AgentMark } from '@/components/agent-mark'
import { Spinner } from '@/components/chat/bits'
import { request } from '@/lib/host-client'
import { cn } from '@/lib/utils'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

type Metric = 'cost' | 'tokens'

const RANGES: { id: UsageRange; label: string }[] = [
  { id: '24h', label: '24h' },
  { id: '7d', label: '7d' },
  { id: '30d', label: '30d' },
  { id: '90d', label: '90d' }
]
const AGENT_NAME: Record<UsageAgent, string> = { 'claude-code': 'Claude Code', codex: 'Codex' }
// Claude Code in the accent, Codex in the muted tone: two series that read apart in every theme, also in grayscale.
const AGENT_COLOR: Record<UsageAgent, string> = { 'claude-code': 'bg-chart-1', codex: 'bg-chart-2' }
const AGENT_ORDER: UsageAgent[] = ['claude-code', 'codex']
const PROJECTS_SHOWN = 8

const usd = (value: number) => new Intl.NumberFormat(localeTag(), { style: 'currency', currency: 'USD', maximumFractionDigits: value >= 1000 ? 0 : 2 }).format(value)
const compact = (value: number) => new Intl.NumberFormat(localeTag(), { notation: 'compact', maximumFractionDigits: 1 }).format(value)
const percent = (part: number, whole: number) => (whole > 0 ? new Intl.NumberFormat(localeTag(), { style: 'percent', maximumFractionDigits: part / whole < 0.01 ? 1 : 0 }).format(part / whole) : '')

export function UsageSection() {
  const [range, setRange] = useState<UsageRange>('30d')
  const [metric, setMetric] = useState<Metric>('cost')
  const [report, setReport] = useState<UsageReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const asked = useRef(0)

  useEffect(() => {
    const id = ++asked.current
    setLoading(true)
    request<UsageReport>({ type: 'usage.report', range })
      .then((data) => {
        if (id !== asked.current) return
        setReport(data)
        setError(null)
      })
      .catch((e: Error) => id === asked.current && setError(e.message))
      .finally(() => id === asked.current && setLoading(false))
  }, [range])

  const value = (cost: number | null, tokens: number) => (metric === 'cost' ? (cost === null ? '–' : usd(cost)) : compact(tokens))
  const total = report ? (metric === 'cost' ? report.totalCostUsd : report.totalTokens) : 0

  return (
    <>
      <DialogTitle className="text-xl font-semibold">{t('Usage')}</DialogTitle>
      <DialogDescription className="mt-1 max-w-[62ch] text-sm text-muted-foreground">
        {t('What the agents’ tokens would cost at API prices, read from their logs on this Mac: sessions started outside Ladder count too. Your plan bills differently.')}
      </DialogDescription>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Segmented label={t('Period')} value={range} options={RANGES} onChange={setRange} />
        <Segmented
          label={t('Show')}
          value={metric}
          options={[
            { id: 'cost', label: t('Cost') },
            { id: 'tokens', label: t('Tokens') }
          ]}
          onChange={setMetric}
        />
        {loading && report && <Spinner label={t('Updating')} />}
      </div>

      {error && <p className="mt-6 text-sm text-destructive">{error}</p>}
      {!report && loading && !error && (
        <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner label={t('Reading the agents’ logs')} />
          {t('Reading the agents’ logs. The first time it takes a few seconds.')}
        </p>
      )}

      {report && (
        <div className={cn('mt-6 flex flex-col gap-8', loading && 'opacity-70')}>
          {/* Top: the total and the agents beside the chart, so the bars sit next to the numbers they add up to. */}
          <div className="grid items-start gap-8 @[820px]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <div className="flex min-w-0 flex-col gap-5">
              <div>
                <p className="text-xs text-muted-foreground">{metric === 'cost' ? t('Cost at API prices') : t('Tokens')}</p>
                <p className="mt-1 text-3xl font-semibold tabular-nums">{metric === 'cost' ? usd(total) : compact(total)}</p>
                {metric === 'cost' && <p className="mt-1 text-xs text-muted-foreground">{t('{tokens} tokens in all', { tokens: compact(report.totalTokens) })}</p>}
              </div>
              <Breakdown title={t('Agents')}>
                {report.agents.length === 0 && <EmptyRow text={t('No usage in this period.')} />}
                {report.agents.map((agent) => (
                  <Row
                    key={agent.agent}
                    leading={<span aria-hidden className={cn('size-2 shrink-0 rounded-full', AGENT_COLOR[agent.agent])} />}
                    icon={<AgentMark agent={agent.agent} size={14} />}
                    label={AGENT_NAME[agent.agent]}
                    value={value(agent.unpricedTokens === agent.tokens ? null : agent.costUsd, agent.tokens)}
                    detail={
                      metric === 'tokens'
                        ? percent(agent.tokens, report.totalTokens)
                        : agent.unpricedTokens === agent.tokens
                          ? `${t('price not known')} · ${compact(agent.tokens)} ${t('tokens')}`
                          : `${percent(agent.costUsd, report.totalCostUsd)} · ${compact(agent.tokens)} ${t('tokens')}`
                    }
                  />
                ))}
              </Breakdown>
            </div>
            <section aria-label={report.bucketMs < 86_400_000 ? t('Per hour') : t('Per day')} className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <h3 className="text-sm font-semibold">{report.bucketMs < 86_400_000 ? t('Per hour') : t('Per day')}</h3>
                <Legend agents={AGENT_ORDER.filter((agent) => report.agents.some((a) => a.agent === agent))} />
              </div>
              <Chart report={report} metric={metric} />
            </section>
          </div>

          {/* Below: where the usage went, side by side. */}
          <div className="grid items-start gap-8 @[820px]:grid-cols-2">
            <Breakdown title={t('Projects')}>
              {report.projects.length === 0 && <EmptyRow text={t('No usage in this period.')} />}
              {report.projects.slice(0, PROJECTS_SHOWN).map((project) => (
                <Row
                  key={project.projectId ?? 'outside'}
                  label={project.projectId ? project.name : t('Outside Ladder projects')}
                  muted={!project.projectId}
                  value={value(project.costUsd, project.tokens)}
                  detail={percent(metric === 'cost' ? project.costUsd : project.tokens, total)}
                />
              ))}
              {report.projects.length > PROJECTS_SHOWN && <EmptyRow text={plural(report.projects.length - PROJECTS_SHOWN, '1 more project', '{n} more projects')} />}
            </Breakdown>
            <Breakdown title={t('Models')}>
              {report.models.length === 0 && <EmptyRow text={t('No usage in this period.')} />}
              {report.models.map((model) => (
                <Row key={`${model.agent}:${model.model}`} icon={<AgentMark agent={model.agent} size={12} />} label={model.model} mono value={value(model.costUsd, model.tokens)} detail={model.costUsd === null && metric === 'cost' ? t('price not known') : compact(model.tokens)} />
              ))}
            </Breakdown>
          </div>

          {report.unpricedTokens > 0 && metric === 'cost' && (
            <p className="max-w-[62ch] text-xs text-muted-foreground">
              {t('{tokens} tokens are counted without a cost: Ladder doesn’t know the API prices of those models.', { tokens: compact(report.unpricedTokens) })}
            </p>
          )}
        </div>
      )}
    </>
  )
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg bg-muted p-0.5">
      {options.map((option, index) => {
        const selected = option.id === value
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.id)}
            onKeyDown={(event) => {
              const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
              if (!step) return
              event.preventDefault()
              const next = options[(index + step + options.length) % options.length]
              onChange(next.id)
              ;(event.currentTarget.parentElement?.children[(index + step + options.length) % options.length] as HTMLElement | undefined)?.focus()
            }}
            className={cn(
              'h-7 rounded-md px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
              selected ? 'bg-background font-medium text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

function Breakdown({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <div className="flex flex-col divide-y divide-border rounded-lg border border-border">{children}</div>
    </section>
  )
}

function Row({ leading, icon, label, value, detail, muted, mono }: { leading?: React.ReactNode; icon?: React.ReactNode; label: string; value: string; detail?: string; muted?: boolean; mono?: boolean }) {
  return (
    <div className="flex min-h-10 items-center gap-2 px-3 py-1.5">
      {leading}
      {icon}
      <span className={cn('min-w-0 flex-1 truncate text-sm', muted && 'text-muted-foreground', mono && 'font-mono text-xs')} title={label}>
        {label}
      </span>
      <span className="flex shrink-0 flex-col items-end">
        <span className="text-sm font-medium tabular-nums">{value}</span>
        {detail && <span className="text-xs text-muted-foreground tabular-nums">{detail}</span>}
      </span>
    </div>
  )
}

function EmptyRow({ text }: { text: string }) {
  return <p className="px-3 py-2 text-xs text-muted-foreground">{text}</p>
}

/** Stacked bars, one per day (or hour): Claude Code below, Codex above. Hovering a bar shows its date and the value of each agent. */
function Chart({ report, metric }: { report: UsageReport; metric: Metric }) {
  const [hovered, setHovered] = useState<number | null>(null)
  const hourly = report.bucketMs < 86_400_000
  const amount = (bar: UsageReport['series'][number], agent: UsageAgent) => (metric === 'cost' ? bar.costUsd[agent] : bar.tokens[agent])
  const peak = Math.max(0, ...report.series.map((bar) => AGENT_ORDER.reduce((sum, agent) => sum + amount(bar, agent), 0)))
  const when = (at: number) =>
    new Date(at).toLocaleString(localeTag(), hourly ? { weekday: 'short', hour: '2-digit', minute: '2-digit' } : { weekday: 'short', day: 'numeric', month: 'short' })
  const axis = (at: number) => new Date(at).toLocaleString(localeTag(), hourly ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short' })
  const shown = (n: number) => (metric === 'cost' ? usd(n) : compact(n))
  const agents = AGENT_ORDER.filter((agent) => report.agents.some((a) => a.agent === agent))
  const first = report.series[0]
  const last = report.series[report.series.length - 1]
  const active = hovered !== null ? report.series[hovered] : null
  return (
    <div className="mt-3 rounded-lg border border-border bg-muted/20 px-3 pt-4 pb-3">
      <div className="relative h-56 border-b border-border" onMouseLeave={() => setHovered(null)}>
        <div role="img" aria-label={t('Usage per period, highest {max}', { max: shown(peak) })} className="relative flex h-full items-end gap-[2px]">
          {report.series.map((bar, index) => {
            const sum = AGENT_ORDER.reduce((s, agent) => s + amount(bar, agent), 0)
            return (
              <div
                key={bar.at}
                onMouseEnter={() => setHovered(index)}
                className={cn('flex h-full min-w-0 flex-1 flex-col-reverse rounded-t-[3px]', hovered === index && 'bg-accent/60')}
              >
                {peak > 0 &&
                  AGENT_ORDER.map((agent) => {
                    const part = amount(bar, agent)
                    return part > 0 ? <div key={agent} className={cn('w-full last:rounded-t-[3px]', AGENT_COLOR[agent], hovered !== null && hovered !== index && 'opacity-60')} style={{ height: `${(part / peak) * 100}%`, minHeight: sum > 0 ? 1 : 0 }} /> : null
                  })}
              </div>
            )
          })}
        </div>
        {active && hovered !== null && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 min-w-36 rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md"
            style={hovered < report.series.length / 2 ? { left: `calc(${((hovered + 1) / report.series.length) * 100}% + 6px)` } : { right: `calc(${(1 - hovered / report.series.length) * 100}% + 6px)` }}
          >
            <p className="font-medium">{when(active.at)}</p>
            {agents.map((agent) => (
              <p key={agent} className="mt-0.5 flex items-center gap-1.5">
                <span aria-hidden className={cn('size-2 shrink-0 rounded-full', AGENT_COLOR[agent])} />
                <span className="min-w-0 flex-1 text-muted-foreground">{AGENT_NAME[agent]}</span>
                <span className="tabular-nums">{shown(amount(active, agent))}</span>
              </p>
            ))}
            {agents.length > 1 && (
              <p className="mt-1 flex justify-between border-t border-border pt-1 font-medium">
                <span>{t('Total')}</span>
                <span className="tabular-nums">{shown(agents.reduce((sum, agent) => sum + amount(active, agent), 0))}</span>
              </p>
            )}
          </div>
        )}
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-muted-foreground tabular-nums">
        <span>{first ? axis(first.at) : ''}</span>
        <span>{last ? axis(last.at) : ''}</span>
      </div>
    </div>
  )
}

const LEGEND_SHOWN = 3

/** Legend of the chart series: up to three, the others in a "+N" whose tooltip names them. */
function Legend({ agents }: { agents: UsageAgent[] }) {
  const shown = agents.slice(0, LEGEND_SHOWN)
  const rest = agents.slice(LEGEND_SHOWN)
  const item = (agent: UsageAgent) => (
    <span key={agent} className="flex items-center gap-1.5">
      <span aria-hidden className={cn('size-2 rounded-full', AGENT_COLOR[agent])} />
      {AGENT_NAME[agent]}
    </span>
  )
  return (
    <div className="ml-auto flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
      {shown.map(item)}
      {rest.length > 0 && (
        <Tooltip>
          <TooltipTrigger render={<button type="button" />} className="rounded-[4px] tabular-nums outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
            +{rest.length}
          </TooltipTrigger>
          <TooltipContent>
            <span className="flex flex-col gap-1">{rest.map(item)}</span>
          </TooltipContent>
        </Tooltip>
      )}
    </div>
  )
}
