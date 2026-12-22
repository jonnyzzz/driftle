import {test} from 'node:test'
import assert from 'node:assert/strict'
import {enroll, refresh, installation} from './api.mjs'

const id = '0d2b690b-16b4-4471-a04b-a3e35fd9edab'
const token = {installationId:id, accessToken:'test.access.jwt', refreshToken:'test-refresh', expiresIn:900}
const policy = {version:1, revision:2, paused:false, allowDetails:false, minReportSeconds:300}
const snapshot = {version:1, sequence:1, observedAt:'2026-12-22T12:00:00Z', stashes:0, trees:[{
  id:'T1', stateId:id, actor:'human', head:'branch', locked:false, prunable:false, error:null,
  staged:0, unstaged:1, untracked:0, conflicts:0, ahead:null, behind:null
}]}
function responses(t,...queue) {
  const calls = []
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(options.redirect,'error')
    assert.equal(options.credentials,'omit')
    assert.ok(queue.length,'Unexpected request')
    calls.push([url,options.method,options.headers.Authorization,options.body && JSON.parse(options.body)])
    const result = queue.shift()
    return result instanceof Response ? result : result ? Response.json(result) : new Response(null,{status:204})
  })
  return calls
}
test('fixed API, enrollment, scoped bearer calls and rotation',async t=>{
  const rotated = {...token,refreshToken:'replacement'}
  const calls = responses(t,token,policy,null,rotated)
  const client = installation((await enroll('test-code')).accessToken)
  await client.readConfig()
  await client.report(id,snapshot)
  assert.deepEqual(await refresh(token.refreshToken),rotated)
  assert.deepEqual(calls,[
    ['https://api.driftle.dev/v1/enroll','POST',undefined,{code:'test-code'}],
    ['https://api.driftle.dev/v1/config','GET','Bearer test.access.jwt',undefined],
    ['https://api.driftle.dev/v1/clones/'+id,'PUT','Bearer test.access.jwt',snapshot],
    ['https://api.driftle.dev/v1/token','POST',undefined,{refreshToken:'test-refresh'}]
  ])
})
test('fail closed on missing, paused, downgraded or expanded policy',async t=>{
  responses(t,{...policy,paused:true},policy,{...policy,revision:1},{...policy,endpoint:'https://example.org'})
  const client = installation(token.accessToken)
  const blocked = ()=>assert.rejects(client.report(id,snapshot),/paused/)
  await blocked()
  await client.readConfig()
  await blocked()
  for(let i=0;i<3;i++){
    await assert.rejects(client.readConfig(),/configuration/)
    await blocked()
  }
})
test('reject paths, extra fields, invalid IDs and expired config',async t=>{
  responses(t,policy)
  const client = installation(token.accessToken)
  await client.readConfig()
  await assert.rejects(client.report('../config',snapshot),/clone ID/)
  await assert.rejects(client.report(id,{...snapshot,patch:'private'}),/snapshot/)
  await assert.rejects(client.report(id,{...snapshot,trees:[{...snapshot.trees[0],path:'private'}]}),/snapshot/)
  t.mock.method(Date,'now',()=>Number.MAX_SAFE_INTEGER)
  await assert.rejects(client.report(id,snapshot),/paused/)
})
test('deny reporting after a 401 on config',async t=>{
  responses(t,policy,new Response(null,{status:401}))
  const client = installation(token.accessToken)
  await client.readConfig()
  await assert.rejects(client.readConfig(),{status:401})
  await assert.rejects(client.report(id,snapshot),/paused/)
})
