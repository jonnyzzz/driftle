'use strict'
const $ = id => document.getElementById(id)
const html = value => String(value).replace(/[&<>"']/g, c => '&#'+c.charCodeAt(0)+';')
const colors = ['#7389ff','#37c7a6','#f38a79','#d5a5ff','#efbd60','#6ccee9']
const people = [
  ['Mira','fix/expiry','Laptop · T1','Unstaged'],
  ['Pico','feat/refresh','Runner · T4','Staged'],
  ['Ari','release/2.1','Desktop · T3','Local commit'],
  ['Rune','feat/retries','Runner · T7','Unstaged'],
  ['Mira','fix/cookies','Laptop · T5','Staged'],
  ['Noa','refactor/cache','Desktop · T8','Local commit'],
  ['Byte','test/auth','Runner · T9','Staged']
].map(([name,branch,tree,layer],i)=>({name,branch,tree,layer,agent:[1,3,6].includes(i),id:[0,1,2,3,0,4,5][i],base:'main'}))

function avatar(person) {
  const {name,agent,id,pr,sha}=person
  const ink=colors[id%colors.length]
  const bot='<path d="M24 7v9" stroke="#1b2b48" stroke-width="3"/><circle cx="24" cy="7" r="3" fill="#192842"/><rect x="6" y="13" width="36" height="27" rx="9" fill="#f3f6ff"/><rect x="10" y="17" width="28" height="17" rx="6" fill="#1b2944"/><path d="M18 23v4m12-4v4" stroke="'+ink+'" stroke-width="4" stroke-linecap="round"/>'
  const skin=['#ffc79d','','#a66a4d','','#d89367'][id]
  const hair=id===0?'M7 39V20Q9 2 24 4Q42 3 41 39L34 35V20Q27 20 21 13Q18 19 13 21L15 34Z':id===2?'M11 23Q3 13 12 10Q12 2 22 5Q29 0 34 8Q46 10 37 23L32 16Q20 21 15 16Z':'M10 28Q2 8 20 6Q30 2 36 10Q44 13 37 26L33 17Q17 21 13 17Z'
  const human='<path fill="#23345d" d="M4 50Q7 34 24 34T44 50"/><ellipse cx="24" cy="24" rx="12" ry="14" fill="'+skin+'"/><path d="'+hair+'" fill="#262036"/><circle cx="19" cy="24" r="1.5"/><circle cx="29" cy="24" r="1.5"/><path d="M20 30q4 4 8 0" fill="none" stroke="#662e31" stroke-width="1.6"/>'
  const content=pr||sha?'<text x="24" y="33" font-family="sans-serif" font-weight="bold" text-anchor="middle" font-size="26">'+html(name[0].toUpperCase())+'</text>':agent?bot:human
  return '<span class="face" style="--accent:'+ink+'" title="'+html(name+' · '+(pr?'PR #'+pr:sha?sha.slice(0,7):agent?'Agent':'Human'))+'"><svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" fill="'+ink+'"/>'+content+'</svg></span>'
}
document.querySelectorAll('[data-face]').forEach(el=>el.innerHTML=avatar(people[Number(el.dataset.face)]))

// Fictional worktrees. Each patch has a common base, with separate old/new coordinates.
function example() {
  const files = new Map()
  function edit(path,id,n,before,after,context,tail) {
    const patch=after===null?null:['@@ -'+(n-1)+',3 +'+(n-1)+','+(after.length+2)+' @@',' '+context,'-'+before,...after.map(s=>'+'+s),' '+tail].join('\n')
    add(files,path,{...people[id],patch})
  }
  function change(path,id,n,old,updated,context='export const config = {',tail='}') {
    edit(path,id,n,old,updated===null?null:[updated],context,tail)
  }
  const session='services/auth/session.ts'
  change(session,0,43,'  const ttl = 3600','  const ttl = 900','function openSession(user) {','  return sign(user, ttl)')
  edit(session,1,43,'  const ttl = 3600',['  const ttl = config.ttl','  scheduleRefresh(user, ttl)'],'function openSession(user) {','  return sign(user, ttl)')
  change(session,2,86,'  return session.id','  return session.publicId','function key(session) {','}')
  change('services/auth/cookies.ts',4,28,'  secure: false,','  secure: true,')
  change('services/auth/cookies.ts',1,54,'  maxAge: 3600,','  maxAge: config.ttl,','const defaults = {')
  change('services/auth/token.ts',0,17,'  ttl: 3600,','  ttl: 900,')
  change('services/auth/token.ts',1,17,'  ttl: 3600,','  ttl: env.TOKEN_TTL,')
  change('services/auth/oauth.ts',2,107,'  return data','  return data.user','  const data = await res.json()')
  change('services/gateway/retry.ts',3,92,'  attempts: 2,','  attempts: 5,')
  change('services/gateway/retry.ts',2,92,'  attempts: 2,','  attempts: 1,')
  change('services/gateway/routes.ts',3,73,'  retry: false,','  retry: true,')
  change('services/gateway/limits.ts',3,13,'  window: 10,','  window: 30,')
  change('packages/cache/store.ts',5,144,'  cache.set(k, v)','  await cache.put(k, v)','async function save(k, v) {')
  change('packages/cache/keys.ts',5,52,'  return id','  return prefix + id','function key(id) {')
  change('packages/cache/ttl.ts',5,12,'  defaultTTL: 15,','  defaultTTL: 60,')
  change('apps/web/login.tsx',0,118,'  return <Login />','  return <Login timeout />','function Entry() {')
  change('apps/web/banner.tsx',2,15,'  return null','  return <Banner />','function Status() {')
  change('apps/web/profile.tsx',4,20,'  return user','  return user.name','function profile(user) {')
  change('tests/auth/session.test.ts',6,39,'  expect(ttl).toBe(3600)','  expect(ttl).toBe(900)','test("session age", () => {','})')
  change('tests/auth/cookies.test.ts',6,23,'  secure: false,','  secure: true,')
  change('tests/auth/mocks.ts',6,68,'',null)
  return files
}
const folded=new Set()
let files,repo,selected,onlyRisk,pairs,comparison
let snapshot,activeCommit,detailRequest,branchRequest,emptyMessage
const directory=path=>path.slice(0,path.lastIndexOf('/')+1)||'./'
function showFiles(map,message='') {
  folded.clear()
  files=map
  emptyMessage=message
  onlyRisk=false
  pairs=new Map([...files].map(([path,versions])=>[path,pairsOf(versions)]))
  selected=[...files.keys()].find(risk)||files.keys().next().value
  comparison=0
  $('tree').scrollTop=0
  render()
}
function risk(path) {return !!pairs.get(path)?.[0]?.risk}
function paths() {return [...files.keys()].filter(p=>!onlyRisk||risk(p))}
function select(path,actor=null) {
  const follow=!!actor
  if(!follow)timeline.pauseReplay()
  selected=path
  if(path) folded.delete(directory(path))
  comparison=0
  if(follow){
    const index=files.get(path).findIndex(v=>v.tree===actor.tree)
    const match=pairs.get(path).findIndex(pair=>pair.a===index||pair.b===index)
    if(match>=0)comparison=match
  }
  if(follow&&onlyRisk){
    onlyRisk=false
    render()
  }else if(follow){
    // Preserve the tree and its scroll position as playback follows a new file.
    $('tree').querySelector('[aria-current=true]')?.setAttribute('aria-current','false')
    const row=Array.from($('tree').querySelectorAll('.file')).find(el=>el.dataset.path===path)
    if(row){
      row.setAttribute('aria-current','true')
      renderDiff()
    }else render()
  }else render()
  if(follow){
    const cards=$('review').querySelectorAll('.patch')
    const pair=pairs.get(path)[comparison]
    const versions=files.get(path)
    const index=pair&&versions[pair.b].tree===actor.tree?1:0
    cards[index]?.classList.add('current-edit')
  }
  const current=$('tree').querySelector('[aria-current=true]')
  if(current) {
    const item=current.getBoundingClientRect(), box=$('tree').getBoundingClientRect()
    if(item.top<box.top||item.bottom>box.bottom) $('tree').scrollTop+=item.top-box.top-32
  }
}
function render() {
  const list=paths(), count=[...files.keys()].filter(risk).length
  $('repoName').textContent=repo||'orbit / platform'
  $('mode').textContent=repo?'Public':'Demo'
  if(!repo)$('stats').textContent=people.length+' worktrees · 3 agents · 3 people'
  $('scope').textContent=repo?
    (activeCommit?'Commit diff · Up to 100 files.':'Open PRs across all branches · Up to 100 files per PR.')+' Replay follows the selected branch.':
    'Fictional monorepo · Local worktree preview. Replay follows the active file and shows its example diff. Choose a file to pause.'
  $('risks').hidden=!!activeCommit
  $('reset').textContent=repo?'Back to demo ↺':'Reset demo ↺'
  $('all').textContent='All files '+files.size
  $('risks').textContent='Overlaps '+count
  $('all').setAttribute('aria-pressed',!onlyRisk)
  $('risks').setAttribute('aria-pressed',onlyRisk)
  const groups=new Map()
  for(const path of list) {
    const dir=directory(path)
    if(!groups.has(dir)) groups.set(dir,[])
    groups.get(dir).push(path)
  }
  let output=''
  for(const [dir,items] of groups) {
    const closed=folded.has(dir)
    const members=[...new Map(items.flatMap(path=>files.get(path)).map(v=>[v.name,v])).values()]
    const cluster=closed?'<span class="pile">'+members.slice(0,3).map(avatar).join('')+(members.length>3?' +'+(members.length-3):'')+'</span>':''
    output+='<button class="folder" data-dir="'+html(dir)+'" aria-expanded="'+!closed+'"><span title="'+html(dir)+'">'+(closed?'› ':'⌄ ')+html(dir)+'</span>'+cluster+'<span>'+items.length+'</span></button>'
    if(closed)continue
    for(const path of items) {
      const versions=files.get(path)
      const unique=[...new Map(versions.map(v=>[v.name,v])).values()]
      output+='<button class="file" data-path="'+html(path)+'" aria-current="'+(path===selected)+'" title="'+html(path)+'"><span>'+html(path.split('/').pop())+'</span>'+(risk(path)?'<i aria-label="Possible overlap">!</i>':'')+'<span class="pile">'+unique.slice(0,3).map(avatar).join('')+(unique.length>3?' +'+(unique.length-3):'')+'</span></button>'
    }
  }
  $('tree').innerHTML=output||'<p class="empty">No matching files.</p>'
  renderDiff()
}
function patchCard(v) {
  const rows=v.diff.rows
  const stats=v.patch?'<div class="stats"><span class="ins">+'+rows.filter(r=>r.sign==='+').length+'</span><span class="del">−'+rows.filter(r=>r.sign==='-').length+'</span></div>':''
  const label=v.sha?'<a target="_blank" rel="noopener" href="https://github.com/'+repo+'/commit/'+encodeURIComponent(v.sha)+'">'+html(v.sha.slice(0,7))+' ↗</a>':v.pr?'<a target="_blank" rel="noopener" href="https://github.com/'+repo+'/pull/'+v.pr+'">PR #'+v.pr+' ↗</a>':html(v.tree+' · '+v.layer)
  const code=rows.slice(0,500).map(r=>r.header?'<div class="hunk">'+html(r.header)+'</div>':'<div class="line '+(r.sign==='+'?'add':r.sign==='-'?'remove':'')+'"><span>'+r.old+'</span><span>'+r.next+'</span><span>'+r.sign+'</span><code>'+html(r.code)+'</code></div>').join('')
  return '<section class="patch"><div class="versionHead"><div class="identity">'+avatar(v)+'<div><b>'+html(v.name)+(v.agent?' · Agent':'')+'</b><small>'+label+'</small></div></div>'+stats+'</div><div class="branch"><svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" fill="none" stroke-width="1.4" aria-hidden="true"><circle cx="4" cy="3" r="2"/><circle cx="12" cy="4" r="2"/><circle cx="4" cy="13" r="2"/><path d="M4 5v6M12 6Q12 10 4 10"/></svg>'+html(v.branch)+'</div>'+(code?'<div class="diff" tabindex="0" aria-label="Git diff for '+html(v.branch)+'"><div class="patchbody">'+code+'</div>'+(rows.length>500?'<div class="unavailable">Showing the first 500 rows. See GitHub for more.</div>':'')+'</div>':'<div class="unavailable">'+(repo?'No patch returned by GitHub. Open the link above for details.':'File name shared. Patch withheld by the local author.')+'</div>')+'</section>'
}
function renderDiff() {
  const panel=$('review')
  if(!selected) {
    if(!files.size){panel.innerHTML='<div class="empty">'+html(emptyMessage)+'</div>'; return}
    panel.innerHTML='<div class="empty">No overlapping lines detected in this sample. <button id="clear">Show all files →</button></div>'
    return
  }
  const versions=files.get(selected), choices=pairs.get(selected), pair=choices[comparison]
  const label=i=>versions[i].pr?'#'+versions[i].pr:versions[i].name+' '+versions[i].tree.split(' · ')[1]
  const group=pair?[versions[pair.a],versions[pair.b]]:versions
  let note=activeCommit?activeCommit.title+' · '+new Date(activeCommit.time).toLocaleString():pair?pair.note:'Only one version of this file in the sample.'
  if(pair?.risk)note='Possible conflict · '+note+'. '+(!repo&&selected==='services/auth/session.ts'?'Mira shortens the session. Pico makes the timeout configurable. Agree on a default before merging.':'Review both changes together before merging.')
  panel.innerHTML='<div class="meta"><span>'+html(selected)+'</span>'+(paths().length>1?'<div><button data-step="-1" aria-label="Previous file">← Prev</button><button data-step="1">Next file →</button></div>':'')+'</div><div role="status" class="warning '+(pair?.risk?'':'neutral')+'">'+html(note)+'</div>'+
    (choices.length>1?'<div class="versions">'+choices.map((p,i)=>'<button data-pair="'+i+'" aria-pressed="'+(i===comparison)+'">'+html(label(p.a)+' ↔ '+label(p.b))+'</button>').join('')+'</div>':'')+
    '<div class="patches">'+group.map(patchCard).join('')+'</div>'
}
$('tree').onclick=e=>{
  timeline.pauseReplay()
  const folder=e.target.closest('[data-dir]')
  if(folder){
    const dir=folder.dataset.dir
    if(folded.has(dir))folded.delete(dir)
    else folded.add(dir)
    render()
    Array.from($('tree').querySelectorAll('[data-dir]')).find(el=>el.dataset.dir===dir).focus({preventScroll:true})
    return
  }
  const el=e.target.closest('[data-path]')
  if(el){
    select(el.dataset.path)
    $('tree').querySelector('[aria-current=true]').focus({preventScroll:true})
  }
}
$('review').onclick=e=>{
  timeline.pauseReplay()
  const btn=e.target.closest('button')
  if(!btn)return
  if(btn.id==='clear')return $('all').click()
  if(btn.dataset.pair){comparison=Number(btn.dataset.pair);renderDiff();$('review').querySelector('[aria-pressed=true]').focus({preventScroll:true})}
  if(btn.dataset.step){const list=paths();select(list[(list.indexOf(selected)+Number(btn.dataset.step)+list.length)%list.length]);$('review').querySelector('[data-step="'+btn.dataset.step+'"]')?.focus({preventScroll:true})}
}
function filter(active) {
  folded.clear()
  onlyRisk=active
  const visible=paths()
  select(visible.includes(selected)?selected:visible[0])
}
$('risks').onclick=()=>filter(true)
$('all').onclick=()=>filter(false)
const timeline=createTimeline()
function load(data){
  branchRequest?.abort()
  branchRequest=null
  detailRequest?.abort()
  snapshot=data
  activeCommit=null
  repo=data?.name||''
  $('browse').hidden=!data
  $('browseStatus').textContent=data?.warning||''
  if(!data){
    showFiles(example())
    timeline.reset('',[])
    return
  }
  $('branch').replaceChildren(...data.branches.map(name=>new Option(name||'Default branch',name)))
  $('branch').disabled=data.branches.length<2
  $('pulls').textContent='Open PRs · '+(data.pulls?.total??'—')
  $('pulls').disabled=!data.pulls?.map.size
  setBranch(data.branch,data.commits,!!data.pulls?.map.size)
}
function updateCommits(commits){
  snapshot.commits=commits
  const list=commits||[]
  const count=snapshot.branches.filter(Boolean).length
  const size=(n,unit,plural=unit+'s')=>n+' '+(n===1?unit:plural)
  $('stats').textContent=(count?size(count,'branch','branches')+' · ':'')+(commits?size(list.length,'commit'):'Commits unavailable')
  const options=list.map(c=>new Option(c.sha.slice(0,7)+' · '+c.title,c.sha))
  // Live polling must never silently replace an inspected patch.
  if(activeCommit&&!list.some(c=>c.sha===activeCommit.sha)){
    options.push(new Option(activeCommit.sha.slice(0,7)+' · '+activeCommit.title,activeCommit.sha))
  }
  $('commit').replaceChildren(new Option(options.length?'Choose a commit…':'No commits available',''),...options)
  $('commit').firstChild.disabled=true
  $('commit').value=activeCommit?.sha||''
  $('commit').disabled=!!branchRequest||!options.length
}
function setBranch(branch,commits,preferPulls=false){
  snapshot.branch=branch
  activeCommit=null
  updateCommits(commits)
  timeline.reset(repo,commits,branch,updateCommits)
  if(commits?.length&&!preferPulls)inspectCommit(commits[0])
  else showPulls()
}
function showPulls(){
  detailRequest?.abort()
  activeCommit=null
  updateCommits(snapshot.commits)
  $('pulls').setAttribute('aria-pressed',!$('pulls').disabled)
  showFiles(snapshot.pulls?.map||new Map(),'No pull request changes to show. Choose a branch or commit above.')
}
async function inspectCommit(commit){
  detailRequest?.abort()
  detailRequest=new AbortController()
  const signal=detailRequest.signal
  activeCommit=commit
  $('pulls').setAttribute('aria-pressed',false)
  $('commit').value=commit.sha
  showFiles(new Map(),'Loading commit…')
  try{
    const map=await commitFiles(snapshot,commit,AbortSignal.any([signal,AbortSignal.timeout(20000)]))
    if(!signal.aborted)showFiles(map,'No changed files in this commit.')
  }catch(error){
    if(!signal.aborted){
      showFiles(new Map(),'Could not load this diff. '+error.message)
      const retry=document.createElement('button')
      retry.textContent='Retry diff ↻'
      retry.onclick=()=>inspectCommit(commit)
      $('review').firstChild.append(' ',retry)
    }
  }
}
$('branch').onchange=async e=>{
  const data=snapshot,branch=e.target.value
  branchRequest?.abort()
  branchRequest=new AbortController()
  const signal=branchRequest.signal
  $('browseStatus').textContent='Loading commits…'
  $('commit').disabled=true
  let commits
  try{
    commits=await recentCommits(repo,AbortSignal.any([signal,AbortSignal.timeout(20000)]),branch)
  }catch(error){
    if(signal.aborted)return
    branchRequest=null
    $('branch').value=data.branch
    $('browseStatus').textContent='Could not switch branches. '+error.message
    updateCommits(data.commits)
    return
  }
  if(signal.aborted)return
  branchRequest=null
  $('browseStatus').textContent=data.warning
  setBranch(branch,commits)
}
$('pulls').onclick=showPulls
$('commit').onchange=()=>inspectCommit(snapshot.commits.find(c=>c.sha===$('commit').value))
$('reset').onclick=()=>load()
$('jump').onclick=()=>{load();$('explore').scrollIntoView()}
load()

const dialog=$('connect')
$('sample').onclick=()=>{$('address').value='microsoft/vscode'; $('address').focus()}
let pending
for(const button of document.querySelectorAll('[data-connect]')) {
  button.onclick=()=>{
    timeline.pauseReplay()
    $('feedback').textContent=''
    $('address').value=repo
    dialog.showModal()
    $('address').focus()
  }
}
dialog.querySelector('.close').onclick=()=>dialog.close()
dialog.onclose=()=>pending?.abort()
$('repoForm').onsubmit=async e=>{
  e.preventDefault()
  const name=repoSlug($('address').value)
  if(!name){$('feedback').textContent='Enter owner/repository or a public https://github.com URL.';return}
  const submit=e.target.querySelector('button[type=submit]')
  submit.disabled=true
  pending=new AbortController()
  const signal=pending.signal
  const timer=setTimeout(()=>pending?.abort(),60000)
  try {
    $('feedback').textContent='Loading branches, commits and pull requests…'
    const data=await publicSnapshot(name,signal,message=>{$('feedback').textContent=message})
    if(signal.aborted)return
    load(data)
    dialog.close()
    $('explore').scrollIntoView()
  }catch(err){
    $('feedback').textContent=signal.aborted?'Request cancelled. Try again.':err instanceof TypeError?'Could not reach GitHub. Check your connection.':err.message
    return
  }finally{
    clearTimeout(timer)
    pending=null
    submit.disabled=false
  }
  window.posthog?.capture?.('repository connected')
}
