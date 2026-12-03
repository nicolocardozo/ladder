// Chat cards for executable plans and plan limits. The plan card shows where the plan stands and opens the plan screen;
// the limit card proposes continuing with another agent (or going back) right in the chat, like the Mac's.
import { useRouter } from 'expo-router'
import { memo, useEffect, useState } from 'react'
import { Pressable, View } from 'react-native'
import { t } from '@shared/i18n'
import type { AgentId } from '@shared/protocol'
import type { PlanState, PlanTaskStatus } from '@shared/plan'
import { explain } from '@/host/actions'
import { canAct, request } from '@/host/controller'
import { openSession } from '@/lib/nav'
import type { LimitRowItem } from '@/lib/turns'
import { useApp } from '@/store/app'
import { useTheme } from '@/theme/theme'
import { RADIUS } from '@/theme/type'
import { AgentMark } from '@/ui/AgentMark'
import { Button } from '@/ui/Button'
import { Icon } from '@/ui/Icon'
import { StateGlyph } from '@/ui/StateGlyph'
import { Text } from '@/ui/Text'

const FALLBACK_NAME: Record<string, string> = { 'claude-code': 'Claude Code', codex: 'Codex' }

export function useAgentName(agent: AgentId | null): string {
  const name = useApp((s) => (agent ? s.agents.find((a) => a.agent === agent)?.name : undefined))
  return agent ? (name ?? FALLBACK_NAME[agent] ?? agent.replace(/^acp:/, '')) : ''
}

/** The plan from the store, read again from the Mac on each connection: events missed while offline would leave it stale. */
export function usePlan(planId: string): { plan: PlanState | null; error: string | null } {
  const plan = useApp((s) => s.plans[planId] ?? null)
  const online = useApp((s) => canAct(s.conn))
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!online) return
    let live = true
    request<PlanState>({ type: 'plan.get', planId })
      .then((p) => {
        if (!live) return
        useApp.getState().setPlan(p)
        setError(null)
      })
      .catch((e) => live && setError(explain(e)))
    return () => {
      live = false
    }
  }, [online, planId])
  return { plan, error }
}

export function planStatusLabel(plan: PlanState): string {
  switch (plan.status) {
    case 'review':
      return t('Waiting for your approval')
    case 'running':
      return t('Running')
    case 'paused':
      return t('Paused')
    case 'completed':
      return t('Completed')
    case 'stopped':
      return t('Stopped')
    default:
      return t('Replaced by a newer plan')
  }
}

export function taskGlyph(status: PlanTaskStatus): 'running' | 'waiting' | 'error' | 'queued' | 'idle' | 'done' {
  if (status === 'running') return 'running'
  if (status === 'completed') return 'done'
  if (status === 'failed' || status === 'blocked' || status === 'interrupted') return 'error'
  if (status === 'queued') return 'queued'
  return 'idle'
}

export const PlanCard = memo(function PlanCard({ planId }: { planId: string }) {
  const { c } = useTheme()
  const router = useRouter()
  const { plan, error } = usePlan(planId)
  if (!plan) {
    return error ? (
      <Text variant="caption" tone="muted" style={{ paddingHorizontal: 24, paddingVertical: 6, textAlign: 'center' }}>
        {error}
      </Text>
    ) : null
  }
  const done = plan.runs.filter((r) => r.status === 'completed' || r.status === 'skipped').length
  const total = plan.plan.tasks.length
  const needsYou = plan.status === 'review' || plan.status === 'paused'
  const tone = needsYou ? c.waiting : plan.status === 'running' ? c.running : c.textMuted
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/plan', params: { planId } })}
      accessibilityRole="button"
      accessibilityLabel={`${t('Plan details')}: ${plan.plan.goal}. ${planStatusLabel(plan)}`}
      style={({ pressed }) => ({ marginHorizontal: 16, marginVertical: 6, padding: 14, borderRadius: RADIUS.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: needsYou ? c.waiting : c.border, gap: 10, opacity: pressed ? 0.75 : 1 })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="list" size={16} color={tone} />
        <Text variant="label" style={{ color: tone, flex: 1 }}>
          {planStatusLabel(plan)}
        </Text>
        <Text variant="caption" tone="muted">
          {t('{done} of {total}', { done, total })}
        </Text>
        <Icon name="chevron-right" size={14} color={c.textMuted} />
      </View>
      <Text variant="title" numberOfLines={2}>
        {plan.plan.goal}
      </Text>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {plan.plan.tasks.map((task) => {
          const run = plan.runs.find((r) => r.taskId === task.id)
          const status = run?.status ?? 'pending'
          const color = status === 'completed' ? c.success : status === 'running' ? c.running : status === 'failed' || status === 'blocked' ? c.error : c.border
          return <View key={task.id} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: color }} />
        })}
      </View>
      {plan.pause ? (
        <Text variant="caption" tone="waiting" numberOfLines={2}>
          {plan.pause.message}
        </Text>
      ) : null}
    </Pressable>
  )
})

function clock(seconds: number): string {
  return new Date(seconds * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export const LimitCard = memo(function LimitCard({ sessionId, item }: { sessionId: string; item: LimitRowItem }) {
  const { c } = useTheme()
  const router = useRouter()
  const online = useApp((s) => canAct(s.conn))
  const agent = useAgentName(item.agent)
  const target = useAgentName(item.target)
  const [busy, setBusy] = useState<'switch' | 'return' | 'dismiss' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const respond = async (action: 'switch' | 'return' | 'dismiss') => {
    setBusy(action)
    setError(null)
    try {
      await request({ type: 'session.limit.respond', sessionId, itemId: item.id, action, ...(action === 'switch' && item.target ? { agent: item.target } : {}) })
    } catch (e) {
      setError(explain(e))
    } finally {
      setBusy(null)
    }
  }

  const reached = item.phase === 'reached'
  const title = reached ? t('{agent} reached its {window}', { agent, window: t(item.window).toLowerCase() }) : t('The {agent} limit has reset', { agent })
  const resets = reached && item.resetsAt ? t('It resets at {time}.', { time: clock(item.resetsAt) }) : null
  const outcome =
    item.state === 'switched' ? t('Continued with {agent}.', { agent: target || t('another agent') }) : item.state === 'returned' ? t('Went back to {agent}.', { agent }) : item.state === 'dismissed' ? t('Dismissed.') : item.state === 'error' ? (item.error ?? t('Something went wrong.')) : null

  return (
    <View style={{ marginHorizontal: 16, marginVertical: 6, padding: 14, borderRadius: RADIUS.lg, backgroundColor: c.surface, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ marginTop: 2 }}>
          {item.state === 'proposed' ? <StateGlyph state="waiting" size={16} /> : item.state === 'error' ? <StateGlyph state="error" size={16} /> : <Icon name="check" size={16} color={c.textMuted} strokeWidth={2.2} />}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="body">{title}</Text>
          {resets ? (
            <Text variant="caption" tone="muted">
              {resets}
            </Text>
          ) : null}
          {outcome ? (
            <Text variant="caption" tone={item.state === 'error' ? 'error' : 'muted'}>
              {outcome}
            </Text>
          ) : null}
          {error ? (
            <Text variant="caption" tone="error">
              {error}
            </Text>
          ) : null}
        </View>
      </View>
      {item.state === 'proposed' ? (
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {reached && item.target ? (
            <Button label={t('Continue with {agent}', { agent: target })} variant="primary" loading={busy === 'switch'} disabled={!online || busy !== null} onPress={() => void respond('switch')} style={{ minHeight: 38, paddingHorizontal: 14 }} />
          ) : null}
          {!reached ? <Button label={t('Go back to {agent}', { agent })} variant="primary" loading={busy === 'return'} disabled={!online || busy !== null} onPress={() => void respond('return')} style={{ minHeight: 38, paddingHorizontal: 14 }} /> : null}
          <Button label={t('Dismiss')} variant="quiet" loading={busy === 'dismiss'} disabled={!online || busy !== null} onPress={() => void respond('dismiss')} style={{ minHeight: 38, paddingHorizontal: 10 }} />
        </View>
      ) : item.peerSessionId && (item.state === 'switched' || item.state === 'returned') ? (
        <Pressable onPress={() => openSession(router, item.peerSessionId!)} accessibilityRole="button" hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {item.state === 'switched' && item.target ? <AgentMark agent={item.target} size={14} /> : null}
          <Text variant="label" tone="accent">
            {t('Open the session')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  )
})
