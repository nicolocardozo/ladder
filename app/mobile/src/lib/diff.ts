// Unified patch parsing for the phone's diff screen. Pure logic only.

export interface DiffLine {
  kind: 'hunk' | 'add' | 'del' | 'ctx' | 'meta'
  text: string
  oldNo: number | null
  newNo: number | null
}

/** Unified patch to numbered lines; the git header before the first hunk is dropped. */
export function parsePatch(patch: string): DiffLine[] {
  const lines: DiffLine[] = []
  let oldNo = 0
  let newNo = 0
  let inHunk = false
  for (const raw of patch.replace(/\n$/, '').split('\n')) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(raw)
    if (hunk) {
      oldNo = Number(hunk[1])
      newNo = Number(hunk[2])
      inHunk = true
      lines.push({ kind: 'hunk', text: hunk[3].trim(), oldNo: null, newNo: null })
      continue
    }
    if (!inHunk) continue
    if (raw.startsWith('+')) lines.push({ kind: 'add', text: raw.slice(1), oldNo: null, newNo: newNo++ })
    else if (raw.startsWith('-')) lines.push({ kind: 'del', text: raw.slice(1), oldNo: oldNo++, newNo: null })
    else if (raw.startsWith('\\')) lines.push({ kind: 'meta', text: raw.slice(1).trim(), oldNo: null, newNo: null })
    else lines.push({ kind: 'ctx', text: raw.slice(1), oldNo: oldNo++, newNo: newNo++ })
  }
  return lines
}
