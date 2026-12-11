import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ChatItem } from '../../../shared/protocol.ts'
import { applySessionItems, type ItemsState } from './chat-items.ts'

const item = (seq: number, text = `m${seq}`): ChatItem => ({ id: `i${seq}`, seq, kind: 'user', text }) as unknown as ChatItem
const seqs = (state: ItemsState, sessionId = 's') => state.items[sessionId]?.map((i) => i.seq)
const empty: ItemsState = { items: {}, itemsLoaded: {} }

test('live items for a session never opened do not count as its history', () => {
  const state = applySessionItems(empty, { sessionId: 's', items: [item(40), item(41)], replace: false })
  assert.deepEqual(seqs(state), [40, 41])
  assert.equal(state.itemsLoaded.s, undefined)
})

test('the snapshot after live items brings the whole history back', () => {
  let state = applySessionItems(empty, { sessionId: 's', items: [item(40)], replace: false })
  state = applySessionItems(state, { sessionId: 's', items: [item(2), item(1), item(40)], replace: true })
  assert.deepEqual(seqs(state), [1, 2, 40])
  assert.equal(state.itemsLoaded.s, true)
})

test('live items after the snapshot are merged in order and update existing rows', () => {
  let state = applySessionItems(empty, { sessionId: 's', items: [item(1), item(2)], replace: true })
  state = applySessionItems(state, { sessionId: 's', items: [item(3), item(2, 'edited')], replace: false })
  assert.deepEqual(seqs(state), [1, 2, 3])
  assert.equal((state.items.s[1] as Extract<ChatItem, { kind: 'user' }>).text, 'edited')
  assert.equal(state.itemsLoaded.s, true)
})

test('other sessions are left as they are', () => {
  let state = applySessionItems(empty, { sessionId: 'a', items: [item(1)], replace: true })
  state = applySessionItems(state, { sessionId: 'b', items: [item(7)], replace: false })
  assert.deepEqual(seqs(state, 'a'), [1])
  assert.deepEqual(state.itemsLoaded, { a: true })
})
