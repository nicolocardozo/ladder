import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ProjectUiState, SessionSummary } from '../../../shared/protocol.ts'
import { groupForNewSession, groupOnUpsert } from './session-groups.ts'

type Session = Parameters<typeof groupForNewSession>[0]
const session = (id: string, extra: Partial<Session> = {}): Session => ({ id, projectId: 'p', archived: false, ...extra })
const ui = (groupOf: Record<string, string>, groups = ['g1']): ProjectUiState =>
  ({ tabs: [], activeTab: null, scroll: {}, groups: groups.map((id) => ({ id, name: id })), groupOf }) as ProjectUiState
const byId = (...list: Session[]) => Object.fromEntries(list.map((s) => [s.id, s]))

const coordinator = session('lead', { plan: { planId: 'plan1', role: 'coordinator', taskId: null } })
const task = session('task', { plan: { planId: 'plan1', role: 'task', taskId: 't1' } })

test('a plan task joins the group of the session that wrote the plan', () => {
  assert.equal(groupForNewSession(task, ui({ lead: 'g1' }), { plan1: { sessionId: 'lead' } }, byId(coordinator)), 'g1')
})

test('without the plan state the coordinator is found by its plan', () => {
  assert.equal(groupForNewSession(task, ui({ lead: 'g1' }), {}, byId(coordinator)), 'g1')
})

test('a handoff and a session started by an agent follow their origin', () => {
  const origin = session('origin')
  const handoff = session('handoff', { handoffFrom: { sessionId: 'origin', agent: 'claude-code' } })
  const started = session('started', { origin: { kind: 'agent', sessionId: 'origin', agent: 'codex' } as SessionSummary['origin'] })
  assert.equal(groupForNewSession(handoff, ui({ origin: 'g1' }), {}, byId(origin)), 'g1')
  assert.equal(groupForNewSession(started, ui({ origin: 'g1' }), {}, byId(origin)), 'g1')
})

test('no group when the source is ungrouped, the group is gone or the source is in another project', () => {
  assert.equal(groupForNewSession(task, ui({}), { plan1: { sessionId: 'lead' } }, byId(coordinator)), null)
  assert.equal(groupForNewSession(task, ui({ lead: 'g1' }, []), { plan1: { sessionId: 'lead' } }, byId(coordinator)), null)
  assert.equal(groupForNewSession(task, ui({ lead: 'g1' }), { plan1: { sessionId: 'lead' } }, byId({ ...coordinator, projectId: 'other' })), null)
})

test('sessions already placed, child sessions and plain sessions are left alone', () => {
  const plans = { plan1: { sessionId: 'lead' } }
  assert.equal(groupForNewSession(task, ui({ lead: 'g1', task: 'g2' }, ['g1', 'g2']), plans, byId(coordinator)), null)
  const child = session('child', { parent: { sessionId: 'lead', role: 'advisor', itemId: 'i' }, handoffFrom: { sessionId: 'lead', agent: 'codex' } })
  assert.equal(groupForNewSession(child, ui({ lead: 'g1' }), plans, byId(coordinator)), null)
  assert.equal(groupForNewSession(session('plain'), ui({ lead: 'g1' }), plans, byId(coordinator)), null)
})

test('a task session announced before its plan link joins the group when the link arrives', () => {
  const plans = { plan1: { sessionId: 'lead' } }
  const sessions = byId(coordinator)
  const bare = session('task')
  assert.equal(groupOnUpsert(undefined, bare, ui({ lead: 'g1' }), plans, sessions), null)
  assert.equal(groupOnUpsert(bare, task, ui({ lead: 'g1' }), plans, { ...sessions, task: bare }), 'g1')
})

test('later updates do not move a session back into the group', () => {
  const plans = { plan1: { sessionId: 'lead' } }
  assert.equal(groupOnUpsert(task, { ...task }, ui({ lead: 'g1' }), plans, byId(coordinator, task)), null)
  const origin = session('origin')
  const handoff = session('handoff', { handoffFrom: { sessionId: 'origin', agent: 'claude-code' } })
  assert.equal(groupOnUpsert(handoff, handoff, ui({ origin: 'g1' }), {}, byId(origin, handoff)), null)
})
