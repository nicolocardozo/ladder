// Code block of an agent reply: a header with the language and Copy, as on the Mac, then the code in Monaspace Neon.
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { memo, useEffect, useRef, useState } from 'react'
import { Pressable, View } from 'react-native'
import { t } from '@shared/i18n'
import { useTheme } from '@/theme/theme'
import { RADIUS } from '@/theme/type'
import { MIN_TOUCH } from '@/ui/Button'
import { Icon } from '@/ui/Icon'
import { Text } from '@/ui/Text'

export const CODE_FONT = 'MonaspaceNeon-Regular'
const COPIED_MS = 1500
const HEADER = 32

/** Copies `text` with a haptic and keeps "Copied" on for a moment. */
export function useCopy(): { copied: boolean; copy: (text: string) => Promise<void> } {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    []
  )
  const copy = async (text: string) => {
    await Clipboard.setStringAsync(text)
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    setCopied(true)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), COPIED_MS)
  }
  return { copied, copy }
}

export const CodeBlock = memo(function CodeBlock({ code, lang }: { code: string; lang: string | null }) {
  const { c } = useTheme()
  const { copied, copy } = useCopy()
  return (
    <View style={{ backgroundColor: c.codeBackground, borderRadius: RADIUS.md, marginBottom: 10, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: HEADER, paddingLeft: 12 }}>
        <Text variant="caption" tone="muted" numberOfLines={1} style={{ flexShrink: 1, fontFamily: CODE_FONT }}>
          {lang ?? ''}
        </Text>
        <Pressable
          onPress={() => void copy(code)}
          accessibilityRole="button"
          accessibilityLabel={copied ? t('Copied') : t('Copy code')}
          // The visible row is short; the touch area reaches the platform minimum.
          hitSlop={{ top: (MIN_TOUCH - HEADER) / 2, bottom: (MIN_TOUCH - HEADER) / 2 }}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, height: HEADER, paddingHorizontal: 12, opacity: pressed ? 0.5 : 1 })}
        >
          <Icon name={copied ? 'check' : 'copy'} size={15} color={copied ? c.success : c.textMuted} />
          <Text variant="caption" tone={copied ? 'success' : 'muted'}>
            {copied ? t('Copied') : t('Copy')}
          </Text>
        </Pressable>
      </View>
      <Text selectable style={{ fontFamily: CODE_FONT, fontSize: 13, lineHeight: 20, color: c.text, paddingHorizontal: 12, paddingBottom: 12 }}>
        {code}
      </Text>
    </View>
  )
})
