// Step 1: scan the code on the Mac. The camera fills the screen; without the permission the same screen explains and asks,
// with no separate step. Reads `ladder://pair#…` and goes to the confirmation; the content of the code is never logged.
import { CameraView, useCameraPermissions } from 'expo-camera'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { Linking, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { t } from '@shared/i18n'
import { PairTopBar } from '@/features/pair/PairShell'
import { readPairingLink } from '@/lib/pair-link'
import { usePairFlow } from '@/store/pair-flow'
import { alpha, useTheme } from '@/theme/theme'
import { RADIUS } from '@/theme/type'
import { Button } from '@/ui/Button'
import { Icon } from '@/ui/Icon'
import { Text } from '@/ui/Text'
import { linkErrorText } from '@/ui/auth-text'

const FRAME = 240
const CORNER = 34
const LIGHT = 'rgba(250, 250, 247, 0.95)'
const DIM = 'rgba(8, 9, 12, 0.55)'

/** Four corner brackets: the code goes inside. */
function Viewfinder({ color }: { color: string }) {
  const side = { position: 'absolute' as const, width: CORNER, height: CORNER, borderColor: color }
  return (
    <View style={{ width: FRAME, height: FRAME }}>
      <View style={{ ...side, top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 22 }} />
      <View style={{ ...side, top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 22 }} />
      <View style={{ ...side, bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 22 }} />
      <View style={{ ...side, bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 22 }} />
    </View>
  )
}

export default function ScanStep() {
  const { c } = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const set = usePairFlow((s) => s.set)
  const [permission, requestPermission] = useCameraPermissions()
  const [error, setError] = useState<string | null>(null)
  // The camera reads only while the screen is in front: with the confirmation on top, nothing is scanned.
  const [focused, setFocused] = useState(true)
  const lastError = useRef(0)
  useFocusEffect(
    useCallback(() => {
      setFocused(true)
      return () => setFocused(false)
    }, [])
  )

  const onScan = ({ data }: { data: string }) => {
    if (!focused) return
    const result = readPairingLink(data, Date.now(), { allowDirect: __DEV__ })
    if (result.ok) {
      set({ payload: result.payload, password: '', confirmed: false, failure: null })
      setFocused(false)
      router.push('/pair/confirm')
      return
    }
    // A wrong code isn't re-read a hundred times a second: the message stays and we retry after a moment.
    if (Date.now() - lastError.current < 1_500) return
    lastError.current = Date.now()
    setError(linkErrorText(result.reason))
  }

  const granted = !!permission?.granted
  const denied = !!permission && !permission.granted && !permission.canAskAgain
  const where = t('On your Mac, open Ladder and go to Settings → Devices.')

  if (!granted) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background }}>
        <PairTopBar step={1} />
        <View style={{ flex: 1, paddingHorizontal: 24, justifyContent: 'center', gap: 28 }}>
          <View style={{ alignSelf: 'center', width: FRAME, height: FRAME, borderRadius: RADIUS.xl, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
            <Viewfinder color={alpha(c.accent, 0.9)} />
            <View style={{ position: 'absolute' }}>
              <Icon name="camera" size={36} color={c.accent} />
            </View>
          </View>
          <View style={{ gap: 10 }}>
            <Text variant="display" style={{ textAlign: 'center' }} accessibilityRole="header">
              {t('Scan the code on your Mac')}
            </Text>
            <Text variant="bodyL" tone="muted" style={{ textAlign: 'center' }}>
              {where} {t('The camera only reads that code: nothing is recorded or saved.')}
            </Text>
          </View>
        </View>
        <View style={{ padding: 16, paddingBottom: Math.max(insets.bottom, 16), gap: 8 }}>
          <Button label={denied ? t('Open Settings') : t('Allow camera')} variant="primary" icon="camera" onPress={() => (denied ? void Linking.openSettings() : void requestPermission())} />
          {__DEV__ ? <Button label={t('Connect manually (development)')} variant="quiet" onPress={() => router.push('/connect-manual')} /> : null}
        </View>
      </View>
    )
  }

  return (
    <View style={{ flex: 1, backgroundColor: 'rgb(8, 9, 12)' }}>
      <CameraView style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={focused ? onScan : undefined} />
      <View pointerEvents="box-none" style={{ flex: 1, backgroundColor: DIM }}>
        <PairTopBar step={1} light />
        <View pointerEvents="none" style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Viewfinder color={error ? c.error : LIGHT} />
        </View>
        <View style={{ paddingHorizontal: 24, paddingBottom: Math.max(insets.bottom, 16) + 12, gap: 8 }}>
          <Text variant="headline" style={{ color: LIGHT, textAlign: 'center' }} accessibilityRole="header">
            {t('Scan the code on your Mac')}
          </Text>
          <Text variant="body" style={{ color: error ? c.error : 'rgba(250, 250, 247, 0.75)', textAlign: 'center' }} accessibilityLiveRegion="polite">
            {error ?? where}
          </Text>
          {__DEV__ ? <Button label={t('Connect manually (development)')} variant="quiet" onPress={() => router.push('/connect-manual')} /> : null}
        </View>
      </View>
    </View>
  )
}
