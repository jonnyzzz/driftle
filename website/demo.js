'use strict'
// Fictional monorepo shown before a repository is connected.
const people = [
  ['Mira','fix/expiry','Laptop · T1','Unstaged'],
  ['Pico','feat/refresh','Runner · T4','Staged'],
  ['Ari','release/2.1','Desktop · T3','Local commit'],
  ['Rune','feat/retries','Runner · T7','Unstaged'],
  ['Mira','fix/cookies','Laptop · T5','Staged'],
  ['Noa','refactor/cache','Desktop · T8','Local commit'],
  ['Byte','test/auth','Runner · T9','Staged']
].map(([name,branch,tree,layer],i)=>({name,branch,tree,layer,agent:[1,3,6].includes(i),id:[0,1,2,3,0,4,5][i],base:'main'}))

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
