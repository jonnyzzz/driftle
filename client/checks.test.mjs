import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {execFileSync,spawnSync} from 'node:child_process'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {overlaps,mergeCheck} from './checks.mjs'

test('same PR comparison as browser, with optional proposed range',async t=>{
  const pulls=[1,2].map(number=>({number,base:{ref:'main',sha:'base'},head:{ref:'branch'+number}}))
  const files=[{filename:'src/a.ts',patch:'@@ -4 +4 @@\n-x\n+y'},{filename:'missing'}]
  t.mock.method(globalThis,'fetch',async url=>{
    assert.match(url,/^https:\/\/api.github.com\/repos\/demo\/project\/pulls/)
    assert.ok(!url.includes('src/a.ts'))
    return Response.json(url.includes('/files?')?files:pulls)
  })
  const result=await overlaps('demo/project',{})
  assert.equal(result.result,'possible_overlap')
  assert.deepEqual(result.files[0].comparisons[0].prs,[1,2])
  assert.equal(result.files[1].result,'unknown')
  const check=(start,end)=>overlaps('demo/project',{path:'src/a.ts',start,end})
  assert.equal((await check(3,5)).result,'possible_overlap')
  assert.equal((await check(8,10)).result,'no_overlap_seen')
  await assert.rejects(check(7,4))
})

test('CLI and stdio MCP report conflicts without changing the checkout',async t=>{
  const cwd=mkdtempSync(join(tmpdir(),'driftle-fixture-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  const git=(...args)=>execFileSync('git',['-c','user.name=Demo','-c','user.email=demo@example.com','-c','commit.gpgSign=false',...args],{cwd,encoding:'utf8'})
  git('init','-q','-b','main')
  function commit(value){
    writeFileSync(join(cwd,'a file.txt'),value+'\n')
    git('add','.')
    git('commit','-qm',value)
  }
  commit('base')
  git('branch','initial')
  git('switch','-qc','other')
  commit('other')
  git('switch','-q','main')
  commit('mine')
  writeFileSync(join(cwd,'a file.txt'),'pending')
  const before=git('status','--porcelain')+git('count-objects','-v')+git('show-ref')
  const input={base:'main',head:'other'}
  assert.equal(mergeCheck(cwd,{base:'initial',head:'main'}).result,'clean')
  assert.throws(()=>mergeCheck(cwd,{base:'--help',head:'main'}))
  assert.throws(()=>mergeCheck(cwd,{base:'unknown',head:'main'}))
  const bin=resolve('git-driftle')
  const cli=spawnSync(process.execPath,[bin,'merge-check','main','other'],{cwd,encoding:'utf8'})
  assert.equal(cli.status,2,cli.stderr)
  const expected=JSON.parse(cli.stdout)
  assert.deepEqual(expected.files,['a file.txt'])
  const client=new Client({name:'test',version:'1'})
  try{
    await client.connect(new StdioClientTransport({command:process.execPath,args:[bin,'mcp','--local','--repo','demo/project'],cwd}))
    const {tools}=await client.listTools()
    assert.deepEqual(tools.map(t=>t.name).sort(),['driftle_merge_check','driftle_overlaps'])
    const response=await client.callTool({name:'driftle_merge_check',arguments:input})
    assert.deepEqual(response.structuredContent,expected)
  }finally{await client.close()}
  assert.equal(git('status','--porcelain')+git('count-objects','-v')+git('show-ref'),before)
})
