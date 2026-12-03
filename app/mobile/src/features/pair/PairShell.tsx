// Frame of the pairing screens: back, three progress dots (scan, confirm, connected), content and actions at the bottom.
import type { ReactNode } from 'react'
import { ScrollView, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { t } from '@shared/i18n'
import { useTheme } from '@/theme/theme'
import { IconButton } from '@/ui/Button'
import { KeyboardLift } from '@/ui/KeyboardLift'

export const PAIR_STEPS = 3

/** Progress dots: the current one stretched into a pill. `light` for drawing over the camera. */
export function PairDots({ step, light }: { step: number; light?: boolean }) {
  const { c } = useTheme()
  const on = light ? 'rgba(250, 250, 247, 0.95)' : c.accent
  const off = light ? 'rgba(250, 250, 247, 0.35)' : c.border
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={t('Step {n} of {total}', { n: step, total: PAIR_STEPS })} style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
      {Array.from({ length: PAIR_STEPS }, (_, i) => (
        <View key={i} style={{ width: i + 1 === step ? 22 : 7, height: 7, borderRadius: 4, backgroundColor: i + 1 <= step ? on : off }} />
      ))}
    </View>
  )
}

export function PairTopBar({ step, back = true, light }: { step: number; back?: boolean; light?: boolean }) {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  return (
    <View style={{ paddingTop: insets.top, flexDirection: 'row', alignItems: 'center', minHeight: 52 + insets.top, paddingHorizontal: 4 }}>
      <View style={{ width: 52 }}>{back ? <IconButton icon="chevron-left" label={t('Back')} color={light ? 'rgba(250, 250, 247, 0.95)' : undefined} onPress={() => (router.canGoBack() ? router.back() : router.replace('/welcome'))} /> : null}</View>
      <View style={{ flex: 1, alignItems: 'center' }}>
        <PairDots step={step} light={light} />
      </View>
      <View style={{ width: 52 }} />
    </View>
  )
}

export function PairShell({ step, back, children, actions }: { step: number; back?: boolean; children: ReactNode; actions: ReactNode }) {
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <KeyboardLift style={{ backgroundColor: c.background }}>
      <PairTopBar step={step} back={back} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingTop: 12, paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      <View style={{ padding: 16, paddingBottom: Math.max(insets.bottom, 16), gap: 8 }}>{actions}</View>
    </KeyboardLift>
  )
}
