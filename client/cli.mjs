import {parseArgs} from 'node:util'
import {publicRepo,overlaps,mergeCheck} from './checks.mjs'
const help=`git driftle overlaps OWNER/REPO [PATH [START [END]]]
git driftle merge-check BASE HEAD
git driftle mcp [--repo OWNER/REPO] [--local]

Public checks sample GitHub PRs. Local checks use committed revisions in the current repository.
Exit 0 for a completed scan or clean merge, 2 for a Git conflict, 1 for an error.`

export async function main([command,...args]) {
  if(!command||command==='--help')return console.log(help)
  if(command==='mcp'){
    const {values}=parseArgs({args,options:{repo:{type:'string'},local:{type:'boolean'}}})
    if(!values.repo&&!values.local)throw Error(help)
    const {serve}=await import('./mcp.mjs')
    return serve(values.repo?publicRepo(values.repo):null,values.local?process.cwd():null)
  }
  let result
  if(command==='overlaps'&&args.length>=1&&args.length<=4){
    const [repo,path,start,end]=args
    result=await overlaps(publicRepo(repo),{path,start:start?Number(start):undefined,end:end?Number(end):undefined})
  }else if(command==='merge-check'&&args.length===2){
    result=mergeCheck(process.cwd(),{base:args[0],head:args[1]})
    if(result.result==='conflict')process.exitCode=2
  }else throw Error(help)
  console.log(JSON.stringify(result,null,2))
}
