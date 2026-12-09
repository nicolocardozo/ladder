// Fake host for what tools produce: pictures drawn on a canvas stand in for the files of the tool media folder, and
// `tool.app` points at a sample MCP Apps page served by vite (one that speaks the protocol, one that never answers).
import type { ChatItem, FileMedia, ToolAppView, ToolMedia } from '@shared/protocol'
import { ConversationBuilder, type Fixture } from './fixtures'
import { installSettingsPreview } from './settings-preview'
import { registerPreviewHandler } from './shortcuts-preview'

const ROOT = '/Users/dev/Library/Application Support/Ladder/tool-media'
const SESSION = 'preview-session'
const COLORS = [
  ['#5525CF', '#AC97FF'],
  ['#22123C', '#8CE9B7'],
  ['#181424', '#ECFC7F'],
  ['#362D50', '#FDBB69'],
  ['#211A30', '#FDA4AE'],
  ['#5525CF', '#8CE9B7'],
  ['#22123C', '#AC97FF'],
  ['#181424', '#FDA4AE'],
  ['#362D50', '#ECFC7F'],
  ['#211A30', '#AC97FF']
]

function picture(index: number): string {
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = index % 3 === 0 ? 640 : 360
  const ctx = canvas.getContext('2d')!
  const [from, to] = COLORS[index % COLORS.length]
  const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height)
  gradient.addColorStop(0, from)
  gradient.addColorStop(1, to)
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.font = '600 48px sans-serif'
  ctx.fillText(`#${index + 1}`, 32, 72)
  return canvas.toDataURL('image/png')
}

const media = (name: string, source: string | null = null): ToolMedia => ({ root: ROOT, path: `${SESSION}/${name}`, kind: 'image', source })

let installed = false

export function installToolMediaPreview(): void {
  installSettingsPreview()
  if (installed) return
  installed = true
  const urls = new Map<string, string>()
  registerPreviewHandler((command) => {
    if (command.type === 'fs.media' && command.root === ROOT) {
      const index = Number(/(\d+)\.png$/.exec(command.path)?.[1] ?? 0)
      let url = urls.get(command.path)
      if (!url) urls.set(command.path, (url = picture(index)))
      const data: FileMedia = { kind: 'image', mime: 'image/png', size: 48_000 + index * 1_000, width: 640, height: index % 3 === 0 ? 640 : 360, mtimeMs: Date.now(), url }
      return { ok: true, data }
    }
    if (command.type === 'tool.app' && command.root === ROOT) {
      const silent = command.path.includes('silent')
      const data: ToolAppView = {
        url: `/src/dev/mcp-app-sample.html${silent ? '?silent' : ''}`,
        tool: 'mcp__studio__show_generations',
        input: { ids: ['a1', 'b2', 'c3'] },
        result: {
          content: [{ type: 'text', text: 'Three generations.' }],
          structuredContent: { items: [{ title: 'Striker volley', color: '#5525CF' }, { title: 'Points to goals', color: '#8CE9B7' }, { title: 'Captain doubles', color: '#FDBB69' }] }
        },
        prefersBorder: true
      }
      return { ok: true, data }
    }
    return undefined
  })
}

/** Two turns: a tool that read pictures and an MCP tool with links, then one MCP Apps view that works and one that never starts. */
export function toolMediaFixture(): Fixture {
  const b = new ConversationBuilder()
  b.turn()
  b.user('Make four illustrations for the scoring page and show them to me.')
  const read = b.tool('read', 'Read', 'Reads /tmp/scoring-art/s0.png', '/tmp/scoring-art/s0.png', { ms: 40 }) as Extract<ChatItem, { kind: 'tool' }>
  read.media = [media('toolu_read-0.png')]
  const mcp = b.tool('other', 'mcp__studio__jobs_wait', 'Uses studio · jobs_wait', null, { ms: 16_000, output: '{"items":[…]}' }) as Extract<ChatItem, { kind: 'tool' }>
  mcp.media = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => media(`hash${i}.png`, `https://cdn.example.com/gen/${i}.png`))
  b.assistant('The illustrations are ready: you can see them above.', false, 3_000)
  b.end({ durationMs: 88_000 })
  b.turn()
  b.user('Show me the gallery.')
  const app = b.tool('other', 'mcp__studio__show_generations', 'Uses studio · show_generations', null, { ms: 2_000, output: '{"items":[…]}' }) as Extract<ChatItem, { kind: 'tool' }>
  app.app = { root: ROOT, path: `${SESSION}/toolu_app.app.html` }
  const silent = b.tool('other', 'mcp__studio__show_generations', 'Uses studio · show_generations', null, { ms: 2_000, output: '{"items":[…]}' }) as Extract<ChatItem, { kind: 'tool' }>
  silent.app = { root: ROOT, path: `${SESSION}/toolu_silent.app.html` }
  silent.media = [media('fallback1.png'), media('fallback2.png')]
  b.assistant('Here is the gallery. The second view does not answer, so its pictures show instead.', false, 3_000)
  b.end({ durationMs: 9_000 })
  b.shiftToNow(30_000)
  return { items: b.items, run: 'idle', activity: null, firstUnreadSeq: null }
}
