// API prices of the models whose tokens Ladder counts, in USD per million tokens, standard tier. They estimate what the
// agents' work would cost billed at API rates: the plans (Pro, Max, ChatGPT) bill differently. Sources: Anthropic's
// model pages and OpenAI's pricing page (developers.openai.com/api/docs/pricing, short-context rates). A bundled table
// rather than a list fetched at run time: no network call, and prices change rarely and with notice.
// A model missing here shows its tokens without a cost, never a guessed price.

export interface ModelPrice {
  input: number
  output: number
  cacheRead: number
  /** Cache writes that live 5 minutes. */
  cacheWrite5m: number
  /** Cache writes that live an hour. */
  cacheWrite1h: number
}

/** Writes cost 1.25× the input for 5 minutes and 2× for an hour on every Claude model; reads vary by model. */
const claude = (input: number, output: number, cacheRead: number, writes?: { w5m: number; w1h: number }): ModelPrice => ({
  input,
  output,
  cacheRead,
  cacheWrite5m: writes?.w5m ?? input * 1.25,
  cacheWrite1h: writes?.w1h ?? input * 2
})

const openai = (input: number, output: number, cacheRead: number, cacheWrite = input): ModelPrice => ({ input, output, cacheRead, cacheWrite5m: cacheWrite, cacheWrite1h: cacheWrite })

// Most specific prefix first: claude-opus-5-5 before claude-opus-5.
const PRICES: [prefix: string, price: ModelPrice][] = [
  ['claude-fable-5-2', claude(8, 40, 0.2, { w5m: 10, w1h: 16 })],
  ['claude-mythos-5-2', claude(8, 40, 0.2, { w5m: 10, w1h: 16 })],
  ['claude-fable-5-1', claude(10, 50, 0.25)],
  ['claude-mythos-5-1', claude(10, 50, 0.25)],
  ['claude-fable-5', claude(10, 50, 1)],
  ['claude-mythos-5', claude(10, 50, 1)],
  ['claude-opus-5-5', claude(4, 20, 0.2)],
  ['claude-opus-5', claude(5, 25, 0.5)],
  ['claude-opus-4-8', claude(5, 25, 0.5)],
  ['claude-opus-4-7', claude(5, 25, 0.5)],
  ['claude-opus-4-6', claude(5, 25, 0.5)],
  ['claude-opus-4-5', claude(5, 25, 0.5)],
  ['claude-opus-4', claude(15, 75, 1.5)],
  ['claude-sonnet-5-5', claude(2, 10, 0.1)],
  ['claude-sonnet-5', claude(2, 10, 0.2)],
  ['claude-sonnet-4', claude(3, 15, 0.3)],
  // Claude Haiku 5.5 costs more past 100K prompt tokens: those requests are counted under the "@long" variant.
  ['claude-haiku-5-5@long', claude(0.5, 2.5, 0.05)],
  ['claude-haiku-5-5', claude(0.1, 0.5, 0.01)],
  ['claude-haiku-4-5', claude(1, 5, 0.1)],
  // OpenAI: cache writes last 30 minutes (the "5m" slot here); models without a published write price charge the input.
  ['gpt-6.2-astra', openai(8, 40, 0.4, 10)],
  ['gpt-6.2-sol', openai(2, 10, 0.1, 2.5)],
  ['gpt-6.1-sol', openai(2, 10, 0.1, 2.5)],
  ['gpt-6.1-terra', openai(1, 5, 0.05, 1.25)],
  ['gpt-6-astra', openai(10, 50, 1, 12.5)],
  ['gpt-6-sol', openai(2, 10, 0.2, 2.5)],
  ['gpt-6-luna', openai(0.1, 0.5, 0.01, 0.125)],
  ['gpt-5.6-sol', openai(5, 30, 0.5, 6.25)],
  ['gpt-5.6-terra', openai(2, 12, 0.2, 2.5)],
  ['gpt-5.6-luna', openai(0.2, 1.2, 0.02, 0.25)],
  ['gpt-5.5', openai(5, 30, 0.5)],
  ['gpt-5.4', openai(2.5, 15, 0.25)],
  ['gpt-5.3-codex', openai(1.75, 14, 0.175)]
]

export function priceOf(model: string): ModelPrice | null {
  return PRICES.find(([prefix]) => model === prefix || model.startsWith(`${prefix}-`) || model.startsWith(`${prefix}[`))?.[1] ?? null
}
