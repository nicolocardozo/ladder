// Read-only diff of one file changed in a turn, asked of the Mac (`session.diff`). Lines wrap instead of scrolling sideways:
// on a phone a long line read in two rows beats one read by dragging.
import { Stack } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, FlatList, View } from 'react-native'
import { t } from '@shared/i18n'
import type { RemoteFilePatch } from '@shared/protocol'
import { explain } from '@/host/actions'
import { canAct, request } from '@/host/controller'
import { useApp } from '@/store/app'
import { alpha, useTheme } from '@/theme/theme'
import { Text } from '@/ui/Text'
import { parsePatch } from '@/lib/diff'

const MONO = 'MonaspaceNeon-Regular'

export function FileDiffScreen({ sessionId, turnId, path, oldPath }: { sessionId: string; turnId: string; path: string; oldPath?: string }) {
  const { c } = useTheme()
  const online = useApp((s) => canAct(s.conn))
  const [patch, setPatch] = useState<RemoteFilePatch | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!online) return
    let live = true
    request<RemoteFilePatch>({ type: 'session.diff', sessionId, turnId, path, ...(oldPath ? { oldPath } : {}) })
      .then((p) => live && (setPatch(p), setError(null)))
      .catch((e) => live && setError(explain(e)))
    return () => {
      live = false
    }
  }, [online, sessionId, turnId, path, oldPath])

  const lines = useMemo(() => (patch && !patch.binary && !patch.tooLarge ? parsePatch(patch.patch) : []), [patch])
  const slash = path.lastIndexOf('/')
  const name = path.slice(slash + 1)
  const folder = slash > 0 ? path.slice(0, slash) : ''
  const gutter = String(lines.reduce((m, l) => Math.max(m, l.oldNo ?? 0, l.newNo ?? 0), 0)).length * 8 + 10

  const message = error ?? (!online ? t('Connect to your Mac to see the changes.') : patch?.binary ? t('Binary file: no text diff.') : patch?.tooLarge ? t('This diff is too large for the phone. Open it on your Mac.') : patch && lines.length === 0 ? t('No text changes in this file.') : null)

  return (
    <>
      <Stack.Screen options={{ title: name }} />
      <FlatList
        style={{ backgroundColor: c.background }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingBottom: 40 }}
        data={lines}
        keyExtractor={(_, i) => String(i)}
        initialNumToRender={60}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, gap: 2 }}>
            {folder ? (
              <Text variant="caption" tone="muted" numberOfLines={2} style={{ fontFamily: MONO }}>
                {folder}/
              </Text>
            ) : null}
            {patch?.oldPath && patch.oldPath !== patch.path ? (
              <Text variant="caption" tone="muted" numberOfLines={2}>
                {t('Renamed from {path}', { path: patch.oldPath })}
              </Text>
            ) : null}
            {message ? (
              <Text variant="body" tone={error ? 'error' : 'muted'} style={{ marginTop: 12 }}>
                {message}
              </Text>
            ) : !patch ? (
              <ActivityIndicator style={{ marginTop: 24 }} color={c.textMuted} />
            ) : null}
          </View>
        }
        renderItem={({ item }) => {
          if (item.kind === 'hunk') {
            return (
              <View style={{ backgroundColor: c.surface, paddingHorizontal: 16, paddingVertical: 6, marginTop: 4 }}>
                <Text variant="caption" tone="muted" numberOfLines={1} style={{ fontFamily: MONO }}>
                  {item.text || '···'}
                </Text>
              </View>
            )
          }
          const bg = item.kind === 'add' ? alpha(c.success, 0.13) : item.kind === 'del' ? alpha(c.error, 0.13) : 'transparent'
          const sign = item.kind === 'add' ? '+' : item.kind === 'del' ? '−' : ' '
          const no = item.kind === 'del' ? item.oldNo : item.newNo
          return (
            <View style={{ flexDirection: 'row', backgroundColor: bg }}>
              <Text variant="code" tone="muted" style={{ fontFamily: MONO, width: gutter, textAlign: 'right', paddingRight: 6, fontSize: 11, lineHeight: 19, opacity: 0.7 }}>
                {no ?? ''}
              </Text>
              <Text variant="code" style={{ fontFamily: MONO, width: 14, fontSize: 12, lineHeight: 19, color: item.kind === 'add' ? c.success : item.kind === 'del' ? c.error : c.textMuted }}>
                {sign}
              </Text>
              <Text variant="code" tone={item.kind === 'meta' ? 'muted' : 'default'} style={{ fontFamily: MONO, flex: 1, fontSize: 12, lineHeight: 19, paddingRight: 12 }}>
                {item.text || ' '}
              </Text>
            </View>
          )
        }}
      />
    </>
  )
}
