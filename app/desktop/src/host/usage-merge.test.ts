import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { UsageWindow } from '../shared/protocol.ts'
import { mergeUsageWindow, mergeUsageWindows } from './usage-merge.ts'

const RESET = 1_800_000_000

function window(patch: Partial<UsageWindow> = {}): UsageWindow {
  return { key: 'seven_day', minutes: 10080, model: null, percent: 42, resetsAt: RESET, state: 'ok', ...patch }
}

test('a status-only event keeps the last known percentage of the same period', () => {
  const previous = window({ breakdown: [{ label: 'Claude Code', percent: 40 }] })
  const merged = mergeUsageWindow(previous, window({ percent: null }))
  assert.equal(merged.percent, 42)
  assert.equal(merged.state, 'ok')
  assert.deepEqual(merged.breakdown, [{ label: 'Claude Code', percent: 40 }])
})

test('reset times a few seconds apart still count as the same period', () => {
  const merged = mergeUsageWindow(window({ resetsAt: RESET + 1 }), window({ percent: null }))
  assert.equal(merged.percent, 42)
  assert.equal(merged.resetsAt, RESET)
})

test('an event without a reset time keeps the known one', () => {
  const merged = mergeUsageWindow(window(), window({ percent: null, resetsAt: null }))
  assert.equal(merged.percent, 42)
  assert.equal(merged.resetsAt, RESET)
})

test('a status-only event of a new period replaces the old percentage', () => {
  const next = window({ percent: null, resetsAt: RESET + 7 * 24 * 3600 })
  assert.deepEqual(mergeUsageWindow(window(), next), next)
})

test('an event with its own percentage replaces the window', () => {
  const next = window({ percent: 55 })
  assert.deepEqual(mergeUsageWindow(window({ breakdown: [{ label: 'Chat', percent: 2 }] }), next), next)
})

test('a warning or a rejection wins over the known state, an allowed status does not clear a warning', () => {
  assert.equal(mergeUsageWindow(window(), window({ percent: null, state: 'limited' })).state, 'limited')
  assert.equal(mergeUsageWindow(window({ percent: 85, state: 'warning' }), window({ percent: null })).state, 'warning')
  assert.equal(mergeUsageWindow(window({ percent: 100, state: 'limited' }), window({ percent: null })).state, 'ok')
})

test('windows the event does not mention stay as they are, new ones are added', () => {
  const fable = window({ key: 'model:Fable', model: 'Fable', percent: 29 })
  const merged = mergeUsageWindows([window(), fable], [window({ percent: null }), window({ key: 'five_hour', minutes: 300, percent: null })])
  assert.deepEqual(
    merged.map((w) => [w.key, w.percent]),
    [
      ['seven_day', 42],
      ['model:Fable', 29],
      ['five_hour', null]
    ]
  )
})
