// Pure helpers of the tool media store, without path aliases so node's test runner can load them:
// which links in a tool's output are pictures or videos, and the CSP of an MCP Apps page.

/** At most this many links downloaded per tool result: a search tool can return dozens. */
const MAX_LINKS = 8
const MEDIA_PATH = /\.(png|jpe?g|gif|webp|avif|mp4|webm|mov)$/i
/** Smaller copies servers list next to the original (`x.png` and `x_min.webp`): only the original is kept. */
const VARIANT = /[_-](min|thumb|thumbnail|small|preview|sm|xs)$/i

/**
 * An https URL to a public host: not localhost, not a local name, not a private or link-local IP written as such.
 * Names that resolve to such addresses are caught by the download itself, after the DNS lookup.
 */
export function publicHttps(url: URL): boolean {
  if (url.protocol !== 'https:' || url.username || url.password) return false
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (!host.includes('.') && !host.includes(':')) return false
  if (/(^|\.)(localhost|local|internal|lan|home|intranet)$/.test(host)) return false
  return !privateAddress(host)
}

/** Loopback, private, link-local, CGNAT and unspecified addresses, IPv4 and IPv6 (IPv4-mapped included). Not an IP: false. */
export function privateAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(mapped ? mapped[1] : address)
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])]
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
  }
  if (!address.includes(':')) return false
  const v6 = address.toLowerCase()
  return v6 === '::' || v6 === '::1' || /^f[cd][0-9a-f]{2}:/.test(v6) || /^fe[89ab][0-9a-f]:/.test(v6)
}

/** https links to pictures or videos on public hosts in a tool's text output, originals only, in order of appearance. */
export function mediaLinks(text: string): string[] {
  const found: URL[] = []
  const seen = new Set<string>()
  for (const match of text.matchAll(/https:\/\/[^\s"'<>\\`)\]]+/g)) {
    let url: URL
    try {
      url = new URL(match[0])
    } catch {
      continue
    }
    if (!publicHttps(url) || !MEDIA_PATH.test(url.pathname) || seen.has(url.href)) continue
    seen.add(url.href)
    found.push(url)
  }
  const stems = new Set(found.map((u) => `${u.host}${u.pathname.replace(MEDIA_PATH, '')}`))
  return found
    .filter((u) => {
      const stem = `${u.host}${u.pathname.replace(MEDIA_PATH, '')}`
      return !(VARIANT.test(stem) && stems.has(stem.replace(VARIANT, '')))
    })
    .slice(0, MAX_LINKS)
    .map((u) => u.href)
}

/**
 * CSP for an MCP Apps page from the domains its resource declared (`_meta.ui.csp`). Undeclared hosts stay closed;
 * entries that aren't plain https origins (or `https://*.host`) are dropped.
 */
export function appCsp(declared: unknown): string {
  const csp = declared && typeof declared === 'object' ? (declared as Record<string, unknown>) : {}
  const list = (key: string): string => {
    const value = csp[key]
    if (!Array.isArray(value)) return ''
    const clean = value.filter((d): d is string => typeof d === 'string' && /^https:\/\/(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(:\d{1,5})?$/i.test(d))
    return clean.length ? ` ${clean.join(' ')}` : ''
  }
  const resources = list('resourceDomains')
  const connect = list('connectDomains')
  return [
    "default-src 'none'",
    `script-src 'unsafe-inline'${resources}`,
    `style-src 'unsafe-inline'${resources}`,
    `img-src data: blob:${resources}`,
    `media-src data: blob:${resources}`,
    `font-src data:${resources}`,
    `connect-src${connect || " 'none'"}`,
    "frame-src 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "form-action 'none'"
  ].join('; ')
}
