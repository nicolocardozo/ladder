// Executable plan, from its card in the chat.
import { useLocalSearchParams } from 'expo-router'
import { PlanScreenView } from '@/features/session/PlanScreen'

export default function PlanRoute() {
  const { planId } = useLocalSearchParams<{ planId: string }>()
  return <PlanScreenView planId={planId} />
}
