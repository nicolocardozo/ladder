import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { SessionSummary } from '../../../desktop/src/shared/protocol.ts'
import { signalsOf, sessionState } from './session-state.ts'

const session = (patch: Partial<SessionSummary> = {}): SessionSummary =>
  ({ id: 's', projectId: 'p', title: 'T', run: 'idle', unread: false, queue: [], archived: false, openRequests: 0, waitingSince: null, activityAt: 1, createdAt: 1, ...patch }) as unknown as SessionSummary

test('an error counts until it is seen', () => {
  assert.equal(sessionState(session({ run: 'error', unread: true })), 'error')
  assert.equal(sessionState(session({ run: 'error', unread: false })), 'idle')
  assert.equal(signalsOf([session({ run: 'error', unread: true }), session({ run: 'error' })]).error, 1)
})

test('a seen error with queued messages shows the queue', () => {
  assert.equal(sessionState(session({ run: 'error', queue: [{}] as SessionSummary['queue'] })), 'queued')
})
