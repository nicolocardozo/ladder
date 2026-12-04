// Session actions, from the "…" in the session header: the permission level and following on the Lock Screen, where the work
// stands on git (branch, changes, pull request) and the hand-off to another agent. What changes the code (commit, push) stays
// the agent's job: here you only ask for it.
import { Stack, useRouter } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { Alert, Linking, RefreshControl, ScrollView, View } from 'react-native'
import { plural, t } from '@shared/i18n'
import type { AgentId, GitStatus, PrStatus } from '@shared/protocol'
import { explain } from '@/host/actions'
import { levelName } from '@/features/session/PermissionSheet'
import { useFollow } from '@/features/session/useFollow'
import { canAct, request } from '@/host/controller'
import { openSheet } from '@/lib/sheets'
import { useApp } from '@/store/app'
import { useTheme } from '@/theme/theme'
import { RADIUS } from '@/theme/type'
import { AgentMark } from '@/ui/AgentMark'
import { Button } from '@/ui/Button'
import { Icon } from '@/ui/Icon'
import { Group, Row, ToggleRow } from '@/ui/List'
import { Text } from '@/ui/Text'
import { useToast } from '@/ui/toast'

const MONO = 'MonaspaceNeon-Regular'

function prState(pr: PrStatus): { label: string; tone: 'success' | 'muted' | 'accent' | 'error' } {
  if (pr.state === 'merged') return { label: t('Merged'), tone: 'accent' }
  if (pr.state === 'closed') return { label: t('Closed'), tone: 'muted' }
  if (pr.state === 'draft') return { label: t('Draft'), tone: 'muted' }
  return { label: t('Open'), tone: 'success' }
}

function prChecks(pr: PrStatus): string | null {
  const parts: string[] = []
  if (pr.checks === 'passing') parts.push(t('Checks passing'))
  else if (pr.checks === 'failing') parts.push(t('Checks failing'))
  else if (pr.checks === 'pending') parts.push(t('Checks running'))
  if (pr.review === 'approved') parts.push(t('Approved'))
  else if (pr.review === 'changes') parts.push(t('Changes requested'))
  if (pr.mergeable === 'conflicts') parts.push(t('Conflicts'))
  return parts.length ? parts.join(' · ') : null
}

function PrCard({ pr }: { pr: PrStatus }) {
  const { c } = useTheme()
  const state = prState(pr)
  const checks = prChecks(pr)
  return (
    <View style={{ marginHorizontal: 16, padding: 16, borderRadius: RADIUS.lg, backgroundColor: c.surface, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="pull-request" size={18} color={toneOf(c, state.tone)} />
        <Text variant="label" style={{ color: toneOf(c, state.tone) }}>
          {state.label}
        </Text>
        <Text variant="label" tone="muted">
          #{pr.number} · {t('into {base}', { base: pr.base })}
        </Text>
      </View>
      <Text variant="title">{pr.title}</Text>
      {checks ? (
        <Text variant="caption" tone={pr.checks === 'failing' || pr.mergeable === 'conflicts' ? 'error' : 'muted'}>
          {checks}
        </Text>
      ) : null}
      <Button label={t('Open on GitHub')} icon="arrow-up" onPress={() => void Linking.openURL(pr.url)} style={{ alignSelf: 'flex-start', minHeight: 38, paddingHorizontal: 14 }} />
    </View>
  )
}

function toneOf(c: ReturnType<typeof useTheme>['c'], tone: 'success' | 'muted' | 'accent' | 'error'): string {
  return tone === 'success' ? c.success : tone === 'accent' ? c.accent : tone === 'error' ? c.error : c.textMuted
}

export function SessionActionsScreen({ sessionId }: { sessionId: string }) {
  const { c } = useTheme()
  const router = useRouter()
  const session = useApp((s) => s.sessions[sessionId])
  const agents = useApp((s) => s.agents)
  const online = useApp((s) => canAct(s.conn))
  const [git, setGit] = useState<GitStatus | null>(null)
  const [gitError, setGitError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [handing, setHanding] = useState<AgentId | null>(null)
  const follow = useFollow(sessionId)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setGit(await request<GitStatus>({ type: 'git.status', sessionId }))
      setGitError(null)
    } catch (e) {
      setGitError(explain(e))
    } finally {
      setLoading(false)
    }
  }, [sessionId])

  useEffect(() => {
    if (online) void load()
  }, [online, load])

  if (!session) return null
  const branch = git?.branch ?? session.branch
  const others = agents.filter((a) => a.available && a.agent !== session.agent && !a.profileId)
  const changes = git
    ? [
        git.dirty > 0 ? `${plural(git.dirty, '{n} file changed', '{n} files changed')} · +${git.added} −${git.removed}` : t('No uncommitted changes'),
        git.hasUpstream ? (git.ahead > 0 ? plural(git.ahead, '{n} commit to push', '{n} commits to push') : null) : t('Not pushed yet'),
        git.behind > 0 ? plural(git.behind, '{n} commit to pull', '{n} commits to pull') : null
      ].filter((x): x is string => !!x)
    : []

  const handOff = (agent: AgentId, name: string) =>
    Alert.alert(t('Hand off to {agent}?', { agent: name }), t('A new session with {agent} continues this work, with a summary of what has been done so far. This session stays as it is.', { agent: name }), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Hand off'),
        onPress: async () => {
          setHanding(agent)
          try {
            await request({ type: 'session.handoff', sessionId, agent })
            useToast.getState().show(t('Handed off to {agent}', { agent: name }))
            router.back()
          } catch (e) {
            Alert.alert(t('Couldn’t hand off'), explain(e))
          } finally {
            setHanding(null)
          }
        }
      }
    ])

  return (
    <>
      <Stack.Screen options={{ title: t('Session actions') }} />
      <ScrollView
        style={{ backgroundColor: c.background }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={loading && !!git} onRefresh={() => void load()} tintColor={c.textMuted} />}
      >
        <Group>
          <Row
            label={t('Permission')}
            value=""
            right={
              <Text variant="body" numberOfLines={1} style={{ color: session.permission === 'full' ? c.waiting : c.textMuted }}>
                {levelName(session.permission)}
              </Text>
            }
            onPress={() => openSheet(router, { kind: 'permission', sessionId })}
            last={!follow}
          />
          {follow ? <ToggleRow label={t('Follow on Lock Screen')} value={follow.on} onChange={follow.toggle} last /> : null}
        </Group>

        <Group title={t('Branch')} footer={gitError ?? undefined}>
          <View style={{ paddingHorizontal: 16, paddingVertical: 14, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="branch" size={16} color={c.textMuted} />
              <Text variant="body" numberOfLines={1} style={{ fontFamily: MONO, flex: 1 }}>
                {branch ?? t('No branch')}
              </Text>
              {session.worktree ? (
                <Text variant="caption" tone="muted">
                  {t('Worktree')}
                </Text>
              ) : null}
            </View>
            {changes.map((line) => (
              <Text key={line} variant="caption" tone="muted">
                {line}
              </Text>
            ))}
          </View>
        </Group>

        <View style={{ marginTop: 20, gap: 6 }}>
          <Text variant="label" tone="muted" style={{ paddingHorizontal: 20 }} accessibilityRole="header">
            {t('Pull request')}
          </Text>
          {session.pr ? (
            <PrCard pr={session.pr} />
          ) : (
            <View style={{ marginHorizontal: 16, borderRadius: RADIUS.lg, backgroundColor: c.surface, overflow: 'hidden' }}>
              <Row label={t('Open a pull request')} detail={t('Ladder writes the title and description; the agent pushes and opens it.')} value="" disabled={!online || !branch} onPress={() => router.push({ pathname: '/open-pr', params: { sessionId } })} last />
            </View>
          )}
        </View>

        {others.length > 0 && !session.archived ? (
          <Group title={t('Hand off to another agent')} footer={t('Another agent picks up from here, for example when this one is out of its plan limit.')}>
            {others.map((a, i) => (
              <Row
                key={a.agent}
                label={a.name}
                detail={a.account ?? undefined}
                disabled={!online || handing !== null}
                right={<AgentMark agent={a.agent} size={18} color={c.text} />}
                onPress={() => handOff(a.agent, a.name)}
                last={i === others.length - 1}
              />
            ))}
          </Group>
        ) : null}
      </ScrollView>
    </>
  )
}
