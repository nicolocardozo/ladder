import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parsePatch } from './diff.ts'

test('parsePatch numbers lines from the hunk header and drops the git header', () => {
  const lines = parsePatch('diff --git a/x b/x\nindex 1..2\n--- a/x\n+++ b/x\n@@ -3,3 +3,3 @@ fn main\n keep\n-old\n+new\n\\ No newline at end of file\n')
  assert.deepEqual(
    lines.map((l) => [l.kind, l.text, l.oldNo, l.newNo]),
    [
      ['hunk', 'fn main', null, null],
      ['ctx', 'keep', 3, 3],
      ['del', 'old', 4, null],
      ['add', 'new', null, 4],
      ['meta', 'No newline at end of file', null, null]
    ]
  )
})

test('parsePatch without hunks gives nothing', () => {
  assert.deepEqual(parsePatch('Binary files differ'), [])
})
