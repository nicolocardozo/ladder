// File and folder icons of the Material Icon Theme (MIT, github.com/material-extensions/vscode-material-icon-theme):
// the same rules VS Code and Cursor use with that theme, by file name, then by extension, then a generic icon.
// Named JSON imports keep only the maps used here, and the SVGs stay separate files the tree loads on demand.
import { fileExtensions, fileNames, folderNames, folderNamesExpanded, iconDefinitions, light } from 'material-icon-theme/dist/material-icons.json'

type IconMap = Record<string, string>

// Like VS Code, names match without case (CLAUDE.md, META-INF): the theme's keys are lowercased once.
const lower = (map: IconMap | undefined): Map<string, string> => new Map(Object.entries(map ?? {}).map(([key, icon]) => [key.toLowerCase(), icon]))
const lightMaps = light as Partial<Record<'fileExtensions' | 'fileNames' | 'folderNames' | 'folderNamesExpanded', IconMap>>
const maps = {
  fileNames: lower(fileNames as IconMap),
  fileExtensions: lower(fileExtensions as IconMap),
  folderNames: lower(folderNames as IconMap),
  folderNamesExpanded: lower(folderNamesExpanded as IconMap)
}
const lightOverrides = {
  fileNames: lower(lightMaps.fileNames),
  fileExtensions: lower(lightMaps.fileExtensions),
  folderNames: lower(lightMaps.folderNames),
  folderNamesExpanded: lower(lightMaps.folderNamesExpanded)
}

const urls = import.meta.glob<string>('../../../../node_modules/material-icon-theme/icons/*.svg', { query: '?url', import: 'default', eager: true })
const urlByFile = new Map<string, string>()
for (const [path, url] of Object.entries(urls)) urlByFile.set(path.slice(path.lastIndexOf('/') + 1), url)

/** URL of an icon id: the id names a definition whose file can differ (`sty` → `sty.clone.svg`). */
function urlOf(id: string | undefined): string | null {
  if (!id) return null
  const path = (iconDefinitions as Record<string, { iconPath?: string }>)[id]?.iconPath
  return path ? (urlByFile.get(path.slice(path.lastIndexOf('/') + 1)) ?? null) : null
}

function lookup(kind: keyof typeof maps, key: string, lightTheme: boolean): string | null {
  return urlOf((lightTheme ? lightOverrides[kind].get(key) : undefined) ?? maps[kind].get(key))
}

/** Icon of a file: exact name first (package.json, .env.local), then the longest extension (d.ts before ts). */
export function fileIconUrl(name: string, lightTheme: boolean): string | null {
  const key = name.toLowerCase()
  let url = lookup('fileNames', key, lightTheme)
  for (let dot = key.indexOf('.'); !url && dot !== -1; dot = key.indexOf('.', dot + 1)) url = lookup('fileExtensions', key.slice(dot + 1), lightTheme)
  return url ?? urlOf('file')
}

export function folderIconUrl(name: string, open: boolean, lightTheme: boolean): string | null {
  const url = lookup(open ? 'folderNamesExpanded' : 'folderNames', name.toLowerCase(), lightTheme)
  return url ?? urlOf(open ? 'folder-open' : 'folder')
}
