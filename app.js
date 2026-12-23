'use strict'
const $ = id => document.getElementById(id)
document.querySelectorAll('[data-face]').forEach(el=>el.innerHTML=avatar(people[Number(el.dataset.face)]))

let files,repo,selected,onlyRisk,pairs,comparison
let root,expanded,cursor
let snapshot,activeCommit,detailRequest,branchRequest,emptyMessage
const directory=path=>path.slice(0,path.lastIndexOf('/')+1)||'./'
function risk(path) {return !!pairs.get(path)?.[0]?.risk}
// Files in the order the tree shows them, so Previous and Next match it.
function paths() {return root.files}
function arrange() {
  root=buildTree([...files.keys()].filter(path=>!onlyRisk||risk(path)))
  if(!root.files.includes(selected))selected=root.files.find(risk)||root.files[0]
  expanded=defaultExpanded(root,[selected,...root.files.filter(risk).slice(0,8)])
}
function showFiles(map,message='') {
  files=map
  emptyMessage=message
  onlyRisk=false
  pairs=new Map([...files].map(([path,versions])=>[path,pairsOf(versions)]))
  selected=null
  comparison=0
  arrange()
  cursor=null
  $('tree').scrollTop=0
  render()
  scrollToSelected()
}
function filter(active) {
  timeline.pauseReplay()
  onlyRisk=active
  comparison=0
  arrange()
  cursor=null
  render()
  scrollToSelected()
}
function select(path,actor=null) {
  const follow=!!actor
  if(!follow)timeline.pauseReplay()
  if(onlyRisk&&!risk(path)){
    onlyRisk=false
    arrange()
  }
  selected=path
  cursor=null
  for(const folder of allFolders(root))if(folder.files.includes(path))expanded.add(folder.key)
  comparison=0
  if(follow){
    const index=files.get(path).findIndex(v=>v.tree===actor.tree)
    const match=pairs.get(path).findIndex(pair=>pair.a===index||pair.b===index)
    if(match>=0)comparison=match
  }
  render()
  if(follow){
    const cards=$('review').querySelectorAll('.patch')
    const pair=pairs.get(path)[comparison]
    const versions=files.get(path)
    const index=pair&&versions[pair.b].tree===actor.tree?1:0
    cards[index]?.classList.add('current-edit')
  }
  scrollToSelected()
}
function scrollToSelected() {
  const current=$('tree').querySelector('[aria-selected=true]')
  if(!current)return
  // Scroll the tree only. scrollIntoView would also move the page during replay.
  const item=current.getBoundingClientRect(), box=$('tree').getBoundingClientRect()
  if(item.top<box.top||item.bottom>box.bottom)$('tree').scrollTop+=item.top-box.top-box.height/3
}
function render() {
  const count=[...files.keys()].filter(risk).length
  $('repoName').textContent=repo||'orbit / platform'
  $('mode').textContent=repo?'Public':'Demo'
  if(!repo)$('stats').textContent=people.length+' worktrees · 3 agents · 3 people'
  $('scope').textContent=repo?
    (activeCommit?'Commit diff · Up to 100 files.':'Open PRs across all branches · Up to 100 files per PR.')+' Replay follows the selected branch.':
    'Fictional monorepo. Replay follows the active file. Choose a file to pause.'
  $('risks').hidden=!!activeCommit
  $('reset').textContent=repo?'Back to demo ↺':'Reset demo ↺'
  $('all').innerHTML='All files <span>'+files.size+'</span>'
  $('risks').innerHTML='Overlaps <span>'+count+'</span>'
  $('all').setAttribute('aria-pressed',!onlyRisk)
  $('risks').setAttribute('aria-pressed',onlyRisk)
  renderTree()
  renderDiff()
}
function renderTree() {
  const tree=$('tree'), focused=tree.contains(document.activeElement)
  const rows=visibleRows(root,expanded)
  const key=[cursor,'file:'+selected].find(k=>rows.some(row=>row.node.key===k))||rows[0]?.node.key
  tree.innerHTML=rows.map(row=>{
    const {node}=row, open=expanded.has(node.key)
    const versions=node.folder?(open?[]:node.files.flatMap(path=>files.get(path))):files.get(node.path)
    // A commit has one author, so line counts say more than repeated faces.
    const detail=!versions.length?'':!activeCommit?facePile(versions):versions.some(v=>v.patch)?lineStats(versions):''
    return treeRow(row,{open,detail,selected:node.path===selected,focusable:node.key===key,
      count:node.folder?node.files.length:0,
      overlaps:node.folder?(open?0:node.files.filter(risk).length):Number(risk(node.path))})
  }).join('')
  const folders=allFolders(root), collapse=folders.some(folder=>expanded.has(folder.key))
  $('foldAll').hidden=!folders.length
  $('foldAll').innerHTML=collapse?icons.collapse:icons.expand
  $('foldAll').title=collapse?'Collapse all folders':'Expand all folders'
  $('foldAll').setAttribute('aria-label',$('foldAll').title)
  if(focused)focusRow(key)
}
function focusRow(key) {
  const tree=$('tree')
  const row=Array.from(tree.children).find(el=>el.dataset.key===key)
  if(!row)return
  cursor=key
  tree.querySelector('[tabindex="0"]')?.setAttribute('tabindex','-1')
  row.setAttribute('tabindex','0')
  row.focus({preventScroll:true})
  const item=row.getBoundingClientRect(), box=tree.getBoundingClientRect()
  if(item.top<box.top)tree.scrollTop+=item.top-box.top
  if(item.bottom>box.bottom)tree.scrollTop+=item.bottom-box.bottom
}
function toggle(key,open=!expanded.has(key)) {
  if(open)expanded.add(key)
  else expanded.delete(key)
  cursor=key
  renderTree()
  focusRow(key)
}
function activate(key) {
  timeline.pauseReplay()
  const {node}=visibleRows(root,expanded).find(row=>row.node.key===key)
  if(node.folder)return toggle(key)
  select(node.path)
  focusRow(key)
}
function renderDiff() {
  const panel=$('review')
  if(!selected) {
    if(!files.size){panel.innerHTML='<div class="empty">'+html(emptyMessage)+'</div>'; return}
    panel.innerHTML='<div class="empty">No overlapping lines detected in this sample. <button id="clear">Show all files →</button></div>'
    return
  }
  const versions=files.get(selected), choices=pairs.get(selected), pair=choices[comparison], list=paths()
  const label=i=>versions[i].pr?'#'+versions[i].pr:versions[i].name+' '+versions[i].tree.split(' · ')[1]
  const group=pair?[versions[pair.a],versions[pair.b]]:versions
  const shared=pair?.risk?new Set([...group[0].diff.changed].filter(line=>group[1].diff.changed.has(line))):undefined
  let title='',note='Only one version of this file in the sample.'
  if(activeCommit){
    title=activeCommit.title
    note=new Date(activeCommit.time).toLocaleString()
  }else if(pair?.risk){
    title='Possible conflict'
    note=pair.note+'. '+(!repo&&selected==='services/auth/session.ts'?'Mira shortens the session. Pico makes the timeout configurable. Agree on a default before merging.':'Review both changes together before merging.')
  }else if(pair)note=pair.note
  panel.innerHTML='<div class="meta">'+filePath(selected)+(list.length>1?'<div><small>'+(list.indexOf(selected)+1)+' of '+list.length+'</small><button data-step="-1" aria-label="Previous file">← Prev</button><button data-step="1" aria-label="Next file">Next →</button></div>':'')+'</div>'+
    '<div role="status" class="warning '+(pair?.risk?'':'neutral')+'"><div>'+(title?'<b>'+html(title)+'</b>':'')+html(note)+'</div></div>'+
    (choices.length>1?'<div class="versions">'+choices.map((p,i)=>'<button data-pair="'+i+'" aria-pressed="'+(i===comparison)+'">'+html(label(p.a)+' ↔ '+label(p.b))+(p.risk?' <span class="overlap" role="img" title="Possible overlap" aria-label="Possible overlap">!</span>':'')+'</button>').join('')+'</div>':'')+
    '<div class="patches">'+group.map(v=>patchCard(v,repo,shared)).join('')+'</div>'
}
$('tree').onclick=e=>{
  const row=e.target.closest('[data-key]')
  if(row)activate(row.dataset.key)
}
$('tree').onkeydown=e=>{
  if(e.altKey||e.ctrlKey||e.metaKey)return
  const rows=visibleRows(root,expanded)
  const index=rows.findIndex(row=>row.node.key===e.target.dataset.key)
  if(index<0)return
  const {node,parent}=rows[index], open=expanded.has(node.key)
  const move=i=>focusRow(rows[Math.max(0,Math.min(rows.length-1,i))].node.key)
  const actions={
    ArrowDown:()=>move(index+1),
    ArrowUp:()=>move(index-1),
    Home:()=>move(0),
    End:()=>move(rows.length-1),
    ArrowRight:()=>{if(node.folder)open?move(index+1):toggle(node.key,true)},
    ArrowLeft:()=>{if(node.folder&&open)toggle(node.key,false);else if(parent)focusRow(parent.key)},
    Enter:()=>activate(node.key),
    ' ':()=>activate(node.key)
  }
  if(!Object.hasOwn(actions,e.key))return
  e.preventDefault()
  timeline.pauseReplay()
  actions[e.key]()
}
$('foldAll').onclick=()=>{
  timeline.pauseReplay()
  const folders=allFolders(root)
  expanded=new Set(folders.some(folder=>expanded.has(folder.key))?[]:folders.map(folder=>folder.key))
  renderTree()
}
$('review').onclick=e=>{
  timeline.pauseReplay()
  const btn=e.target.closest('button')
  if(!btn)return
  if(btn.id==='clear')return $('all').click()
  if(btn.dataset.pair){comparison=Number(btn.dataset.pair);renderDiff();$('review').querySelector('[aria-pressed=true]').focus({preventScroll:true})}
  if(btn.dataset.step){const list=paths();select(list[(list.indexOf(selected)+Number(btn.dataset.step)+list.length)%list.length]);$('review').querySelector('[data-step="'+btn.dataset.step+'"]')?.focus({preventScroll:true})}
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
