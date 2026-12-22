// Treat unified diff coordinates as hints. GitHub may omit or truncate patches.
function parsePatch(patch) {
  const rows = [], changed = new Set()
  let old, next, editing = false, anchor, removed = false
  let oldLeft = 0, newLeft = 0, complete = true, found = false
  function endEdit() {
    if (editing && !removed) changed.add('after:' + anchor)
    editing = removed = false
  }
  for (const line of (patch || '').split('\n')) {
    const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line)
    if (header) {
      endEdit()
      if (oldLeft || newLeft) complete = false
      found = true
      old = Number(header[1])
      next = Number(header[3])
      oldLeft = Number(header[2] ?? 1)
      newLeft = Number(header[4] ?? 1)
      if (!oldLeft) old++
      rows.push({header:line})
      continue
    }
    const sign = line[0]
    if (!found || ![' ', '+', '-'].includes(sign)) continue
    if (sign === ' ') endEdit()
    else if (!editing) {
      editing = true
      anchor = old - 1
    }
    if (sign === '-') {
      removed = true
      changed.add('line:' + old)
    }
    if (sign !== '+') oldLeft--
    if (sign !== '-') newLeft--
    rows.push({old: sign === '+' ? '' : old++, next: sign === '-' ? '' : next++,
      sign, code:line.slice(1)})
  }
  endEdit()
  return {rows, changed, complete:found && complete && !oldLeft && !newLeft}
}

function comparePatches(a, b) {
  if (a.base !== b.base) return {note:'Different target revisions. Check the merge bases before comparing lines.'}
  if (!a.patch || !b.patch) return {note:'A patch is unavailable. The same file is changing, but line overlap is unknown.'}
  const common = [...a.diff.changed].filter(line => b.diff.changed.has(line))
  if (common.length) {
    const [kind, line] = common[0].split(':')
    const where = kind === 'after' ? 'Insertion after line ' : 'Line '
    return {risk:true, note:where + line + (common.length > 1 ? ' and ' + (common.length-1) + ' more shared positions' : '')}
  }
  if (!a.diff.complete || !b.diff.complete) return {note:'Partial patch. No overlap detected in the visible hunks.'}
  return {note:'Different lines in the same file. No direct overlap in these hunks.'}
}

function repoSlug(value) {
  const slug = value.trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/$/,'').replace(/\.git$/i,'')
  if (!/^[\w-]+\/[\w.-]+$/.test(slug) || /^\.+$/.test(slug.split('/')[1])) return null
  return slug
}

if (typeof module !== 'undefined') module.exports = {parsePatch, comparePatches, repoSlug}
