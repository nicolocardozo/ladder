// Follow a session on the Lock Screen and in the Dynamic Island (iOS). The switch sits in the session actions: one tap turns
// it on or off for this session, regardless of auto-start.
import * as Haptics from 'expo-haptics'
import { t } from '@shared/i18n'
import { liveActivitySupported } from '@/host/live-activity'
import { follows } from '@/lib/live-activity'
import { IOS } from '@/lib/platform'
import { usePrefs } from '@/store/prefs'
import { useLive } from '@/store/live'
import { useToast } from '@/ui/toast'

/** Whether the session is followed and how to change it; null where Live Activities do not exist (Android, builds without the extension). */
export function useFollow(sessionId: string): { on: boolean; toggle: () => void } | null {
  const live = usePrefs((s) => s.live)
  const opened = useLive((s) => !!s.opened[sessionId])
  if (!IOS || !liveActivitySupported()) return null
  const on = follows(live, sessionId, opened)
  const toggle = () => {
    const prefs = usePrefs.getState()
    // Turning it on while the global switch is off turns the switch on: the intent is clear.
    if (!on) prefs.setLive({ enabled: true })
    prefs.setSessionFollow(sessionId, on ? 'off' : 'on')
    void Haptics.selectionAsync()
    useToast.getState().show(on ? t('Stopped following on the Lock Screen.') : t('Following on the Lock Screen while it works.'))
  }
  return { on, toggle }
}
