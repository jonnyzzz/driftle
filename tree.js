'use strict'
// File tree model: nested folders first, then files, both in natural order.
const byName=(a,b)=>a.name.localeCompare(b.name,'en',{numeric:true,sensitivity:'base'})||(a.name<b.name?-1:1)

function buildTree(paths) {
  const folder=(name,path)=>({folder:true,key:'folder:'+path,name,path,folders:new Map(),files:[]})
  const root=folder('','')
  for(const path of paths){
    const parts=path.split('/'), name=parts.pop()
    let node=root
    for(const part of parts){
      if(!node.folders.has(part))node.folders.set(part,folder(part,(node===root?'':node.path+'/')+part))
      node=node.folders.get(part)
    }
    node.files.push({folder:false,key:'file:'+path,name,path})
  }
  function finish(node){
    const folders=[...node.folders.values()].map(child=>{
      // Join single-folder chains into one row: src/main/java.
      let name=child.name
      while(!child.files.length&&child.folders.size===1){
        child=child.folders.values().next().value
        name+='/'+child.name
      }
      return finish({...child,name})
    })
    const children=[...folders.sort(byName),...node.files.sort(byName)]
    return {folder:true,key:node.key,name:node.name,path:node.path,children,
      files:children.flatMap(child=>child.folder?child.files:[child.path])}
  }
  return finish(root)
}

// Open everything in a small tree. In a large one, always reveal the given files,
// then open folders level by level while the list stays short enough to scan.
function defaultExpanded(root,reveal=[],limit=60) {
  const open=new Set(), wanted=new Set(reveal)
  let rows=root.children.length
  const add=node=>{open.add(node.key);rows+=node.children.length}
  const folders=node=>node.children.filter(child=>child.folder)
  function show(node){
    for(const child of folders(node)){
      if(child.files.some(path=>wanted.has(path))){add(child);show(child)}
    }
  }
  show(root)
  const queue=[root]
  for(const node of queue){
    for(const child of folders(node)){
      if(!open.has(child.key)&&rows+child.children.length<=limit)add(child)
      if(open.has(child.key))queue.push(child)
    }
  }
  return open
}
function allFolders(node) {
  return node.children.filter(child=>child.folder).flatMap(child=>[child,...allFolders(child)])
}
function visibleRows(node,open,depth=0,parent=null) {
  return node.children.flatMap((child,i)=>[
    {node:child,depth,parent,position:i+1,size:node.children.length},
    ...(child.folder&&open.has(child.key)?visibleRows(child,open,depth+1,child):[])
  ])
}
if(typeof module!=='undefined')module.exports={buildTree,defaultExpanded,allFolders,visibleRows}
