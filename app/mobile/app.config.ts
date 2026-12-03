// One app, three installable builds. `APP_VARIANT` (set per profile in eas.json and by the package scripts) gives the
// development and preview builds their own name, bundle id, App Group and URL scheme, so they sit next to the store app on
// the same phone without replacing it or taking its links and widget data. Without the variable the build is the store app.
import { existsSync } from 'node:fs'
import type { ConfigContext, ExpoConfig } from 'expo/config'

type Variant = 'development' | 'preview' | 'production'

const VARIANTS: Record<Variant, { name: string; suffix: string; scheme: string }> = {
  development: { name: 'Ladder Dev', suffix: '.dev', scheme: 'ladder-dev' },
  preview: { name: 'Ladder Preview', suffix: '.preview', scheme: 'ladder-preview' },
  production: { name: 'Ladder', suffix: '', scheme: 'ladder' }
}

function variant(): Variant {
  const v = process.env.APP_VARIANT || 'production'
  if (v in VARIANTS) return v as Variant
  throw new Error(`APP_VARIANT must be development, preview or production, not "${v}"`)
}

// Firebase config for Android push (one file listing the three packages). It stays out of git: on EAS it arrives as the file
// variable GOOGLE_SERVICES_JSON, which holds its path; locally it is ./google-services.json when present. Without it Android
// builds still work, without push.
function googleServicesFile(): string | undefined {
  if (process.env.GOOGLE_SERVICES_JSON) return process.env.GOOGLE_SERVICES_JSON
  return existsSync('./google-services.json') ? './google-services.json' : undefined
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const { name, suffix, scheme } = VARIANTS[variant()]
  const id = `${config.ios?.bundleIdentifier}${suffix}`
  const firebase = googleServicesFile()
  const plugins = (config.plugins ?? []).map((plugin) => {
    if (!Array.isArray(plugin) || plugin[0] !== 'expo-widgets') return plugin
    const options = plugin[1] as Record<string, unknown>
    return ['expo-widgets', { ...options, bundleIdentifier: `${id}.widgets`, groupIdentifier: `group.${id}` }] as [string, unknown]
  })
  return {
    ...config,
    name,
    slug: config.slug ?? 'ladder',
    scheme,
    ios: { ...config.ios, bundleIdentifier: id },
    android: { ...config.android, package: `${config.android?.package}${suffix}`, ...(firebase ? { googleServicesFile: firebase } : {}) },
    plugins
  }
}
