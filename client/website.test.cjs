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
