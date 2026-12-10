import assert from 'node:assert/strict'
import { test } from 'node:test'
import { agentText, phoneNote } from './phone-note.ts'

test('a message from the phone reaches the agent with the note after the text', () => {
  const out = agentText('fix the login bug', 'phone', 'en')
  assert.ok(out.startsWith('fix the login bug\n\n<ladder-context>'))
  assert.ok(out.endsWith('</ladder-context>'))
  assert.match(out, /Ladder phone app/)
  assert.match(out, /fenced code block/)
})

test('a message from the Mac reaches the agent unchanged', () => {
  assert.equal(agentText('fix the login bug', undefined, 'en'), 'fix the login bug')
  assert.equal(agentText('fix the login bug', undefined, 'it'), 'fix the login bug')
})

test('the note follows the app language', () => {
  assert.match(agentText('ciao', 'phone', 'it'), /app Ladder sul telefono/)
  assert.notEqual(phoneNote('it'), phoneNote('en'))
})

test('a slash command from the phone is left alone, so the note does not become its arguments', () => {
  assert.equal(agentText('/compact', 'phone', 'en'), '/compact')
  assert.equal(agentText('  /review focus on auth', 'phone', 'en'), '  /review focus on auth')
})

test('an empty text from the phone carries only the note', () => {
  assert.equal(agentText('', 'phone', 'en'), phoneNote('en'))
})
