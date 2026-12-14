// Chat groups for sessions that Ladder opens on its own (plan tasks, handoffs, sessions started by an agent).
import type { ProjectUiState, SessionSummary } from '@shared/protocol'

type Session = Pick<SessionSummary, 'id' | 'projectId' | 'archived' | 'parent' | 'plan' | 'handoffFrom' | 'origin'>

/** Session this one was born from: the plan's coordinator, the handoff origin or the agent that started it. */
export function sourceSessionId(session: Session, plans: Record<string, { sessionId: string }>, sessions: Record<string, Session>): string | null {
  if (session.handoffFrom) return session.handoffFrom.sessionId
  if (session.plan?.role === 'task') {
    const planId = session.plan.planId
    const known = plans[planId]?.sessionId
    if (known) return known
    // The plan's state can arrive after its first task: the coordinator also says which plan it holds.
    return Object.values(sessions).find((s) => s.plan?.role === 'coordinator' && s.plan.planId === planId)?.id ?? null
  }
  if (session.origin?.kind === 'agent') return session.origin.sessionId
  return null
}

/**
 * Group a session that just appeared should join: its source's, if the source is in the same project and in a group
 * that still exists. Null for sessions already placed, child sessions (they are not listed) and archived ones.
 */
export function groupForNewSession(session: Session, ui: ProjectUiState | undefined, plans: Record<string, { sessionId: string }>, sessions: Record<string, Session>): string | null {
  if (session.archived || session.parent || ui?.groupOf?.[session.id]) return null
  const sourceId = sourceSessionId(session, plans, sessions)
  if (!sourceId || sessions[sourceId]?.projectId !== session.projectId) return null
  const groupId = ui?.groupOf?.[sourceId]
  return groupId && ui?.groups?.some((g) => g.id === groupId) ? groupId : null
}

/**
 * Group to assign on a `session.upsert`, or null. Only when the session arrives, and when it becomes a plan task:
 * the host announces a task session before linking it to its plan, so the first upsert has no `plan`.
 * Later updates never move a session you took out of a group.
 */
export function groupOnUpsert(before: Session | undefined, session: Session, ui: ProjectUiState | undefined, plans: Record<string, { sessionId: string }>, sessions: Record<string, Session>): string | null {
  const arriving = !before || (!before.plan && session.plan?.role === 'task')
  return arriving ? groupForNewSession(session, ui, plans, sessions) : null
}
