// Session actions (branch, pull request, hand-off), from the session header.
import { useLocalSearchParams } from 'expo-router'
import { SessionActionsScreen } from '@/features/session/SessionActions'

export default function SessionActionsRoute() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>()
  return <SessionActionsScreen sessionId={sessionId} />
}
