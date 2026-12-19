import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { TerminalInfo } from '../shared/protocol.ts'
import { AgentTerminals, finishedToClose } from './agent-terminals.ts'

const term = (id: string, createdAt: number, patch: Partial<TerminalInfo> = {}): TerminalInfo => ({
  id, projectId: 'p1', sessionId: 's1', kind: 'run', title: id, cwd: '/tmp/p', command: id, state: 'exited', exitCode: 0, createdAt, port: null, origin: 'agent', ...patch
})

const none = () => false

test('only the oldest finished terminals of the agent are closed', () => {
  const list = [term('a', 1), term('b', 2, { exitCode: 1 }), term('c', 3), term('d', 4), term('e', 5)]
  assert.deepEqual(finishedToClose(list, none), ['b', 'a'])
  assert.deepEqual(finishedToClose(list.slice(0, 3), none), [])
})

test('running terminals, the user\'s own and those to keep stay', () => {
  const recent = [term('x', 10), term('y', 11), term('z', 12)]
  const list = [term('running', 1, { state: 'running', exitCode: null }), term('mine', 2, { origin: undefined }), term('shell', 3, { kind: 'shell', origin: undefined }), term('web', 4, { kind: 'service', origin: undefined, state: 'stopped' }), term('seen', 5), term('old', 6), ...recent]
  assert.deepEqual(finishedToClose(list, (id) => id === 'seen'), ['old'])
})

test('a command stays unread until the agent gets its end', async () => {
  const terminals = new Map<string, TerminalInfo>()
  const agent = new AgentTerminals({
    t: (text) => text,
    info: () => ({ projectId: 'p1', permission: 'full', usable: true }),
    spawn: (_session, command) => {
      const terminal = term(command, terminals.size, { state: 'running', exitCode: null })
      terminals.set(command, terminal)
      return terminal
    },
    get: (id) => terminals.get(id) ?? null,
    list: () => [...terminals.values()],
    output: () => '',
    onceExit: async () => 0,
    stop: async () => {},
    confirm: async () => true
  })
  const signal = new AbortController().signal
  await agent.call('s1', 'run_in_terminal', { command: 'build', wait_sec: 0 }, signal)
  terminals.set('build', term('build', 0, { exitCode: 1 }))
  assert.equal(agent.isUnread('build'), true)
  const answer = await agent.call('s1', 'read_terminal', { terminalId: 'build' }, signal)
  assert.match(answer.text, /ended with an error/)
  assert.equal(agent.isUnread('build'), false)
  agent.restarted('build')
  assert.equal(agent.isUnread('build'), true)
})
