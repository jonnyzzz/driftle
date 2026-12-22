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
test('public history uses commit times, oldest first, and preserves text as data',async t=>{
  const code=require('node:fs').readFileSync('website/history.js','utf8')
  const rows=[3,1,2].map(n=>({sha:'abc'+n,commit:{committer:{date:new Date(1000*n).toISOString()},message:'<b>example</b>\nbody',author:{name:'A'}}}))
  const context={github:async path=>{
    assert.match(path,/^demo\/repo\/commits\?per_page=100&since=/)
    return rows
  }}
  require('node:vm').runInNewContext(code,context)
  const data=await context.recentCommits('demo/repo')
  assert.deepEqual(Array.from(data,x=>x.time),[1000,2000,3000])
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
