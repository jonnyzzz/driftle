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
  if (a.base !== b.base) return {unknown:true,note:'Different target revisions. Check the merge bases before comparing lines.'}
  if (!a.patch || !b.patch) return {unknown:true,note:'A patch is unavailable. The same file is changing, but line overlap is unknown.'}
  const common = [...a.diff.changed].filter(line => b.diff.changed.has(line))
  if (common.length) {
    const [kind, line] = common[0].split(':')
    const where = kind === 'after' ? 'Insertion after line ' : 'Line '
    return {risk:true, note:where + line + (common.length > 1 ? ' and ' + (common.length-1) + ' more shared positions' : '')}
  }
  if (!a.diff.complete || !b.diff.complete) return {unknown:true,note:'Partial patch. No overlap detected in the visible hunks.'}
  return {note:'Different lines in the same file. No direct overlap in these hunks.'}
}

function repoSlug(value) {
  const slug = value.trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/$/,'').replace(/\.git$/i,'')
  if (!/^[\w-]+\/[\w.-]+$/.test(slug) || /^\.+$/.test(slug.split('/')[1])) return null
  return slug
}

function add(files,path,v) {
  if(!files.has(path)) files.set(path,[])
  files.get(path).push({...v,diff:parsePatch(v.patch)})
}
function pairsOf(versions) {
  const list=[]
  versions.forEach((v,i)=>versions.slice(i+1).forEach((w,j)=>list.push({a:i,b:i+1+j,...comparePatches(v,w)})))
  return list.sort((a,b)=>Number(!!b.risk)-Number(!!a.risk))
}
async function github(path,signal) {
  const response=await fetch('https://api.github.com/repos/'+path,{
    credentials:'omit',referrerPolicy:'no-referrer',signal,headers:{Accept:'application/vnd.github+json'}
  })
  if(response.status===404)throw Error('Repository not found. Check the name and make sure it is public.')
  if(response.status===403||response.status===429){
    const reset=Number(response.headers.get('x-ratelimit-reset'))*1000
    const wait=reset>Date.now()?'after '+new Date(reset).toLocaleTimeString():'later'
    throw Error('GitHub has limited requests. Try again '+wait+' or explore the demo.')
  }
  if(!response.ok)throw Error('GitHub could not load that repository. Try again later.')
  return response.json()
}
async function publicChanges(name,signal,progress=()=>{}) {
    if(!repoSlug(name)||repoSlug(name)!==name)throw Error('Invalid public repository')
    const pulls=await github(name+'/pulls?state=open&per_page=10&sort=updated&direction=desc',signal)
    const map=new Map(),ids=new Map()
    for(const [i,p] of pulls.entries()) {
      progress('Reading pull request '+(i+1)+' of '+pulls.length+'…')
      const author=p.user?.login||'Unknown'
      if(!ids.has(author))ids.set(author,ids.size)
      const changes=await github(name+'/pulls/'+p.number+'/files?per_page=100',signal)
      for(const f of changes) {
        add(map,f.filename,{name:author,pr:p.number,id:ids.get(author),base:p.base.sha,
          branch:p.head.ref+' → '+p.base.ref,patch:f.patch||null})
      }
    }
    return {map,total:pulls.length}
}

if (typeof module !== 'undefined') module.exports = {parsePatch, comparePatches, repoSlug, pairsOf, publicChanges}
