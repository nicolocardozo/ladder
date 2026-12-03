// Step 3: connected. A short success moment, then the notifications choice as a switch (on by default) and one button.
// The system permission is asked only on "Start", and the Home opens even if the system answer never comes back.
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Switch, View } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { t } from '@shared/i18n'
import { PairShell } from '@/features/pair/PairShell'
import { requestPermission } from '@/host/push'
import { resetTo } from '@/lib/nav'
import { useReduceMotion } from '@/lib/use-reduce-motion'
import { useApp } from '@/store/app'
import { usePairFlow } from '@/store/pair-flow'
import { alpha, useTheme } from '@/theme/theme'
import { RADIUS } from '@/theme/type'
import { Button } from '@/ui/Button'
import { Icon } from '@/ui/Icon'
import { Text } from '@/ui/Text'

const PERMISSION_WAIT_MS = 4_000
const EASE = Easing.bezier(0.22, 1, 0.36, 1)

export default function Connected() {
  const { c } = useTheme()
  const router = useRouter()
  const reduce = useReduceMotion()
  const reset = usePairFlow((s) => s.reset)
  const mac = useApp((s) => s.macName)
  const projects = useApp((s) => s.projects.length)
  const [notify, setNotify] = useState(true)
  const [busy, setBusy] = useState(false)

  const ring = useSharedValue(reduce ? 1 : 0.6)
  const check = useSharedValue(reduce ? 1 : 0)
  useEffect(() => {
    if (reduce) return
    ring.value = withTiming(1, { duration: 520, easing: EASE })
    check.value = withDelay(180, withTiming(1, { duration: 420, easing: EASE }))
  }, [reduce, ring, check])
  const ringStyle = useAnimatedStyle(() => ({ transform: [{ scale: ring.value }], opacity: 0.4 + ring.value * 0.6 }))
  const checkStyle = useAnimatedStyle(() => ({ transform: [{ scale: 0.5 + check.value * 0.5 }], opacity: check.value }))

  const start = async () => {
    if (busy) return
    setBusy(true)
    if (notify) {
      const answered = requestPermission().catch(() => undefined)
      await Promise.race([answered, new Promise((resolve) => setTimeout(resolve, PERMISSION_WAIT_MS))])
    }
    reset()
    resetTo(router, '/')
  }

  return (
    <PairShell step={3} back={false} actions={<Button label={t('Start')} variant="primary" loading={busy} disabled={busy} onPress={() => void start()} />}>
      <View style={{ flex: 1, justifyContent: 'center', gap: 28, paddingVertical: 12 }}>
        <View style={{ alignItems: 'center' }}>
          <Animated.View style={[{ width: 112, height: 112, borderRadius: 56, backgroundColor: alpha(c.success, 0.14), alignItems: 'center', justifyContent: 'center' }, ringStyle]}>
            <Animated.View style={[{ width: 72, height: 72, borderRadius: 36, backgroundColor: c.success, alignItems: 'center', justifyContent: 'center' }, checkStyle]}>
              <Icon name="check" size={36} color={c.background} strokeWidth={3} />
            </Animated.View>
          </Animated.View>
        </View>
        <View style={{ gap: 10 }}>
          <Text variant="display" style={{ textAlign: 'center' }} accessibilityRole="header">
            {mac ? t('Connected to {mac}', { mac }) : t('Connected')}
          </Text>
          <Text variant="bodyL" tone="muted" style={{ textAlign: 'center' }}>
            {projects > 0 ? t('Your projects and sessions are on this phone now. The agents keep running on your Mac.') : t('Your sessions show up here as they start. The agents keep running on your Mac.')}
          </Text>
        </View>
        <View style={{ borderRadius: RADIUS.xl, backgroundColor: c.surface, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ width: 40, height: 40, borderRadius: RADIUS.md, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="bell" size={20} color={c.accent} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="body">{t('Notifications')}</Text>
            <Text variant="caption" tone="muted">
              {t('When an agent needs you or finishes. Messages and code stay in the encrypted channel.')}
            </Text>
          </View>
          <Switch value={notify} onValueChange={setNotify} disabled={busy} trackColor={{ true: c.accent, false: c.controlBorder }} thumbColor={c.onAccent} accessibilityLabel={t('Notifications')} />
        </View>
      </View>
    </PairShell>
  )
}
