'use strict'
// HTML templates. They take data and return markup, and never touch page state.
const html = value => String(value).replace(/[&<>"']/g, c => '&#'+c.charCodeAt(0)+';')
const colors = ['#7389ff','#37c7a6','#f38a79','#d5a5ff','#efbd60','#6ccee9']

function avatar(person) {
  const {name,agent,id,pr,sha}=person
  const ink=colors[id%colors.length]
  const bot='<path d="M24 7v9" stroke="#1b2b48" stroke-width="3"/><circle cx="24" cy="7" r="3" fill="#192842"/><rect x="6" y="13" width="36" height="27" rx="9" fill="#f3f6ff"/><rect x="10" y="17" width="28" height="17" rx="6" fill="#1b2944"/><path d="M18 23v4m12-4v4" stroke="'+ink+'" stroke-width="4" stroke-linecap="round"/>'
  const skin=['#ffc79d','','#a66a4d','','#d89367'][id]
  const hair=id===0?'M7 39V20Q9 2 24 4Q42 3 41 39L34 35V20Q27 20 21 13Q18 19 13 21L15 34Z':id===2?'M11 23Q3 13 12 10Q12 2 22 5Q29 0 34 8Q46 10 37 23L32 16Q20 21 15 16Z':'M10 28Q2 8 20 6Q30 2 36 10Q44 13 37 26L33 17Q17 21 13 17Z'
  const human='<path fill="#23345d" d="M4 50Q7 34 24 34T44 50"/><ellipse cx="24" cy="24" rx="12" ry="14" fill="'+skin+'"/><path d="'+hair+'" fill="#262036"/><circle cx="19" cy="24" r="1.5"/><circle cx="29" cy="24" r="1.5"/><path d="M20 30q4 4 8 0" fill="none" stroke="#662e31" stroke-width="1.6"/>'
  const content=pr||sha?'<text x="24" y="33" font-family="sans-serif" font-weight="bold" text-anchor="middle" font-size="26">'+html(name[0].toUpperCase())+'</text>':agent?bot:human
  return '<span class="face" style="--accent:'+ink+'" title="'+html(name+' · '+(pr?'PR #'+pr:sha?sha.slice(0,7):agent?'Agent':'Human'))+'"><svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" fill="'+ink+'"/>'+content+'</svg></span>'
}

const icon=(paths,size=16)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 16 16" stroke="currentColor" fill="none" stroke-width="1.4" aria-hidden="true">'+paths+'</svg>'
const icons={
  chevron:icon('<path d="m6 4 4 4-4 4"/>'),
  folder:icon('<path d="M1.7 12.3v-9h4.2l1.6 1.8h6.8v7.2z" stroke-linejoin="round"/>'),
  branch:icon('<circle cx="4" cy="3" r="2"/><circle cx="12" cy="4" r="2"/><circle cx="4" cy="13" r="2"/><path d="M4 5v6M12 6Q12 10 4 10"/>'),
  expand:icon('<path d="m5 6 3-3 3 3M5 10l3 3 3-3"/>'),
  collapse:icon('<path d="m5 3 3 3 3-3M5 13l3-3 3 3"/>')
}

function lineStats(versions) {
  let added=0,removed=0
  for(const {diff} of versions)for(const {sign} of diff.rows){
    if(sign==='+')added++
    if(sign==='-')removed++
  }
  return '<span class="stats"><span class="ins">+'+added+'</span><span class="del">−'+removed+'</span></span>'
}
function facePile(versions) {
  const unique=[...new Map(versions.map(v=>[v.name,v])).values()]
  return '<span class="pile">'+unique.slice(0,3).map(avatar).join('')+(unique.length>3?'<small>+'+(unique.length-3)+'</small>':'')+'</span>'
}
// overlaps is a count for folders and 0 or 1 for files. detail is trusted markup.
function treeRow(row,{open,selected,focusable,overlaps,count,detail}) {
  const {node,depth,position,size}=row
  const state=node.folder?' aria-expanded="'+open+'"':' aria-selected="'+selected+'"'
  const badge=overlaps?'<span class="overlap" role="img" title="Possible overlap" aria-label="'+(node.folder?overlaps+' with possible overlaps':'Possible overlap')+'">'+(node.folder?overlaps:'!')+'</span>':''
  return '<div role="treeitem" class="row '+(node.folder?'folder':'file')+'" data-key="'+html(node.key)+'" aria-level="'+(depth+1)+'" aria-posinset="'+position+'" aria-setsize="'+size+'"'+state+' tabindex="'+(focusable?0:-1)+'" style="--depth:'+depth+'" title="'+html(node.path)+'">'+
    (node.folder?icons.chevron+icons.folder:'')+'<span class="name">'+html(node.name)+'</span>'+badge+detail+
    (node.folder?'<span class="count">'+count+'</span>':'')+'</div>'
}

function hunkLabel(header) {
  const match=/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/.exec(header)
  if(!match)return header
  // A deleted file has no new lines, so describe where the old ones were.
  const removed=match[4]==='0'
  const start=Number(removed?match[1]:match[3]), length=Number((removed?match[2]:match[4])??1)
  return (length>1?'Lines '+start+'–'+(start+length-1):'Line '+start)+(match[5]?' · '+match[5].trim():'')
}
function filePath(path) {
  const name=path.lastIndexOf('/')+1
  return '<span class="filePath" title="'+html(path)+'"><span>'+html(path.slice(0,name))+'</span><b>'+html(path.slice(name))+'</b></span>'
}
// shared holds the "line:N" positions that the compared version also changes.
function patchCard(v,repo,shared=new Set()) {
  const rows=v.diff.rows
  const github=(path,label)=>'<a target="_blank" rel="noopener" href="https://github.com/'+repo+'/'+path+'">'+label+' ↗</a>'
  const label=v.sha?github('commit/'+encodeURIComponent(v.sha),html(v.sha.slice(0,7))):v.pr?github('pull/'+v.pr,'PR #'+v.pr):html(v.tree+' · '+v.layer)
  const code=rows.slice(0,500).map(r=>{
    if(r.header)return '<div class="hunk" title="'+html(r.header)+'">'+html(hunkLabel(r.header))+'</div>'
    const kind=r.sign==='+'?' add':r.sign==='-'?' remove':''
    const clash=r.sign==='-'&&shared.has('line:'+r.old)
    return '<div class="line'+kind+(clash?' shared" title="Both versions change this line':'')+'"><span>'+r.old+'</span><span>'+r.next+'</span><span>'+r.sign+'</span><code>'+html(r.code)+'</code></div>'
  }).join('')
  return '<section class="patch"><div class="versionHead"><div class="identity">'+avatar(v)+'<div><b>'+html(v.name)+(v.agent?' · Agent':'')+'</b><small>'+label+'</small></div></div>'+(v.patch?lineStats([v]):'')+'</div>'+
    '<div class="branch">'+icons.branch+html(v.branch)+'</div>'+
    (code?'<div class="diff" tabindex="0" aria-label="Git diff for '+html(v.branch)+'"><div class="patchbody">'+code+'</div>'+(rows.length>500?'<div class="unavailable">Showing the first 500 rows. See GitHub for more.</div>':'')+'</div>':
    '<div class="unavailable">'+(repo?'No patch returned by GitHub. Open the link above for details.':'File name shared. Patch withheld by the local author.')+'</div>')+'</section>'
}
if(typeof module!=='undefined')module.exports={hunkLabel,treeRow,patchCard}
