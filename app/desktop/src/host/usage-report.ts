// Token usage of the coding agents, read from the logs they already keep on the Mac: Claude Code writes every
// response with its usage in <config>/projects/**/*.jsonl, Codex in <home>/sessions/**/*.jsonl. Reading the logs
// covers sessions started outside Ladder too. The logs weigh gigabytes, so each file is read once and then only
// from where the last read stopped (they only grow); what was read is kept in a cache file.
// No path aliases: a test script imports it directly.
import { open, readdir, readFile, stat, writeFile, mkdir, rename } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { UsageAgent, UsageRange, UsageReport } from '../shared/protocol'
import { priceOf } from './usage-prices'

/** [uncached input, output, cache read, cache write 5 minutes, cache write 1 hour] */
type Counts = [number, number, number, number, number]

/** One response: [id, hour start, index in `models`, index in `cwds`, ...counts]. */
type UsageRow = [string, number, number, number, ...Counts]

interface FileEntry {
  size: number
  mtimeMs: number
  /** Bytes already read: always the end of a full line. */
  offset: number
  agent: UsageAgent
  models: string[]
  cwds: string[]
  rows: UsageRow[]
  /** Codex writes the model and folder once per turn, before the usage: kept between reads. */
  state?: { model: string; cwd: string }
}

interface CacheFile {
  version: number
  files: Record<string, FileEntry>
}

export interface UsageSource {
  agent: UsageAgent
  /** Folder whose `projects` (Claude) or `sessions` (Codex) holds the logs. */
  dir: string
}

const VERSION = 2
const HOUR = 3_600_000
const DAY = 24 * HOUR
const KEEP_MS = 90 * DAY
const RANGE_MS: Record<UsageRange, number> = { '24h': DAY, '7d': 7 * DAY, '30d': 30 * DAY, '90d': 90 * DAY }
const CHUNK = 4 * 1024 * 1024
// Claude Haiku 5.5 prices requests over 100K prompt tokens differently.
const LONG_PROMPT = 100_000
// A report within this time of the last scan reuses it.
const FRESH_MS = 30_000

const num = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0)

/** Usage of one Claude Code line, or null if it is not a response with usage. */
export function claudeUsage(line: string): { key: string; at: number; model: string; cwd: string; counts: Counts } | null {
  if (!line.includes('"usage"')) return null
  let o: { type?: string; requestId?: string; timestamp?: string; cwd?: string; message?: { id?: string; model?: string; usage?: Record<string, unknown> } }
  try {
    o = JSON.parse(line)
  } catch {
    return null
  }
  const message = o.message
  const usage = message?.usage
  if (o.type !== 'assistant' || !usage || !message?.model || message.model.startsWith('<')) return null
  const at = Date.parse(o.timestamp ?? '')
  if (!Number.isFinite(at)) return null
  // Recent versions put the real numbers in `iterations` (one per API call) and leave the top level at zero.
  const parts = Array.isArray(usage.iterations) && usage.iterations.length > 0 ? (usage.iterations as Record<string, unknown>[]) : [usage]
  const counts: Counts = [0, 0, 0, 0, 0]
  let long = false
  for (const part of parts) {
    const written = num(part.cache_creation_input_tokens)
    const hour = num((part.cache_creation as Record<string, unknown> | undefined)?.ephemeral_1h_input_tokens)
    const input = num(part.input_tokens)
    const read = num(part.cache_read_input_tokens)
    counts[0] += input
    counts[1] += num(part.output_tokens)
    counts[2] += read
    counts[3] += Math.max(0, written - hour)
    counts[4] += hour
    // The long-prompt price applies per API call, so each call is measured on its own.
    if (input + read + written > LONG_PROMPT) long = true
  }
  if (counts.every((n) => n === 0)) return null
  let model = message.model
  if (model.startsWith('claude-haiku-5-5') && long) model = 'claude-haiku-5-5@long'
  if (usage.speed === 'fast') model = `${model}@fast`
  return { key: `c:${message.id ?? ''}:${o.requestId ?? ''}`, at, model, cwd: o.cwd ?? '', counts }
}

/** Reads a Codex line: it updates the turn's model and folder, or returns the usage of one response. */
export function codexUsage(line: string, state: { model: string; cwd: string }): { key: string; at: number; counts: Counts } | null {
  if (!line.includes('"session_meta"') && !line.includes('"turn_context"') && !line.includes('"token_usage_record"')) return null
  let o: { type?: string; timestamp?: string; payload?: Record<string, unknown> }
  try {
    o = JSON.parse(line)
  } catch {
    return null
  }
  const payload = o.payload ?? {}
  if (o.type === 'session_meta' || o.type === 'turn_context') {
    if (typeof payload.cwd === 'string') state.cwd = payload.cwd
    if (typeof payload.model === 'string') state.model = payload.model
    return null
  }
  if (o.type !== 'token_usage_record') return null
  const usage = (payload.usage ?? {}) as Record<string, unknown>
  const at = Date.parse(o.timestamp ?? '')
  if (!Number.isFinite(at) || typeof payload.response_id !== 'string') return null
  // OpenAI counts cached and cache-written tokens inside input_tokens, and reasoning inside output_tokens.
  const cached = num(usage.cached_input_tokens)
  const written = num(usage.cache_write_input_tokens)
  return { key: `x:${payload.response_id}`, at, counts: [Math.max(0, num(usage.input_tokens) - cached - written), num(usage.output_tokens), cached, written, 0] }
}

export function costOf(model: string, counts: Counts): number | null {
  // Fast mode costs twice the standard price on every model that has it.
  const fast = model.endsWith('@fast')
  const price = priceOf(fast ? model.slice(0, -'@fast'.length) : model)
  if (!price) return null
  const cost = (counts[0] * price.input + counts[1] * price.output + counts[2] * price.cacheRead + counts[3] * price.cacheWrite5m + counts[4] * price.cacheWrite1h) / 1_000_000
  return fast ? cost * 2 : cost
}

const tokensOf = (counts: Counts) => counts[0] + counts[1] + counts[2] + counts[3] + counts[4]

const indexIn = (list: string[], value: string): number => {
  const found = list.indexOf(value)
  if (found !== -1) return found
  list.push(value)
  return list.length - 1
}

const validCache = (data: unknown): data is CacheFile =>
  typeof data === 'object' && data !== null && (data as CacheFile).version === VERSION && typeof (data as CacheFile).files === 'object' && (data as CacheFile).files !== null

export class UsageScanner {
  private cache: CacheFile = { version: VERSION, files: {} }
  private loaded = false
  private scanning: Promise<void> | null = null
  private scannedAt = 0
  private buffer: Buffer | null = null

  constructor(
    private readonly deps: {
      cacheFile: string
      sources: () => UsageSource[]
      /** Project of a working folder (the deepest known root), or null. */
      projectOf: (cwd: string) => { id: string; name: string } | null
    }
  ) {}

  async report(range: UsageRange, now = Date.now()): Promise<UsageReport> {
    if (now - this.scannedAt > FRESH_MS) await this.scan()
    return this.build(range, now)
  }

  /** One scan at a time: a second caller waits for the one in progress. */
  scan(): Promise<void> {
    this.scanning ??= this.read().finally(() => {
      this.scanning = null
      this.scannedAt = Date.now()
      this.buffer = null
    })
    return this.scanning
  }

  private async read(): Promise<void> {
    if (!this.loaded) await this.load()
    const cutoff = Date.now() - KEEP_MS
    const present = new Set<string>()
    let changed = false
    for (const source of this.deps.sources()) {
      const root = join(source.dir, source.agent === 'claude-code' ? 'projects' : 'sessions')
      const names = await readdir(root, { recursive: true }).catch(() => [] as string[])
      for (const name of names) {
        if (!name.endsWith('.jsonl')) continue
        const path = join(root, name)
        const info = await stat(path).catch(() => null)
        if (!info || info.mtimeMs < cutoff) continue
        present.add(path)
        if (await this.readFile(path, source.agent, info.size, info.mtimeMs).catch(() => false)) changed = true
      }
    }
    for (const path of Object.keys(this.cache.files)) {
      if (present.has(path)) continue
      delete this.cache.files[path]
      changed = true
    }
    if (changed) await this.save().catch(() => undefined)
  }

  /** Reads what was added to the file since the last time; true if the entry changed. */
  private async readFile(path: string, agent: UsageAgent, size: number, mtimeMs: number): Promise<boolean> {
    const known = this.cache.files[path]
    if (known && known.size === size && known.mtimeMs === mtimeMs) return false
    // Shorter than before: the file was rewritten, read it again from the start. The entry is replaced only
    // after a complete read, so a failure halfway leaves the previous one.
    const entry: FileEntry =
      known && known.agent === agent && size >= known.offset
        ? { ...known, models: [...known.models], cwds: [...known.cwds], rows: [...known.rows], state: known.state && { ...known.state } }
        : { size: 0, mtimeMs: 0, offset: 0, agent, models: [], cwds: [], rows: [] }
    const state = entry.state ?? { model: '', cwd: '' }
    // Claude Code writes the same response on several lines (one per content block): one row is enough.
    const ids = new Set(entry.rows.map((row) => row[0]))
    const buffer = (this.buffer ??= Buffer.allocUnsafe(CHUNK))
    const handle = await open(path, 'r')
    try {
      let offset = entry.offset
      let rest = ''
      while (offset < size) {
        const { bytesRead } = await handle.read(buffer, 0, Math.min(CHUNK, size - offset), offset)
        if (bytesRead === 0) break
        const text = rest + buffer.toString('utf8', 0, bytesRead)
        const end = text.lastIndexOf('\n')
        if (end === -1) {
          rest = text
        } else {
          for (const line of text.slice(0, end).split('\n')) this.readLine(line, entry, state, ids)
          rest = text.slice(end + 1)
          // The read position stays at the end of the last full line: a line being written is read next time.
          entry.offset = offset + bytesRead - Buffer.byteLength(rest)
        }
        offset += bytesRead
      }
    } finally {
      await handle.close()
    }
    entry.size = size
    entry.mtimeMs = mtimeMs
    if (agent === 'codex') entry.state = state
    this.cache.files[path] = entry
    return true
  }

  private readLine(line: string, entry: FileEntry, state: { model: string; cwd: string }, ids: Set<string>): void {
    const claude = entry.agent === 'claude-code' ? claudeUsage(line) : null
    const usage = claude ?? (entry.agent === 'codex' ? codexUsage(line, state) : null)
    if (!usage || ids.has(usage.key)) return
    ids.add(usage.key)
    const model = claude ? claude.model : state.model || 'codex'
    const cwd = claude ? claude.cwd : state.cwd
    entry.rows.push([usage.key, Math.floor(usage.at / HOUR) * HOUR, indexIn(entry.models, model), indexIn(entry.cwds, cwd), ...usage.counts])
  }

  private build(range: UsageRange, now: number): UsageReport {
    const span = RANGE_MS[range]
    const bucketMs = range === '24h' ? HOUR : DAY
    const startOf = (at: number) => {
      if (bucketMs === HOUR) return Math.floor(at / HOUR) * HOUR
      const day = new Date(at)
      day.setHours(0, 0, 0, 0)
      return day.getTime()
    }
    const from = startOf(now - span + bucketMs)
    const series = new Map<number, UsageReport['series'][number]>()
    for (let at = from; at <= now; at = bucketMs === HOUR ? at + HOUR : startOf(at + DAY + HOUR)) {
      series.set(at, { at, costUsd: { 'claude-code': 0, codex: 0 }, tokens: { 'claude-code': 0, codex: 0 } })
    }
    const agents = new Map<UsageAgent, UsageReport['agents'][number]>()
    const projects = new Map<string, UsageReport['projects'][number]>()
    const models = new Map<string, UsageReport['models'][number]>()
    const projectCache = new Map<string, { id: string; name: string } | null>()
    // A resumed session copies earlier responses into a new file: each response counts once, whichever file still has it.
    const seen = new Set<string>()
    for (const path of Object.keys(this.cache.files).sort()) {
      const entry = this.cache.files[path]
      for (const row of entry.rows) {
        const [id, hour, modelIndex, cwdIndex] = row
        if (hour < from || hour > now || seen.has(id)) continue
        seen.add(id)
        const counts = row.slice(4) as Counts
        const model = entry.models[modelIndex] ?? ''
        const cwd = entry.cwds[cwdIndex] ?? ''
        const tokens = tokensOf(counts)
        const cost = costOf(model, counts)
        const bar = series.get(startOf(hour))
        if (bar) {
          bar.tokens[entry.agent] += tokens
          bar.costUsd[entry.agent] += cost ?? 0
        }
        const agent = agents.get(entry.agent) ?? { agent: entry.agent, costUsd: 0, tokens: 0, unpricedTokens: 0 }
        agent.tokens += tokens
        agent.costUsd += cost ?? 0
        if (cost === null) agent.unpricedTokens += tokens
        agents.set(entry.agent, agent)
        const shownModel = model.replace(/(@long|@fast)+$/, '')
        const modelKey = `${entry.agent}\t${shownModel}`
        const modelRow = models.get(modelKey) ?? { agent: entry.agent, model: shownModel, costUsd: cost === null ? null : 0, tokens: 0 }
        modelRow.tokens += tokens
        if (cost !== null) modelRow.costUsd = (modelRow.costUsd ?? 0) + cost
        models.set(modelKey, modelRow)
        if (!projectCache.has(cwd)) projectCache.set(cwd, cwd ? this.deps.projectOf(cwd) : null)
        const project = projectCache.get(cwd) ?? null
        const projectKey = project?.id ?? ''
        const projectRow = projects.get(projectKey) ?? { projectId: project?.id ?? null, name: project?.name ?? '', costUsd: 0, tokens: 0 }
        projectRow.tokens += tokens
        projectRow.costUsd += cost ?? 0
        projects.set(projectKey, projectRow)
      }
    }
    const byCost = <T extends { costUsd: number | null; tokens: number }>(a: T, b: T) => (b.costUsd ?? 0) - (a.costUsd ?? 0) || b.tokens - a.tokens
    const agentList = [...agents.values()].sort(byCost)
    return {
      range,
      from,
      to: now,
      bucketMs,
      series: [...series.values()],
      agents: agentList,
      projects: [...projects.values()].sort(byCost),
      models: [...models.values()].sort(byCost),
      totalCostUsd: agentList.reduce((sum, a) => sum + a.costUsd, 0),
      totalTokens: agentList.reduce((sum, a) => sum + a.tokens, 0),
      unpricedTokens: agentList.reduce((sum, a) => sum + a.unpricedTokens, 0)
    }
  }

  private async load(): Promise<void> {
    this.loaded = true
    try {
      const data: unknown = JSON.parse(await readFile(this.deps.cacheFile, 'utf8'))
      // Another version or an unexpected shape: the first scan reads everything again.
      if (validCache(data)) this.cache = data
    } catch {
      // No cache yet, or unreadable.
    }
  }

  private async save(): Promise<void> {
    await mkdir(dirname(this.deps.cacheFile), { recursive: true })
    const temporary = `${this.deps.cacheFile}.tmp`
    await writeFile(temporary, JSON.stringify(this.cache))
    await rename(temporary, this.deps.cacheFile)
  }
}
