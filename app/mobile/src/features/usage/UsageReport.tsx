// "Usage" screen: what the agents' tokens would cost at API prices, read by the Mac from the agents' own logs. Period and
// cost/tokens on top, then the total, a bar per day (per hour over 24 hours) and where the usage went: agents, projects, models.
import { Stack } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, RefreshControl, ScrollView, View } from 'react-native'
import { localeTag, plural, t } from '@shared/i18n'
import type { UsageAgent, UsageRange, UsageReport as Report } from '@shared/protocol'
import { canAct, request } from '@/host/controller'
import { explain } from '@/host/actions'
import { useApp } from '@/store/app'
import { useTheme } from '@/theme/theme'
import { RADIUS } from '@/theme/type'
import { AgentMark } from '@/ui/AgentMark'
import { Segmented } from '@/ui/Segmented'
import { Text } from '@/ui/Text'

type Metric = 'cost' | 'tokens'

const AGENT_NAME: Record<UsageAgent, string> = { 'claude-code': 'Claude Code', codex: 'Codex' }
const AGENT_ORDER: UsageAgent[] = ['claude-code', 'codex']
const PROJECTS_SHOWN = 6
const DAY_MS = 86_400_000

const usd = (value: number) => new Intl.NumberFormat(localeTag(), { style: 'currency', currency: 'USD', maximumFractionDigits: value >= 1000 ? 0 : 2 }).format(value)
// Hermes ignores `notation: 'compact'` and prints the full number with a decimal: the short forms are built here.
const compact = (value: number) => {
  const num = (n: number, digits: number) => new Intl.NumberFormat(localeTag(), { maximumFractionDigits: digits }).format(n)
  const abs = Math.abs(value)
  if (abs >= 1e9) return t('{n}B', { n: num(value / 1e9, 1) })
  if (abs >= 1e6) return t('{n}M', { n: num(value / 1e6, 1) })
  if (abs >= 1e4) return t('{n}K', { n: num(value / 1e3, 0) })
  return num(value, 0)
}
const percent = (part: number, whole: number) => (whole > 0 ? new Intl.NumberFormat(localeTag(), { style: 'percent', maximumFractionDigits: 0 }).format(part / whole) : '')

export function UsageReportScreen() {
  const { c } = useTheme()
  const online = useApp((s) => canAct(s.conn))
  const [range, setRange] = useState<UsageRange>('30d')
  const [metric, setMetric] = useState<Metric>('cost')
  const [report, setReport] = useState<Report | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const asked = useRef(0)

  const load = useCallback(async () => {
    const id = ++asked.current
    setLoading(true)
    try {
      const data = await request<Report>({ type: 'usage.report', range })
      if (id === asked.current) {
        setReport(data)
        setError(null)
      }
    } catch (e) {
      if (id === asked.current) setError(explain(e))
    } finally {
      if (id === asked.current) setLoading(false)
    }
  }, [range])

  useEffect(() => {
    if (online) void load()
  }, [online, load])

  const value = (cost: number | null, tokens: number) => (metric === 'cost' ? (cost === null ? '–' : usd(cost)) : compact(tokens))
  const total = report ? (metric === 'cost' ? report.totalCostUsd : report.totalTokens) : 0
  const agentColor = (agent: UsageAgent) => (agent === 'claude-code' ? c.accent : c.textMuted)

  return (
    <>
      <Stack.Screen options={{ title: t('Usage') }} />
      <ScrollView
        style={{ backgroundColor: c.background }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 20 }}
        refreshControl={<RefreshControl refreshing={loading && !!report} onRefresh={() => void load()} tintColor={c.textMuted} />}
      >
        <Text variant="body" tone="muted">
          {t('What your agents’ tokens would cost at API prices, read by your Mac from their logs. Your plan bills differently.')}
        </Text>
        <View style={{ gap: 8 }}>
          <Segmented
            label={t('Period')}
            value={range}
            onChange={setRange}
            options={[
              { id: '24h', label: '24h' },
              { id: '7d', label: '7d' },
              { id: '30d', label: '30d' },
              { id: '90d', label: '90d' }
            ]}
          />
          <Segmented
            label={t('Show')}
            value={metric}
            onChange={setMetric}
            options={[
              { id: 'cost', label: t('Cost') },
              { id: 'tokens', label: t('Tokens') }
            ]}
          />
        </View>

        {error ? (
          <Text variant="body" tone="error">
            {error}
          </Text>
        ) : null}
        {!report && !error ? (
          <Text variant="body" tone="muted">
            {loading ? t('Reading the agents’ logs. The first time it takes a few seconds.') : t('Connect to your Mac to see the usage.')}
          </Text>
        ) : null}

        {report ? (
          <>
            <View style={{ gap: 2, opacity: loading ? 0.6 : 1 }}>
              <Text variant="caption" tone="muted">
                {metric === 'cost' ? t('Cost at API prices') : t('Tokens')}
              </Text>
              <Text variant="display" style={{ fontSize: 36, lineHeight: 42 }}>
                {metric === 'cost' ? usd(total) : compact(total)}
              </Text>
              {metric === 'cost' ? (
                <Text variant="caption" tone="muted">
                  {t('{tokens} tokens in all', { tokens: compact(report.totalTokens) })}
                </Text>
              ) : null}
            </View>

            <Bars report={report} metric={metric} colorOf={agentColor} format={(n) => (metric === 'cost' ? usd(n) : compact(n))} />

            <Section title={t('Agents')}>
              {report.agents.length === 0 ? <Empty text={t('No usage in this period.')} /> : null}
              {report.agents.map((a) => (
                <Line
                  key={a.agent}
                  leading={<View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: agentColor(a.agent) }} />}
                  icon={<AgentMark agent={a.agent} size={14} />}
                  label={AGENT_NAME[a.agent]}
                  value={value(a.unpricedTokens === a.tokens ? null : a.costUsd, a.tokens)}
                  detail={metric === 'cost' ? `${a.unpricedTokens === a.tokens ? t('price not known') : percent(a.costUsd, report.totalCostUsd)} · ${compact(a.tokens)} ${t('tokens')}` : percent(a.tokens, report.totalTokens)}
                />
              ))}
            </Section>

            <Section title={t('Projects')}>
              {report.projects.slice(0, PROJECTS_SHOWN).map((p) => (
                <Line key={p.projectId ?? 'outside'} label={p.projectId ? p.name : t('Outside Ladder projects')} muted={!p.projectId} value={value(p.costUsd, p.tokens)} detail={percent(metric === 'cost' ? p.costUsd : p.tokens, total)} />
              ))}
              {report.projects.length > PROJECTS_SHOWN ? <Empty text={plural(report.projects.length - PROJECTS_SHOWN, '1 more project', '{n} more projects')} /> : null}
            </Section>

            <Section title={t('Models')}>
              {report.models.map((m) => (
                <Line key={`${m.agent}:${m.model}`} icon={<AgentMark agent={m.agent} size={12} />} label={m.model} mono value={value(m.costUsd, m.tokens)} detail={m.costUsd === null && metric === 'cost' ? t('price not known') : compact(m.tokens)} />
              ))}
            </Section>
          </>
        ) : null}
      </ScrollView>
    </>
  )
}

/** One bar per day (or hour), Claude Code below and Codex above. Tapping a bar shows its numbers above the chart. */
function Bars({ report, metric, colorOf, format }: { report: Report; metric: Metric; colorOf: (agent: UsageAgent) => string; format: (n: number) => string }) {
  const { c } = useTheme()
  const [picked, setPicked] = useState<number | null>(null)
  const hourly = report.bucketMs < DAY_MS
  const amount = (bar: Report['series'][number], agent: UsageAgent) => (metric === 'cost' ? bar.costUsd[agent] : bar.tokens[agent])
  const sums = useMemo(() => report.series.map((bar) => AGENT_ORDER.reduce((s, a) => s + amount(bar, a), 0)), [report, metric]) // eslint-disable-line react-hooks/exhaustive-deps
  const peak = Math.max(0, ...sums)
  const when = (at: number) => new Date(at).toLocaleString(localeTag(), hourly ? { weekday: 'short', hour: '2-digit', minute: '2-digit' } : { weekday: 'short', day: 'numeric', month: 'short' })
  const short = (at: number) => new Date(at).toLocaleString(localeTag(), hourly ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short' })
  const active = picked !== null ? report.series[picked] : null
  const first = report.series[0]
  const last = report.series[report.series.length - 1]
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Text variant="title">{hourly ? t('Per hour') : t('Per day')}</Text>
        {active ? (
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {`${when(active.at)} · ${format(sums[picked!])}`}
          </Text>
        ) : null}
      </View>
      <View style={{ height: 160, flexDirection: 'row', alignItems: 'flex-end', gap: 2, borderBottomWidth: 1, borderBottomColor: c.border, paddingBottom: 1 }}>
        {report.series.map((bar, index) => (
          <Pressable
            key={bar.at}
            onPress={() => setPicked(picked === index ? null : index)}
            accessibilityRole="button"
            accessibilityLabel={`${when(bar.at)}: ${format(sums[index])}`}
            style={{ flex: 1, height: '100%', flexDirection: 'column-reverse', borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: picked === index ? c.surface : 'transparent' }}
          >
            {peak > 0
              ? AGENT_ORDER.map((agent, k) => {
                  const part = amount(bar, agent)
                  if (part <= 0) return null
                  const top = AGENT_ORDER.slice(k + 1).every((a) => amount(bar, a) <= 0)
                  return <View key={agent} style={{ height: `${(part / peak) * 100}%`, minHeight: 1, backgroundColor: colorOf(agent), opacity: picked !== null && picked !== index ? 0.55 : 1, borderTopLeftRadius: top ? 3 : 0, borderTopRightRadius: top ? 3 : 0 }} />
                })
              : null}
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="caption" tone="muted">
          {first ? short(first.at) : ''}
        </Text>
        <Text variant="caption" tone="muted">
          {last ? short(last.at) : ''}
        </Text>
      </View>
      {active ? (
        <View style={{ backgroundColor: c.surface, borderRadius: RADIUS.md, padding: 12, gap: 4 }}>
          {AGENT_ORDER.filter((a) => report.agents.some((x) => x.agent === a)).map((agent) => (
            <View key={agent} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colorOf(agent) }} />
              <Text variant="body" tone="muted" style={{ flex: 1 }}>
                {AGENT_NAME[agent]}
              </Text>
              <Text variant="body">{format(amount(active, agent))}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { c } = useTheme()
  return (
    <View style={{ gap: 8 }}>
      <Text variant="title">{title}</Text>
      <View style={{ backgroundColor: c.surface, borderRadius: RADIUS.lg, overflow: 'hidden' }}>{children}</View>
    </View>
  )
}

function Line({ leading, icon, label, value, detail, muted, mono }: { leading?: React.ReactNode; icon?: React.ReactNode; label: string; value: string; detail?: string; muted?: boolean; mono?: boolean }) {
  const { c } = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: c.border }}>
      {leading}
      {icon}
      <Text variant={mono ? 'code' : 'body'} tone={muted ? 'muted' : 'default'} numberOfLines={1} style={{ flex: 1 }}>
        {label}
      </Text>
      <View style={{ alignItems: 'flex-end' }}>
        <Text variant="body">{value}</Text>
        {detail ? (
          <Text variant="caption" tone="muted">
            {detail}
          </Text>
        ) : null}
      </View>
    </View>
  )
}

function Empty({ text }: { text: string }) {
  return (
    <Text variant="caption" tone="muted" style={{ paddingHorizontal: 14, paddingVertical: 11 }}>
      {text}
    </Text>
  )
}
