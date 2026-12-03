// Demo answers for the screens beyond the chat: usage, local servers, branch and pull request, turn diffs, plans.
// Generic data only (acme-web, /Users/dev/…). The fake host asks here for every command it doesn't handle itself.
import type { AgentId, ChatItem, GeneratedPr, GitStatus, LocalServer, RemoteCommand, RemoteFilePatch, RemoteTurnDiff, SessionSummary, UsageRange, UsageReport } from '@shared/protocol'
import type { PlanState, PlanTask, PlanTaskRun } from '@shared/plan'

const HOUR = 3_600_000
const DAY = 24 * HOUR

/** Stable pseudo-random numbers: the demo shows the same chart every time. */
function wave(i: number): number {
  return 0.55 + 0.45 * Math.sin(i * 1.7) * Math.cos(i * 0.6) + (i % 7 === 3 ? 0.8 : 0)
}

export function demoUsage(range: UsageRange, now = Date.now()): UsageReport {
  const hourly = range === '24h'
  const count = { '24h': 24, '7d': 7, '30d': 30, '90d': 90 }[range]
  const step = hourly ? HOUR : DAY
  const start = new Date(now - (count - 1) * step)
  if (!hourly) start.setHours(0, 0, 0, 0)
  const scale = hourly ? 9 : 210
  const series = Array.from({ length: count }, (_, i) => {
    const claude = Math.max(0, wave(i) * scale)
    const codex = i % 4 === 1 ? claude * 0.18 : 0
    return { at: start.getTime() + i * step, costUsd: { 'claude-code': claude, codex }, tokens: { 'claude-code': claude * 3_200_000, codex: codex * 2_100_000 } }
  })
  const claudeCost = series.reduce((s, b) => s + b.costUsd['claude-code'], 0)
  const codexCost = series.reduce((s, b) => s + b.costUsd.codex, 0)
  const claudeTokens = series.reduce((s, b) => s + b.tokens['claude-code'], 0)
  const codexTokens = series.reduce((s, b) => s + b.tokens.codex, 0)
  const total = claudeCost + codexCost
  return {
    range,
    from: series[0].at,
    to: now,
    bucketMs: step,
    series,
    agents: [
      { agent: 'claude-code', costUsd: claudeCost, tokens: claudeTokens, unpricedTokens: 0 },
      { agent: 'codex', costUsd: codexCost, tokens: codexTokens, unpricedTokens: 0 }
    ],
    projects: [
      { projectId: 'p-web', name: 'acme-web', costUsd: total * 0.52, tokens: (claudeTokens + codexTokens) * 0.52 },
      { projectId: 'p-api', name: 'acme-api', costUsd: total * 0.31, tokens: (claudeTokens + codexTokens) * 0.31 },
      { projectId: null, name: '', costUsd: total * 0.17, tokens: (claudeTokens + codexTokens) * 0.17 }
    ],
    models: [
      { agent: 'claude-code', model: 'claude-opus-5-5', costUsd: claudeCost * 0.7, tokens: claudeTokens * 0.62 },
      { agent: 'claude-code', model: 'claude-sonnet-5-5', costUsd: claudeCost * 0.3, tokens: claudeTokens * 0.38 },
      { agent: 'codex', model: 'gpt-5.6-sol', costUsd: codexCost, tokens: codexTokens }
    ],
    totalCostUsd: total,
    totalTokens: claudeTokens + codexTokens,
    unpricedTokens: 0
  }
}

export const DEMO_SERVERS: LocalServer[] = [
  { pid: 41231, projectId: 'p-web', command: 'node', ports: [5173], cwd: '/Users/dev/acme-web' },
  { pid: 41877, projectId: 'p-api', command: 'python3', ports: [8000, 8001], cwd: '/Users/dev/acme-api' }
]

export function demoGitStatus(session: SessionSummary): GitStatus {
  return {
    root: `/Users/dev/${session.projectId}`,
    branch: session.worktree?.branch ?? 'feat/pagination',
    upstream: null,
    hasUpstream: false,
    ahead: 0,
    behind: 0,
    dirty: 3,
    added: 128,
    removed: 41,
    isWorktree: !!session.worktree
  }
}

export function demoPrText(): GeneratedPr {
  return {
    title: 'Unify pagination in payments and movements',
    body: '- One controlled `Pagination` component for both tables\n- Page size remembered per table\n- Tests for the first, last and empty page\n\nChangelog: Payments and movements now page the same way and remember the page size.',
    issue: null,
    base: 'main',
    files: 6,
    truncated: null
  }
}

const SAMPLE_PATCH = `@@ -1,9 +1,14 @@
-import { usePager } from './pager'
+import { useState } from 'react'

 interface PaginationProps {
   page: number
   pageCount: number
-  onChange: (page: number) => void
+  onPageChange: (page: number) => void
+  /** How many page buttons around the current one. */
+  siblings?: number
 }

-export function Pagination(props: PaginationProps) {
-  return usePager(props)
+export function Pagination({ page, pageCount, onPageChange, siblings = 1 }: PaginationProps) {
+  const [hover, setHover] = useState<number | null>(null)
+  return <Pages page={page} count={pageCount} around={siblings} hover={hover} onHover={setHover} onPick={onPageChange} />
 }`

/** Files of a demo turn: those of its end row, or a fixed pair. */
export function demoTurnDiff(items: ChatItem[] | undefined, turnId: string, path?: string): RemoteTurnDiff | RemoteFilePatch {
  const end = items?.find((i): i is Extract<ChatItem, { kind: 'turn-end' }> => i.kind === 'turn-end' && i.turnId === turnId)
  const files = end?.files.length ? end.files : [{ path: 'src/components/Pagination.tsx', status: 'M' as const, added: 9, removed: 5 }]
  if (!path) return { files, live: false }
  const file = files.find((f) => f.path === path)
  if (!file) throw new Error('This file is not part of the turn.')
  return { path: file.path, oldPath: file.oldPath ?? null, patch: SAMPLE_PATCH, binary: false, tooLarge: false }
}

/** A plan in the demo: three tasks, paused at the stop point after the second. */
export function demoPlan(sessionId: string, projectId: string, now = Date.now()): PlanState {
  const task = (id: string, title: string, kind: PlanTask['kind'], agent: AgentId, after: string[]): PlanTask => ({ id, title, instruction: '', kind, agent, model: null, effort: null, permission: 'edit', after, doneWhen: null, onBlocking: null })
  const run = (taskId: string, status: PlanTaskRun['status'], agent: AgentId, minutes: number | null): PlanTaskRun => ({
    taskId,
    status,
    sessionId: null,
    agent,
    model: null,
    effort: null,
    iteration: 1,
    attempt: 1,
    cwd: null,
    worktree: null,
    startedAt: minutes === null ? null : now - minutes * 60_000,
    endedAt: status === 'completed' ? now - (minutes ?? 0) * 60_000 + 9 * 60_000 : null,
    result: null,
    error: null,
    queuedBehind: null,
    waiting: false,
    files: status === 'completed' ? { added: 0, removed: 0, count: 0 } : null
  })
  return {
    id: 'plan-demo',
    sessionId,
    projectId,
    status: 'paused',
    revision: 3,
    plan: {
      goal: 'Unify pagination across payments and movements',
      constraints: [],
      tasks: [
        task('analysis', 'Map the two pagination implementations', 'plan', 'claude-code', []),
        task('component', 'Write the shared Pagination component', 'implement', 'claude-code', ['analysis']),
        task('review', 'Review the change and run the tests', 'review', 'codex', ['component'])
      ],
      stopAfter: ['component']
    },
    author: 'claude-code',
    updateReason: null,
    pendingUpdate: null,
    runs: [run('analysis', 'completed', 'claude-code', 30), run('component', 'completed', 'claude-code', 24), run('review', 'pending', 'codex', null)],
    pause: { reason: 'stop-point', taskId: 'component', message: 'The shared Pagination component is written. Check it, then continue with the review.', choices: ['continue', 'stop'], at: now - 2 * 60_000 },
    workspace: { kind: 'main', path: '/Users/dev/acme-web', branch: null, base: null },
    createdAt: now - 40 * 60_000,
    updatedAt: now - 2 * 60_000,
    approvedAt: now - 35 * 60_000,
    endedAt: null
  }
}

/** Answer for the commands the chat demo doesn't cover; undefined = not one of these. */
export function demoExtra(command: RemoteCommand, ctx: { session: (id: string) => SessionSummary; items: (id: string) => ChatItem[] | undefined; plans: Map<string, PlanState>; servers: LocalServer[] }): unknown {
  switch (command.type) {
    case 'usage.report':
      return demoUsage(command.range)
    case 'servers.list':
      return structuredClone(ctx.servers)
    case 'servers.stop': {
      const index = ctx.servers.findIndex((s) => s.pid === command.pid)
      if (index === -1) throw new Error('That server is no longer running.')
      ctx.servers.splice(index, 1)
      return null
    }
    case 'git.status':
      return demoGitStatus(ctx.session(command.sessionId))
    case 'text.pr':
      ctx.session(command.sessionId)
      return new Promise((resolve) => setTimeout(() => resolve(demoPrText()), 900))
    case 'text.cancel':
      return null
    case 'session.diff':
      return demoTurnDiff(ctx.items(command.sessionId), command.turnId, command.path)
    case 'plan.get': {
      const plan = ctx.plans.get(command.planId)
      if (!plan) throw new Error('Plan not found.')
      return structuredClone(plan)
    }
    default:
      return undefined
  }
}
