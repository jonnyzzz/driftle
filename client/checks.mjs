import {spawnSync} from 'node:child_process'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, delimiter} from 'node:path'
import {z} from 'zod'
import diff from '../website/diff.js'

const ref=z.string().max(255).regex(/^[A-Za-z0-9_][A-Za-z0-9_.\/-]*$/)
export const mergeArgs=z.strictObject({base:ref,head:ref})
export const overlapArgs=z.strictObject({
  path:z.string().min(1).max(4096).optional(),
  start:z.number().int().positive().max(2147483647).optional(),
  end:z.number().int().positive().max(2147483647).optional()
})

export function publicRepo(input) {
  const name=diff.repoSlug(input)
  if(!name) throw Error('Expected a public GitHub owner/repository')
  return name
}

// A proposed range uses inclusive, one-based lines in the target version.
// Insertions adjacent to that range are worth reviewing too.
export function summarize({map,total},args={}) {
  const {path,start,end=start}=overlapArgs.parse(args)
  if((start&&!path)||(end&&!start)||end<start)throw Error('Provide a file and an ordered line range')
  const files=[]
  for(const [filename,changes] of map){
    if(path&&path!==filename)continue
    if(!path&&changes.length<2)continue
    const versions=changes.map(v=>{
      const positions=[...v.diff.changed].filter(pos=>{
        if(!start)return true
        const [type,n]=pos.split(':')
        return Number(n)>=start-(type==='after'?1:0)&&Number(n)<=end
      })
      return {pr:v.pr,author:v.name,branch:v.branch,target:v.base,complete:v.diff.complete,
        positions:positions.slice(0,20),positionCount:positions.length}
    })
    const comparisons=diff.pairsOf(changes).map(pair=>({
      prs:[changes[pair.a].pr,changes[pair.b].pr],
      result:pair.risk?'possible_overlap':pair.unknown?'unknown':'no_overlap_seen',
      note:pair.note
    }))
    const risk=start?versions.some(v=>v.positionCount):comparisons.some(c=>c.result==='possible_overlap')
    const unknown=versions.some(v=>!v.complete)||comparisons.some(c=>c.result==='unknown')
    files.push({path:filename,result:risk?'possible_overlap':unknown?'unknown':'no_overlap_seen',versions,comparisons})
  }
  const rank={possible_overlap:0,unknown:1,no_overlap_seen:2}
  files.sort((a,b)=>rank[a.result]-rank[b.result])
  return {
    result:files[0]?.result??'no_matches_in_sample',
    scope:'Sample only. Up to 10 updated open PRs and 100 files per PR. No unpushed work. Confirm merges with Git.',
    sampledPRs:total,matchingFiles:files.length,
    ...(start?{proposedRange:{start,end},comparisonScope:'Pair comparisons cover the whole file.'}:{}),
    files:files.slice(0,20)
  }
}

export async function overlaps(repository,args,signal) {
  const timeout=AbortSignal.timeout(60000)
  const data=await diff.publicChanges(publicRepo(repository),signal?AbortSignal.any([signal,timeout]):timeout)
  return {repository,...summarize(data,args)}
}

function run(cwd,args,env,allowConflict=false) {
  const result=spawnSync('git',['--no-lazy-fetch','--no-replace-objects',...args],{
    cwd,env,encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024
  })
  if(result.error || (result.status!==0&&!(allowConflict&&result.status===1))) {
    throw Error('Git check unavailable. Use a full checkout, existing local revisions and a recent Git.')
  }
  return result
}

// Isolate merge output and driver configuration from the user's repository.
export function mergeCheck(cwd,input) {
  const {base,head}=mergeArgs.parse(input)
  const env={PATH:process.env.PATH,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',
    GIT_TERMINAL_PROMPT:'0',GIT_ATTR_NOSYSTEM:'1',LC_ALL:'C'}
  const read=(...args)=>run(cwd,['rev-parse',...args],env).stdout.trimEnd()
  if(read('--is-shallow-repository')!=='false')throw Error('Use a full clone for merge validation')
  const resolve=name=>read('--verify','--end-of-options',name+'^{commit}')
  const left=resolve(base),right=resolve(head)
  const objects=read('--path-format=absolute','--git-path','objects')
  if(objects.includes(delimiter))throw Error('Unsupported object directory')
  const dir=mkdtempSync(join(tmpdir(),'driftle-check-'))
  try {
    run(dir,['init','--bare','--template=','--object-format='+read('--show-object-format')],env)
    const result=run(dir,['merge-tree','--write-tree','--no-messages','--name-only','-z',left,right],
      {...env,GIT_ALTERNATE_OBJECT_DIRECTORIES:objects},true)
    const [oid,...paths]=result.stdout.split('\0')
    if(!/^[a-f0-9]{40,64}$/.test(oid))throw Error('Unexpected Git merge result')
    const conflicts=paths.filter(Boolean)
    return {result:result.status===1?'conflict':'clean',base:left,head:right,
      scope:'Committed revisions with default Git merge drivers only. Local edits and semantic conflicts are outside this check.',
      conflictCount:conflicts.length,files:conflicts.slice(0,100)}
  } finally {
    rmSync(dir,{recursive:true,force:true})
  }
}
