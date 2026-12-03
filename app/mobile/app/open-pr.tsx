// "Open a pull request", from the session actions.
import { useLocalSearchParams } from 'expo-router'
import { OpenPrScreen } from '@/features/session/OpenPr'

export default function OpenPrRoute() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>()
  return <OpenPrScreen sessionId={sessionId} />
}
