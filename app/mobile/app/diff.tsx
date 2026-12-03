// Diff of one file of a turn, opened from the turn sheet. Root route, like Usage.
import { useLocalSearchParams } from 'expo-router'
import { FileDiffScreen } from '@/features/session/FileDiff'

export default function DiffRoute() {
  const p = useLocalSearchParams<{ sessionId: string; turnId: string; path: string; oldPath?: string }>()
  return <FileDiffScreen sessionId={p.sessionId} turnId={p.turnId} path={p.path} oldPath={p.oldPath || undefined} />
}
