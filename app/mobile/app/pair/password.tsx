// Older step of the pairing flow, now part of another screen: links and back navigation land on the current one.
import { Redirect } from 'expo-router'

export default function Moved() {
  return <Redirect href="/pair/confirm" />
}
