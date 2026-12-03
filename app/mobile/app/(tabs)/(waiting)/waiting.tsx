import { Stack, useRouter } from 'expo-router'
import { useMemo } from 'react'
import { FlatList, View } from 'react-native'
import { t } from '@shared/i18n'
import { RequestCard } from '@/features/request/RequestCard'
import { SessionRow } from '@/features/sessions/SessionRow'
import { actions } from '@/host/actions'
import { canAct } from '@/host/controller'
import { sessionState } from '@/lib/session-state'
import { Button } from '@/ui/Button'
import { openSession } from '@/lib/nav'
import { openSheet } from '@/lib/sheets'
import { useApp } from '@/store/app'
import { useLanguage } from '@/store/prefs'
import { useTheme } from '@/theme/theme'
import { TabHeader, useTabHeaderPad } from '@/ui/TabHeader'
import { Text } from '@/ui/Text'

/** Requests: the open requests of all sessions, oldest first. */
export default function Waiting() {
  const { c } = useTheme()
  const router = useRouter()
  useLanguage()
  const headerPad = useTabHeaderPad()
  const sessionsMap = useApp((s) => s.sessions)
  const waiting = useMemo(
    () =>
      Object.values(sessionsMap)
        .filter((s) => s.run === 'waiting' && !s.archived)
        .sort((a, b) => (a.waitingSince ?? 0) - (b.waitingSince ?? 0)),
    [sessionsMap]
  )
  // Errors and replies to read, like the Mac's Waiting: they clear one by one or all at once, without opening each session.
  const toRead = useMemo(
    () =>
      Object.values(sessionsMap)
        .filter((s) => !s.archived && s.run !== 'waiting' && ((s.run === 'error' && s.unread) || sessionState(s) === 'unread'))
        .sort((a, b) => b.activityAt - a.activityAt),
    [sessionsMap]
  )
  const online = useApp((s) => canAct(s.conn))
  const readSection =
    toRead.length > 0 ? (
      <View style={{ marginTop: waiting.length > 0 ? 28 : 0, gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text variant="title" style={{ flex: 1 }}>
            {t('To read · {n}', { n: toRead.length })}
          </Text>
          {toRead.length > 1 ? (
            <Button label={t('Mark all as read')} variant="quiet" icon="check" disabled={!online} style={{ minHeight: 36, paddingHorizontal: 10 }} onPress={() => toRead.forEach((s) => void actions.markRead(s.id))} />
          ) : null}
        </View>
        <View style={{ marginHorizontal: -16 }}>
          {toRead.map((s) => (
            <SessionRow key={s.id} session={s} showProject onPress={() => openSession(router, s.id)} />
          ))}
        </View>
      </View>
    ) : undefined
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <FlatList
        style={{ backgroundColor: c.background }}
        data={waiting}
        keyExtractor={(s) => s.id}
        renderItem={({ item }) => (
          <RequestCard
            session={item}
            onReview={(sessionId, requestId) => openSheet(router, { kind: 'request', sessionId, requestId })}
            onOpenSession={() => openSession(router, item.id)}
          />
        )}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: headerPad + 4, paddingBottom: 24, flexGrow: 1 }}
        scrollIndicatorInsets={{ top: headerPad }}
        ListFooterComponent={readSection}
        ListEmptyComponent={
          toRead.length > 0 ? undefined : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, paddingBottom: 80 }}>
            <Text variant="title">{t('No open requests')}</Text>
            <Text variant="body" tone="muted" style={{ textAlign: 'center' }}>
              {t('Your agents ask here when they need you.')}
            </Text>
          </View>
        }
      />
      <TabHeader title={t('Requests')} />
    </>
  )
}
