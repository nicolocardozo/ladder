// Plan screen: goal, tasks with who runs them and how far they are, and what the plan needs from you. Approve (in the main
// folder or in a worktree), the pause choices (continue, retry, skip, stop) and Stop. Editing the plan stays on the Mac.
import { Stack } from 'expo-router'
import { useState } from 'react'
import { Alert, ScrollView, View } from 'react-native'
import { t } from '@shared/i18n'
import type { PlanChoice, PlanState, PlanTaskRun } from '@shared/plan'
import { explain } from '@/host/actions'
import { canAct, request } from '@/host/controller'
import { duration } from '@/lib/format'
import { useApp } from '@/store/app'
import { useTheme } from '@/theme/theme'
import { RADIUS } from '@/theme/type'
import { AgentMark } from '@/ui/AgentMark'
import { Button } from '@/ui/Button'
import { Icon } from '@/ui/Icon'
import { Segmented } from '@/ui/Segmented'
import { StateGlyph } from '@/ui/StateGlyph'
import { Text } from '@/ui/Text'
import { planStatusLabel, taskGlyph, useAgentName, usePlan } from './PlanCards'

function runLabel(run: PlanTaskRun | undefined, now: number): string {
  if (!run) return t('Not started')
  switch (run.status) {
    case 'running':
      return run.startedAt ? t('Running for {time}', { time: duration(now - run.startedAt) }) : t('Running')
    case 'completed':
      return run.startedAt && run.endedAt ? t('Done in {time}', { time: duration(run.endedAt - run.startedAt) }) : t('Done')
    case 'queued':
      return t('Queued')
    case 'failed':
      return t('Failed')
    case 'blocked':
      return t('Blocked')
    case 'interrupted':
      return t('Interrupted')
    case 'skipped':
      return t('Skipped')
    default:
      return t('Not started')
  }
}

function choiceLabel(choice: PlanChoice): string {
  switch (choice) {
    case 'continue':
      return t('Continue')
    case 'retry':
      return t('Retry')
    case 'skip':
      return t('Skip')
    case 'stop':
      return t('Stop the plan')
    default:
      return t('Reassign on your Mac')
  }
}

function TaskRow({ title, agent, run, last, stopAfter }: { title: string; agent: Parameters<typeof AgentMark>[0]['agent']; run: PlanTaskRun | undefined; last: boolean; stopAfter: boolean }) {
  const { c } = useTheme()
  const name = useAgentName(agent)
  const glyph = taskGlyph(run?.status ?? 'pending')
  const failed = glyph === 'error'
  return (
    <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border }}>
      <View style={{ width: 18, alignItems: 'center', paddingTop: 2 }}>
        {glyph === 'done' ? <Icon name="check" size={16} color={c.success} strokeWidth={2.4} /> : glyph === 'idle' ? <View style={{ width: 10, height: 10, borderRadius: 5, borderWidth: 1.5, borderColor: c.textMuted, marginTop: 3 }} /> : <StateGlyph state={glyph} size={16} />}
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text variant="body" style={{ color: glyph === 'done' ? c.textMuted : c.text }}>
          {title}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <AgentMark agent={agent} size={12} />
          <Text variant="caption" tone="muted">
            {name}
          </Text>
          <Text variant="caption" tone="muted">
            ·
          </Text>
          <Text variant="caption" tone={failed ? 'error' : run?.status === 'running' ? 'running' : 'muted'}>
            {runLabel(run, Date.now())}
          </Text>
        </View>
        {run?.error ? (
          <Text variant="caption" tone="error" numberOfLines={3}>
            {run.error}
          </Text>
        ) : null}
        {stopAfter ? (
          <Text variant="caption" tone="muted">
            {t('Pauses here for your check')}
          </Text>
        ) : null}
      </View>
    </View>
  )
}

export function PlanScreenView({ planId }: { planId: string }) {
  const { c } = useTheme()
  const online = useApp((s) => canAct(s.conn))
  const { plan, error } = usePlan(planId)
  const [workspace, setWorkspace] = useState<'main' | 'worktree'>('main')
  const [busy, setBusy] = useState<string | null>(null)

  const act = async (key: string, run: () => Promise<unknown>) => {
    setBusy(key)
    try {
      const next = await run()
      // The Mac answers with the plan as it is now: shown at once, without waiting for the event.
      if (next && typeof next === 'object' && 'plan' in next && 'runs' in next) useApp.getState().setPlan(next as PlanState)
    } catch (e) {
      Alert.alert(t('Couldn’t update the plan'), explain(e))
    } finally {
      setBusy(null)
    }
  }

  const stop = () =>
    Alert.alert(t('Stop the plan?'), t('The running task stops and the next ones don’t start. What is done stays.'), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Stop'), style: 'destructive', onPress: () => void act('stop', () => request({ type: 'plan.stop', planId })) }
    ])

  if (!plan) {
    return (
      <>
        <Stack.Screen options={{ title: t('Plan details') }} />
        <View style={{ flex: 1, backgroundColor: c.background, padding: 20 }}>
          <Text variant="body" tone={error ? 'error' : 'muted'}>
            {error ?? (online ? t('Loading the plan…') : t('Connect to your Mac to see the plan.'))}
          </Text>
        </View>
      </>
    )
  }

  const live = plan.status === 'running' || plan.status === 'paused'
  const disabled = !online || busy !== null
  return (
    <>
      <Stack.Screen options={{ title: t('Plan details') }} />
      <ScrollView style={{ backgroundColor: c.background }} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 20 }}>
        <View style={{ gap: 6 }}>
          <Text variant="label" style={{ color: plan.status === 'review' || plan.status === 'paused' ? c.waiting : plan.status === 'running' ? c.running : c.textMuted }}>
            {planStatusLabel(plan)}
          </Text>
          <Text variant="headline">{plan.plan.goal}</Text>
          {plan.workspace ? (
            <Text variant="caption" tone="muted">
              {plan.workspace.kind === 'worktree' ? t('In a worktree on {branch}', { branch: plan.workspace.branch ?? '' }) : t('In the main folder')}
            </Text>
          ) : null}
        </View>

        {plan.status === 'review' ? (
          <View style={{ padding: 14, borderRadius: RADIUS.lg, backgroundColor: c.surface, gap: 12 }}>
            <Text variant="body">{t('Where should the tasks write?')}</Text>
            <Segmented
              label={t('Workspace')}
              value={workspace}
              onChange={setWorkspace}
              options={[
                { id: 'main', label: t('Main folder') },
                { id: 'worktree', label: t('New worktree') }
              ]}
            />
            <Button label={t('Approve and start')} variant="primary" icon="check" loading={busy === 'approve'} disabled={disabled} onPress={() => void act('approve', () => request({ type: 'plan.approve', planId, revision: plan.revision, workspace }))} />
          </View>
        ) : null}

        {plan.pause ? (
          <View style={{ padding: 14, borderRadius: RADIUS.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.waiting, gap: 12 }}>
            <Text variant="body">{plan.pause.message}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {plan.pause.choices
                .filter((choice) => choice !== 'reassign')
                .map((choice, i) => (
                  <Button
                    key={choice}
                    label={choiceLabel(choice)}
                    variant={choice === 'stop' ? 'danger' : i === 0 ? 'primary' : 'secondary'}
                    loading={busy === choice}
                    disabled={disabled}
                    style={{ minHeight: 38, paddingHorizontal: 14 }}
                    onPress={() => void act(choice, () => request({ type: 'plan.choose', planId, choice, ...(plan.pause?.taskId ? { taskId: plan.pause.taskId } : {}) }))}
                  />
                ))}
            </View>
            {plan.pause.choices.includes('reassign') ? (
              <Text variant="caption" tone="muted">
                {t('To give the task to another agent, open the plan on your Mac.')}
              </Text>
            ) : null}
          </View>
        ) : null}

        <View style={{ gap: 6 }}>
          <Text variant="label" tone="muted">
            {t('Tasks')}
          </Text>
          <View style={{ borderRadius: RADIUS.lg, backgroundColor: c.surface, overflow: 'hidden' }}>
            {plan.plan.tasks.map((task, i) => (
              <TaskRow key={task.id} title={task.title} agent={task.agent} run={plan.runs.find((r) => r.taskId === task.id)} last={i === plan.plan.tasks.length - 1} stopAfter={plan.plan.stopAfter.includes(task.id)} />
            ))}
          </View>
        </View>

        {live && !plan.pause?.choices.includes('stop') ? <Button label={t('Stop the plan')} variant="danger" icon="stop" loading={busy === 'stop'} disabled={disabled} onPress={stop} /> : null}
      </ScrollView>
    </>
  )
}
