import assert from 'node:assert/strict'
import test from 'node:test'
import { appLink, schemeForBundleId, setAppScheme } from './app-link.ts'

test('each build variant opens its own links', () => {
  assert.equal(schemeForBundleId('dev.example.ladder.mobile'), 'ladder')
  assert.equal(schemeForBundleId('dev.example.ladder.mobile.dev'), 'ladder-dev')
  assert.equal(schemeForBundleId('dev.example.ladder.mobile.preview'), 'ladder-preview')
  assert.equal(schemeForBundleId(null), 'ladder')
  setAppScheme('ladder-dev')
  assert.equal(appLink('session/s1'), 'ladder-dev://session/s1')
  assert.equal(appLink(), 'ladder-dev://')
  setAppScheme('ladder')
})
