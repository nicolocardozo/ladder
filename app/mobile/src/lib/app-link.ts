// Links back into this app (Live Activity, widget). Development and preview builds have their own URL scheme (see app.config.ts),
// so a tap on their widget opens them and not the store app. The scheme comes from the native bundle id, not from the JS config:
// a development build gets its config from Metro, which may have been started for another variant.

let scheme = 'ladder'

export function schemeForBundleId(bundleId: string | null | undefined): string {
  if (bundleId?.endsWith('.dev')) return 'ladder-dev'
  if (bundleId?.endsWith('.preview')) return 'ladder-preview'
  return 'ladder'
}

export function setAppScheme(next: string): void {
  scheme = next
}

/** `<scheme>://<path>`, e.g. `ladder://session/s1`. */
export const appLink = (path = ''): string => `${scheme}://${path}`
