const test = require('node:test')
const assert = require('node:assert/strict')
const {parsePatch,comparePatches,repoSlug} = require('../website/diff.js')
const file=(patch,base='base')=>({patch,base,diff:parsePatch(patch)})
const first=file('@@ -42,3 +42,4 @@\n a\n-b\n+c\n+d\n e')
test('line coordinates and overlapping replacements',()=>{
  assert.equal(first.diff.complete,true)
  assert.deepEqual(first.diff.rows.slice(1).map(r=>[r.old,r.next]),[[42,42],[43,''],['',43],['',44],[44,45]])
  assert.equal(comparePatches(first,file('@@ -43 +43 @@\n-b\n+x')).risk,true)
})
test('unchanged context cannot cause an overlap',()=>{
  assert.ok(!comparePatches(first,file('@@ -42,2 +42,2 @@\n-a\n+x\n b')).risk)
})
test('pure insertions use the boundary and handle zero-length ranges',()=>{
  const a=file('@@ -5,0 +6 @@\n+a')
  const b=file('@@ -5,2 +5,3 @@\n x\n+b\n y')
  assert.equal(comparePatches(a,b).risk,true)
  assert.ok(!comparePatches(a,file('@@ -6,0 +7 @@\n+b')).risk)
})
test('different bases, missing and partial diffs stay uncertain',()=>{
  assert.ok(!comparePatches(first,file(first.patch,'other')).risk)
  assert.match(comparePatches(first,file(null)).note,/unavailable/)
  assert.match(comparePatches(first,file('@@ -6,2 +6,2 @@\n-x')).note,/Partial/)
})
test('scan all hunks and reject unsafe repository URLs',()=>{
  assert.equal(comparePatches(first,file('@@ -1 +1 @@\n-a\n+b\n@@ -43 +43 @@\n-x\n+y')).risk,true)
  assert.equal(repoSlug('https://github.com/jonnyzzz/driftle.git'),'jonnyzzz/driftle')
  for(const s of ['../..','u/..','github.com/u/r','https://bad.example/u/r','u/r?token=x','user:secret@github.com/u/r'])assert.equal(repoSlug(s),null)
})

const {historyWindow,activityBars}=require('../website/history.js')
test('history windows include exact start and end, exclude future commits',()=>{
  const day=86400000
  const events=[-8,-7,-2,-1,0,1].map(n=>({time:n*day}))
  assert.deepEqual(historyWindow(events,0,1),events.slice(3,5))
  assert.deepEqual(historyWindow(events,0,7),events.slice(1,5))
  assert.deepEqual(activityBars(events,-7*day,0,7),[1,0,0,0,0,1,2])
})
test('commit picker preserves GitHub order and text while replay sorts by timestamp',async t=>{
  const code=require('node:fs').readFileSync('website/history.js','utf8')
  const rows=[3,1,2].map(n=>({sha:'abc'+n,commit:{committer:{date:new Date(1000*n).toISOString()},message:'<b>example</b>\nbody',author:{name:'A'}}}))
  const context={github:async path=>{
    assert.equal(path,'demo/repo/commits?per_page=100&sha=fix%2Fa%26b')
    return rows
  }}
  const chronological=require('node:vm').runInNewContext(code+'\nchronological',context)
  const data=await context.recentCommits('demo/repo',undefined,'fix/a&b')
  assert.deepEqual(Array.from(chronological(data),x=>x.time),[1000,2000,3000])
  assert.deepEqual(Array.from(data,x=>x.time),[3000,1000,2000])
  assert.equal(data[0].title,'<b>example</b>')
})

test('replay starts on activity, compresses idle periods and finishes at the range end',()=>{
  const {playbackStops,seekForFrame,frameForSeek}=require('../website/history.js')
  const stops=playbackStops([{time:800},{time:810},{time:950}],0,1000)
  assert.equal(seekForFrame(stops,0),800)
  assert.equal(seekForFrame(stops,1),810)
  assert.equal(seekForFrame(stops,2),950)
  assert.equal(seekForFrame(stops,3),1000)
  assert.equal(seekForFrame(stops,4),1000)
  for(const seek of [800,805,815,920,950,970,1000]){
    assert.equal(seekForFrame(stops,frameForSeek(stops,seek)),seek)
  }
  assert.equal(frameForSeek(stops,10),0)
})

test('coincident events and a single activity remain playable',()=>{
  const {playbackStops,seekForFrame,frameForSeek}=require('../website/history.js')
  const stops=playbackStops([{time:2},{time:2}],0,4)
  assert.equal(seekForFrame(stops,0.5),500)
  assert.equal(frameForSeek(stops,500),1)
  assert.equal(seekForFrame([150,1000],0.5),575)
})

function repositoryApi(routes){
  const calls=[]
  const context={fetch:async(url,options)=>{
    assert.equal(options.credentials,'omit')
    assert.equal(options.referrerPolicy,'no-referrer')
    const path=url.slice('https://api.github.com/repos/demo/repo'.length)
    calls.push(path)
    if(!(path in routes))return {status:503,ok:false}
    return {ok:true,status:200,json:async()=>routes[path]}
  }}
  const code=['diff','history','repository'].map(file=>require('node:fs').readFileSync('website/'+file+'.js','utf8')).join('\n')
  require('node:vm').runInNewContext(code,context)
  return {...context,calls}
}
const pullsPath='/pulls?state=open&per_page=10&sort=updated&direction=desc'
const routes={
  '':{default_branch:'trunk'},
  '/branches?per_page=100':[{name:'fix/one'},{name:'trunk'}],
  '/commits?per_page=100':[{sha:'abc1234',author:{login:'Dev'},commit:{committer:{date:'2020-01-01'},message:'Old change'}}],
  [pullsPath]:[]
}
test('without PRs, public browsing loads branches and older commits, then fetches a diff once per SHA',async()=>{
  const path='/commits/abc1234?per_page=100'
  const api=repositoryApi({...routes,[path]:{files:[{filename:'src/a',patch:'@@ -1 +1 @@\n-a\n+b'},{filename:'binary'}]}})
  const signal=new AbortController().signal
  const snapshot=await api.publicSnapshot('demo/repo',signal)
  assert.deepEqual([...snapshot.branches],['trunk','fix/one'])
  assert.equal(snapshot.pulls.total,0)
  assert.equal(snapshot.commits[0].title,'Old change')
  assert.ok(!api.calls.includes(path))
  const files=await api.commitFiles(snapshot,snapshot.commits[0],signal)
  assert.equal(files.get('src/a')[0].diff.complete,true)
  assert.equal(files.get('binary')[0].patch,null)
  snapshot.branch='fix/one'
  const again=await api.commitFiles(snapshot,snapshot.commits[0],signal)
  assert.equal(again.get('src/a')[0].branch,'fix/one')
  assert.equal(api.calls.filter(p=>p===path).length,1)
})
test('unavailable PRs leave branches and commits usable, while a total failure is reported',async()=>{
  const partial={...routes}
  delete partial[pullsPath]
  const signal=new AbortController().signal
  const data=await repositoryApi(partial).publicSnapshot('demo/repo',signal)
  assert.match(data.warning,/Pull requests unavailable/)
  assert.equal(data.commits.length,1)
  assert.equal(data.branches.length,2)
  await assert.rejects(repositoryApi({}).publicSnapshot('demo/repo',signal),/GitHub could not load/)
})
test('an aborted connection cannot populate the explorer',async()=>{
  await assert.rejects(repositoryApi(routes).publicSnapshot('demo/repo',AbortSignal.abort()),{name:'AbortError'})
})

const {buildTree,defaultExpanded,allFolders,visibleRows}=require('../website/tree.js')
const outline=(root,open)=>visibleRows(root,open).map(({node,depth})=>'  '.repeat(depth)+node.name+(node.folder?'/':''))
test('file tree lists folders first, sorts naturally and joins single-folder chains',()=>{
  const root=buildTree(['README.md','src/z.js','src/file10.js','src/file2.js','src/main/java/App.java','docs/a.md','.env','src'])
  const open=defaultExpanded(root)
  assert.deepEqual(outline(root,open),[
    'docs/','  a.md','src/','  main/java/','    App.java','  file2.js','  file10.js','  z.js','.env','README.md','src'
  ])
  assert.deepEqual(root.files,visibleRows(root,open).filter(r=>!r.node.folder).map(r=>r.node.path))
  assert.equal(new Set(visibleRows(root,open).map(r=>r.node.key)).size,11)
  assert.deepEqual(outline(root,new Set()),['docs/','src/','.env','README.md','src'])
})
test('large trees open the wanted file and stay within the row budget',()=>{
  const paths=Array.from({length:200},(_,i)=>'pkg'+(i%10)+'/dir'+(i%20)+'/f'+i)
  const root=buildTree(paths)
  const open=defaultExpanded(root,['pkg9/dir19/f199'],40)
  const rows=visibleRows(root,open)
  assert.ok(rows.some(r=>r.node.path==='pkg9/dir19/f199'))
  assert.ok(rows.length<=40)
  assert.ok(open.size<allFolders(root).length)
  assert.deepEqual(visibleRows(buildTree([]),defaultExpanded(buildTree([]))),[])
})
test('hunk labels are readable and templates escape repository text',()=>{
  const {hunkLabel,treeRow,patchCard}=require('../website/view.js')
  assert.equal(hunkLabel('@@ -42,3 +42,4 @@ function a() {'),'Lines 42–45 · function a() {')
  assert.equal(hunkLabel('@@ -1 +1 @@'),'Line 1')
  assert.equal(hunkLabel('@@ -1,9 +0,0 @@'),'Lines 1–9')
  const row=visibleRows(buildTree(['"><img src=x>']),new Set())[0]
  assert.doesNotMatch(treeRow(row,{detail:''}),/<img/)
  const patch='@@ -1 +1 @@ <img>\n-<img>\n+b'
  const card=patchCard({name:'<img>',id:0,pr:1,branch:'<img>',patch,diff:parsePatch(patch)},'a/b',new Set(['line:1']))
  assert.doesNotMatch(card,/<img/)
  assert.match(card,/class="line remove shared"/)
})
