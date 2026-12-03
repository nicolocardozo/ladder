// Step 2: one card to confirm and connect. The Mac's name, the key fingerprint (the same one the Mac shows) and the relay,
// then this phone's name and, if the Mac asks for it, the password. Errors stay here, with the right action.
import { Redirect, useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { t } from '@shared/i18n'
import { PairShell } from '@/features/pair/PairShell'
import { startPairing, type PairOutcome } from '@/host/controller'
import { authNext } from '@/lib/auth-errors'
import { reasonKind } from '@/lib/connection'
import { payloadFingerprint, routeOf } from '@/lib/pair-link'
import { useApp } from '@/store/app'
import { usePairFlow, type PairFailure } from '@/store/pair-flow'
import { defaultDeviceName } from '@/store/pairing'
import { useTheme } from '@/theme/theme'
import { RADIUS } from '@/theme/type'
import { Button } from '@/ui/Button'
import { Icon } from '@/ui/Icon'
import { Text } from '@/ui/Text'
import { TextInput } from '@/ui/TextInput'
import { authMessage } from '@/ui/auth-text'

function failureText(f: PairFailure): string {
  if (f.code) return authMessage(f.code, f.hostError)
  if (f.kind === 'storage') return t('Ladder could not save the pairing on this phone. Try again.')
  if (f.kind === 'key-changed') return t('This code does not match your Mac. Ask your Mac for a new code.')
  if (f.kind === 'mac-offline') return t('Your Mac is not reachable right now. Make sure it is awake and Ladder is open, then try again.')
  return reasonKind(f.reason) === 'timeout' ? t('Your Mac did not answer. Make sure it is awake and Ladder is open, then try again.') : t('Could not reach your Mac. Check that Ladder is open on it, then try again.')
}

export default function Confirm() {
  const { c } = useTheme()
  const router = useRouter()
  const { payload, password, deviceName, failure, autoConnect, confirmed, set, reset } = usePairFlow()
  const pairedTo = useApp((s) => (s.mode === 'remote' ? s.macName : null))
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!deviceName) set({ deviceName: defaultDeviceName() })
  }, [deviceName, set])

  const connect = async () => {
    if (!payload) return
    // Only an explicit tap here confirms: a link opened from outside stops on this screen.
    set({ confirmed: true, failure: null })
    setBusy(true)
    let outcome: PairOutcome
    try {
      outcome = await startPairing(payload, { password: payload.pw ? password : undefined, deviceName: deviceName.trim() || defaultDeviceName() })
    } finally {
      setBusy(false)
    }
    if (outcome.ok) {
      router.replace('/pair/notifications')
      return
    }
    set({ failure: outcome.kind === 'denied' ? { code: outcome.code, hostError: outcome.error } : { kind: outcome.kind, ...('reason' in outcome ? { reason: outcome.reason } : {}) } })
  }

  // Development only: the test driver connects for us (once).
  const auto = useRef(false)
  useEffect(() => {
    if (__DEV__ && autoConnect && confirmed && payload && deviceName && !auto.current) {
      auto.current = true
      void connect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoConnect, confirmed, payload, deviceName])

  if (!payload) return <Redirect href="/pair/camera" />
  const route = routeOf(payload)
  const needsNewCode = !!failure && ((failure.code && authNext(failure.code) === 'new-code') || failure.kind === 'key-changed')
  const wrongPassword = failure?.code === 'wrong-password' || failure?.code === 'password-required'
  const field = { minHeight: 52, borderRadius: RADIUS.lg, backgroundColor: c.surface, color: c.text, paddingHorizontal: 16, fontSize: 17 } as const

  return (
    <PairShell
      step={2}
      actions={
        needsNewCode ? (
          <Button
            label={t('Scan a new code')}
            variant="primary"
            icon="camera"
            onPress={() => {
              reset()
              router.replace('/pair/camera')
            }}
          />
        ) : (
          <>
            <Button label={busy ? t('Connecting…') : failure ? t('Try again') : t('Connect')} variant="primary" loading={busy} disabled={busy || !deviceName.trim() || (payload.pw && password.length === 0)} onPress={() => void connect()} />
            <Button
              label={t('Cancel')}
              variant="quiet"
              disabled={busy}
              onPress={() => {
                reset()
                router.back()
              }}
            />
          </>
        )
      }
    >
      <Text variant="display" accessibilityRole="header">
        {t('Pair with this Mac?')}
      </Text>
      <Text variant="bodyL" tone="muted" style={{ marginTop: 8 }}>
        {t('Check that the fingerprint matches the one shown on your Mac.')}
      </Text>

      <View style={{ marginTop: 24, borderRadius: RADIUS.xl, backgroundColor: c.surface, padding: 18, gap: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ width: 48, height: 48, borderRadius: RADIUS.lg, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="laptop" size={24} color={c.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="title" numberOfLines={1}>
              {payload.mac}
            </Text>
            <Text variant="caption" tone="muted" numberOfLines={2}>
              {route.kind === 'relay' ? t('Through {relay}, end-to-end encrypted', { relay: route.host }) : t('Direct (development)')}
            </Text>
          </View>
        </View>
        <View style={{ gap: 4 }}>
          <Text variant="label" tone="muted">
            {t('Key fingerprint')}
          </Text>
          <Text variant="title" selectable style={{ fontFamily: 'MonaspaceNeon-Regular', letterSpacing: 1 }}>
            {payloadFingerprint(payload)}
          </Text>
        </View>
      </View>

      <View style={{ marginTop: 24, gap: 8 }}>
        <Text variant="label" tone="muted">
          {t('This phone’s name')}
        </Text>
        <TextInput
          value={deviceName}
          onChangeText={(value) => set({ deviceName: value })}
          autoCorrect={false}
          editable={!busy}
          placeholder={t('Device name')}
          placeholderTextColor={c.textMuted}
          accessibilityLabel={t('Device name')}
          style={field}
        />
        <Text variant="caption" tone="muted">
          {t('Your Mac lists the phone under this name, so you can remove it later.')}
        </Text>
      </View>

      {payload.pw ? (
        <View style={{ marginTop: 20, gap: 8 }}>
          <Text variant="label" tone="muted">
            {t('Password')}
          </Text>
          <TextInput
            value={password}
            onChangeText={(value) => set({ password: value, failure: null })}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            editable={!busy}
            placeholder={t('Your Mac asks for one for new phones')}
            placeholderTextColor={c.textMuted}
            accessibilityLabel={t('Password')}
            onSubmitEditing={() => password && void connect()}
            style={{ ...field, borderWidth: wrongPassword ? 1.5 : 0, borderColor: c.error }}
          />
        </View>
      ) : null}

      {failure ? (
        <Text variant="body" tone="error" style={{ marginTop: 16 }} accessibilityLiveRegion="polite">
          {failureText(failure)}
        </Text>
      ) : null}
      {pairedTo && !failure ? (
        <Text variant="caption" tone="muted" style={{ marginTop: 16 }}>
          {t('This phone is paired with {mac}. Pairing again replaces it.', { mac: pairedTo })}
        </Text>
      ) : null}
    </PairShell>
  )
}
