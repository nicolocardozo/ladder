// "Open a pull request": the Mac writes title and description from the branch's diff (`text.pr`), you can edit them, then
// `session.pr.open` asks the session's agent to push and open it, as the Mac's own button does.
import { Stack, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, View } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { t } from '@shared/i18n'
import type { GeneratedPr } from '@shared/protocol'
import { explain } from '@/host/actions'
import { canAct, request } from '@/host/controller'
import { useApp } from '@/store/app'
import { useTheme } from '@/theme/theme'
import { RADIUS } from '@/theme/type'
import { Button } from '@/ui/Button'
import { Text } from '@/ui/Text'
import { TextInput } from '@/ui/TextInput'
import { useToast } from '@/ui/toast'

export function OpenPrScreen({ sessionId }: { sessionId: string }) {
  const { c } = useTheme()
  const router = useRouter()
  const online = useApp((s) => canAct(s.conn))
  const branch = useApp((s) => s.sessions[sessionId]?.branch ?? null)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [base, setBase] = useState('')
  const [writing, setWriting] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [opening, setOpening] = useState(false)
  const started = useRef(false)

  const writingNow = useRef(true)
  writingNow.current = writing

  const generate = useCallback(() => {
    setError(null)
    setWriting(true)
    request<GeneratedPr>({ type: 'text.pr', sessionId })
      .then((pr) => {
        setTitle(pr.title)
        setBody(pr.body)
        setBase(pr.base)
      })
      .catch((e) => setError(explain(e)))
      .finally(() => setWriting(false))
  }, [sessionId])

  useEffect(() => {
    if (!online || started.current) return
    started.current = true
    generate()
  }, [online, generate])

  // Leaving while it writes stops the generation on the Mac; once it is done there is nothing to cancel.
  useEffect(
    () => () => {
      if (writingNow.current) void request({ type: 'text.cancel', sessionId }).catch(() => {})
    },
    [sessionId]
  )

  const open = async () => {
    setOpening(true)
    try {
      await request({ type: 'session.pr.open', sessionId, title: title.trim(), body: body.trim(), base: base.trim() })
      useToast.getState().show(t('Asked the agent to open the pull request'))
      router.back()
    } catch (e) {
      Alert.alert(t('Couldn’t open the pull request'), explain(e))
    } finally {
      setOpening(false)
    }
  }

  const field = { backgroundColor: c.surface, borderRadius: RADIUS.lg, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: c.text, fontFamily: 'MonaSans-Regular' } as const
  const ready = !writing && title.trim().length > 0 && base.trim().length > 0

  return (
    <>
      <Stack.Screen options={{ title: t('Pull request') }} />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" style={{ backgroundColor: c.background }} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 16 }}>
        <Text variant="body" tone="muted">
          {branch ? t('From {branch}. The agent pushes the branch and opens the pull request on GitHub.', { branch }) : t('The agent pushes the branch and opens the pull request on GitHub.')}
        </Text>
        {writing ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 24, justifyContent: 'center' }}>
            <ActivityIndicator color={c.textMuted} />
            <Text variant="body" tone="muted">
              {t('Writing the title and description…')}
            </Text>
          </View>
        ) : null}
        {error ? (
          <View style={{ gap: 10, alignItems: 'flex-start' }}>
            <Text variant="body" tone="error">
              {error}
            </Text>
            <Button label={t('Try again')} disabled={!online || writing} onPress={generate} style={{ minHeight: 38, paddingHorizontal: 14 }} />
          </View>
        ) : null}
        {!writing ? (
          <>
            <View style={{ gap: 6 }}>
              <Text variant="label" tone="muted">
                {t('Title')}
              </Text>
              <TextInput value={title} onChangeText={setTitle} placeholder={t('Title')} placeholderTextColor={c.textMuted} style={field} maxLength={256} />
            </View>
            <View style={{ gap: 6 }}>
              <Text variant="label" tone="muted">
                {t('Description')}
              </Text>
              <TextInput value={body} onChangeText={setBody} multiline placeholder={t('Description')} placeholderTextColor={c.textMuted} style={{ ...field, minHeight: 180 }} />
            </View>
            <View style={{ gap: 6 }}>
              <Text variant="label" tone="muted">
                {t('Into branch')}
              </Text>
              <TextInput value={base} onChangeText={setBase} autoCapitalize="none" autoCorrect={false} placeholder="main" placeholderTextColor={c.textMuted} style={{ ...field, fontFamily: 'MonaspaceNeon-Regular', fontSize: 15 }} />
            </View>
            <Button label={t('Open pull request')} variant="primary" icon="pull-request" loading={opening} disabled={!ready || !online} onPress={() => void open()} />
          </>
        ) : null}
      </KeyboardAwareScrollView>
    </>
  )
}
