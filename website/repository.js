'use strict'

// Keep the CLI's PR scan independent of the website's additional requests.
async function publicSnapshot(name,signal,progress){
  if(repoSlug(name)!==name)throw Error('Invalid public repository')
  const [pulls,branches,commits,metadata]=await Promise.allSettled([
    publicChanges(name,signal,progress),
    github(name+'/branches?per_page=100',signal),
    recentCommits(name,signal),
    github(name,signal)
  ])
  signal.throwIfAborted()
  if(!pulls.value&&!branches.value&&!commits.value)throw pulls.reason
  const branch=metadata.value?.default_branch||''
  const names=new Set([branch,...(branches.value||[]).map(b=>b.name)])
  const missing=[]
  if(!pulls.value)missing.push('Pull requests')
  if(!branches.value)missing.push('Branch list')
  return {
    name,branch,branches:[...names],commits:commits.value,
    pulls:pulls.value,warning:missing.map(label=>label+' unavailable.').join(' '),
    cache:new Map()
  }
}

async function commitFiles(snapshot,commit,signal){
  const {name,branch,cache}=snapshot
  const sha=commit.sha
  if(!cache.has(sha)){
    const data=await github(name+'/commits/'+encodeURIComponent(sha)+'?per_page=100',signal)
    signal.throwIfAborted()
    if(cache.size>=8)cache.delete(cache.keys().next().value)
    cache.set(sha,data.files||[])
  }
  const map=new Map()
  for(const file of cache.get(sha)){
    add(map,file.filename,{name:commit.author,id:0,sha,branch:branch||'Default branch',patch:file.patch||null})
  }
  return map
}
