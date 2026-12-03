// "Local servers": dev servers the agents left running on the Mac, grouped by project, each with its ports and a Stop.
// The list comes from `servers.list` and stays current with the Mac's `servers.update` events.
import { Stack } from 'expo-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, RefreshControl, ScrollView, View } from 'react-native'
import { t } from '@shared/i18n'
import type { LocalServer } from '@shared/protocol'
import { explain } from '@/host/actions'
import { canAct, request } from '@/host/controller'
import { useApp } from '@/store/app'
import { useTheme } from '@/theme/theme'
import { Button } from '@/ui/Button'
import { Group } from '@/ui/List'
import { Text } from '@/ui/Text'

function ServerRow({ server, last, onStop, stopping, disabled }: { server: LocalServer; last: boolean; onStop: () => void; stopping: boolean; disabled: boolean }) {
  const { c } = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="body" numberOfLines={1}>
          {server.ports.map((p) => `:${p}`).join('  ')}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {server.command} · {t('pid {pid}', { pid: server.pid })}
        </Text>
      </View>
      <Button label={t('Stop')} variant="quiet" loading={stopping} disabled={disabled} onPress={onStop} style={{ minHeight: 36, paddingHorizontal: 12 }} />
    </View>
  )
}

export function ServersScreen() {
  const { c } = useTheme()
  const online = useApp((s) => canAct(s.conn))
  const servers = useApp((s) => s.servers)
  const projects = useApp((s) => s.projects)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [stopping, setStopping] = useState<number | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      useApp.getState().setServers(await request<LocalServer[]>({ type: 'servers.list' }))
      setError(null)
    } catch (e) {
      setError(explain(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (online) void load()
  }, [online, load])

  const groups = useMemo(() => {
    const byProject = new Map<string, LocalServer[]>()
    for (const s of servers ?? []) byProject.set(s.projectId, [...(byProject.get(s.projectId) ?? []), s])
    return [...byProject].map(([projectId, list]) => ({ projectId, name: projects.find((p) => p.id === projectId)?.name ?? list[0].cwd.split('/').pop() ?? '', list }))
  }, [servers, projects])

  const stop = (server: LocalServer) =>
    Alert.alert(t('Stop the server on {ports}?', { ports: server.ports.map((p) => `:${p}`).join(' ') }), t('Ladder ends the process on your Mac. Unsaved work in it is lost.'), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Stop'),
        style: 'destructive',
        onPress: async () => {
          setStopping(server.pid)
          try {
            await request({ type: 'servers.stop', pid: server.pid })
            const st = useApp.getState()
            st.setServers((st.servers ?? []).filter((s) => s.pid !== server.pid))
          } catch (e) {
            Alert.alert(t('Couldn’t stop the server'), explain(e))
          } finally {
            setStopping(null)
          }
        }
      }
    ])

  return (
    <>
      <Stack.Screen options={{ title: t('Local servers') }} />
      <ScrollView
        style={{ backgroundColor: c.background }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={loading && servers !== null} onRefresh={() => void load()} tintColor={c.textMuted} />}
      >
        <Text variant="body" tone="muted" style={{ paddingHorizontal: 20, paddingTop: 12 }}>
          {t('Servers listening on your Mac from your projects’ folders, like the ones agents start for previews.')}
        </Text>
        {error ? (
          <Text variant="body" tone="error" style={{ paddingHorizontal: 20, paddingTop: 16 }}>
            {error}
          </Text>
        ) : null}
        {!online && servers === null ? (
          <Text variant="body" tone="muted" style={{ paddingHorizontal: 20, paddingTop: 16 }}>
            {t('Connect to your Mac to see its servers.')}
          </Text>
        ) : null}
        {servers !== null && groups.length === 0 && !error ? (
          <View style={{ alignItems: 'center', paddingTop: 60, gap: 6 }}>
            <Text variant="title">{t('No servers running')}</Text>
            <Text variant="body" tone="muted">
              {t('Nothing is listening from your projects.')}
            </Text>
          </View>
        ) : null}
        {groups.map((g) => (
          <Group key={g.projectId} title={g.name}>
            {g.list.map((s, i) => (
              <ServerRow key={s.pid} server={s} last={i === g.list.length - 1} stopping={stopping === s.pid} disabled={!online || stopping !== null} onStop={() => stop(s)} />
            ))}
          </Group>
        ))}
      </ScrollView>
    </>
  )
}
