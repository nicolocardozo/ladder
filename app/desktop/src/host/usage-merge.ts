import type { UsageWindow } from '@shared/protocol'

/** Reset times of the same period can differ slightly between sources (ISO string from the plan read, seconds from session events). */
const SAME_PERIOD_SECONDS = 10 * 60

/**
 * One window reported by a session, applied over the one already known.
 * Session rate limit events often carry only a status, with no utilization: within the same period
 * the last known percentage (and its breakdown) stays, so the row keeps its bar instead of turning into "OK".
 */
export function mergeUsageWindow(previous: UsageWindow | undefined, incoming: UsageWindow): UsageWindow {
  if (!previous || incoming.percent !== null || previous.percent === null) return incoming
  const samePeriod = previous.resetsAt === null || incoming.resetsAt === null || Math.abs(previous.resetsAt - incoming.resetsAt) <= SAME_PERIOD_SECONDS
  if (!samePeriod) return incoming
  return {
    ...previous,
    ...incoming,
    percent: previous.percent,
    resetsAt: incoming.resetsAt ?? previous.resetsAt,
    // "allowed" says nothing new about a window already near its limit; a rejection or a warning does.
    state: incoming.state === 'ok' && previous.state === 'warning' ? 'warning' : incoming.state,
    ...(previous.breakdown ? { breakdown: previous.breakdown } : {})
  }
}

/** Windows reported by a session, merged by key into the known ones: the others stay as they are. */
export function mergeUsageWindows(known: UsageWindow[], incoming: UsageWindow[]): UsageWindow[] {
  const merged = new Map(known.map((w) => [w.key, w]))
  for (const window of incoming) merged.set(window.key, mergeUsageWindow(merged.get(window.key), window))
  return [...merged.values()]
}
