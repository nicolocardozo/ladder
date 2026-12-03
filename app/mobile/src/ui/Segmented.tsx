// Segmented control: a few mutually exclusive options in a pill, the chosen one raised. Radio semantics for screen readers.
import * as Haptics from 'expo-haptics'
import { Pressable, View } from 'react-native'
import { useTheme } from '@/theme/theme'
import { Text } from './Text'

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (value: T) => void }) {
  const { c } = useTheme()
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', backgroundColor: c.surface, borderRadius: 10, padding: 2 }}>
      {options.map((option) => {
        const selected = option.id === value
        return (
          <Pressable
            key={option.id}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => {
              if (selected) return
              void Haptics.selectionAsync()
              onChange(option.id)
            }}
            style={{ flex: 1, minHeight: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 8, paddingHorizontal: 10, backgroundColor: selected ? c.background : 'transparent' }}
          >
            <Text variant="label" style={{ color: selected ? c.text : c.textMuted }}>
              {option.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}
