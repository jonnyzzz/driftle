'use strict'
const DAY_MS=86400000
const historyWindow=(events,now,days)=>events.filter(e=>e.time>=now-days*DAY_MS&&e.time<=now)
function activityBars(events,from,to,n=64){
  const bins=Array(n).fill(0)
  for(const {time} of events) {
    if(time>=from&&time<=to)bins[Math.min(n-1,Math.floor((time-from)/(to-from)*n))]++
  }
  return bins
}
// Preserve GitHub's order for browsing. Only replay needs chronological order.
async function recentCommits(name,signal,branch='') {
  const ref=branch?'&sha='+encodeURIComponent(branch):''
  const commits=await github(name+'/commits?per_page=100'+ref,signal)
  return commits.map(c=>({
    time:Date.parse(c.commit.committer.date),sha:c.sha,
    author:c.author?.login||c.commit.author?.name||'Unknown',
    title:c.commit.message.split('\n')[0].slice(0,160)
  }))
}

// Keep the slider linear in wall time, but skip dead air during playback.
// Give each event a share of the 20 seconds, including the first and last.
function playbackStops(events,from,until) {
  const stops=events.map(e=>1000*(e.time-from)/(until-from))
  return [...stops,1000]
}
function seekForFrame(stops,frame) {
  const i=Math.floor(frame)
  if(i>=stops.length-1)return 1000
  return stops[i]+(stops[i+1]-stops[i])*(frame-i)
}
function frameForSeek(stops,seek) {
  const i=stops.findLastIndex(value=>value<=seek)
  if(i<0)return 0
  if(i===stops.length-1)return i
  return i+(seek-stops[i])/(stops[i+1]-stops[i])
}

const chronological=commits=>[...commits].sort((a,b)=>a.time-b.time)
function createTimeline(){
  let branch,onRefresh
  let repoName,events=[],all=[],until,from,days=1,live=true,running=false,speed=1
  let animation,refresh,active,lastTick,position,customRange=null,version=0,unavailable=false,asOf
  const pad=n=>String(n).padStart(2,'0')
  let stops=[], lastDraw=-Infinity
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const formatter=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
  const stamp=t=>formatter.format(t)
  const clock=t=>pad(new Date(t).getHours())+':'+pad(new Date(t).getMinutes())
  const sample=now=>{
    const candidates=[...files].flatMap(([path,items])=>items.map(person=>({path,person})))
    const rows=[]
    for(let i=0;i<7*24;i++){
      const n=(i*13+Math.floor(i/7))%candidates.length
      if(i%24<5&&i%2===0)continue
      rows.push({...candidates[n],time:now-(168-i)*3600000})
      if(i%4===0)rows.push({...candidates[(n+3)%candidates.length],time:now-(168-i)*3600000+900000})
    }
    const path='services/auth/session.ts'
    rows.push({path,person:people[0],time:now-120000},{path,person:people[1],time:now-30000})
    return rows
  }
  function stop(){
    cancelAnimationFrame(animation)
    running=false
    $('history').removeAttribute('data-playing')
    $('review').querySelector('.current-edit')?.classList.remove('current-edit')
    $('play').textContent='▶'
    $('play').setAttribute('aria-label','Play history')
  }
  function drawTime(){
    const pos=Number($('seek').value)/1000
    const time=from+(until-from)*pos
    const label=stamp(time)
    if($('clock').textContent!==label){
      $('clock').textContent=label
      $('seek').setAttribute('aria-valuetext',label)
    }
    $('histogram').style.setProperty('--pos',(pos*100)+'%')
    return time
  }
  function draw(follow=false,frameIndex=null){
    const time=drawTime()
    const index=frameIndex??events.findLastIndex(e=>e.time<=time+0.01)
    if(index===active&&!follow)return
    active=index
    const e=events[index]
    $('event').replaceChildren()
    if(!e)$('event').textContent=unavailable?'Commit history unavailable.':events.length?'Waiting for the first event…':'No activity in this sample.'
    else if(repoName){
      const link=document.createElement('a')
      link.href='https://github.com/'+repoName+'/commit/'+e.sha
      link.target='_blank'
      link.rel='noopener'
      link.textContent=clock(e.time)+' · '+e.author+' · '+e.sha.slice(0,7)+' '+e.title+' ↗'
      link.title=link.textContent
      $('event').append(link)
    }else{
      const link=document.createElement('button')
      link.textContent=clock(e.time)+' · '+e.person.name+' → '+e.path+' ↗'
      link.onclick=()=>inspect(e.path)
      $('event').append(link)
    }
    if(!repoName){
      showActivity(index,e)
      if(follow&&e){
        select(e.path,e.person)
      }
    }
  }
  function showActivity(index,event){
    const map=$('districts')
    const previous=new Map()
    for(const node of map.querySelectorAll('.face')){
      previous.set(node.dataset.actor,node.getBoundingClientRect())
    }
    const trail=events.slice(Math.max(0,index-5),index+1)
    for(const button of map.children){
      const local=trail.filter(row=>directory(row.path)===button.dataset.folder)
      const unique=new Map()
      for(const {person} of local){
        unique.delete(person.name)
        unique.set(person.name,person)
      }
      button.classList.toggle('here',!!event&&directory(event.path)===button.dataset.folder)
      const pile=button.querySelector('.pile')
      const actors=[...unique.values()].slice(-3)
      pile.innerHTML=actors.map(avatar).join('')
      actors.forEach((v,i)=>pile.children[i].dataset.actor=v.name)
      button.dataset.samplePath=local.at(-1)?.path||button.dataset.first
    }
    if(reduced.matches||(!running&&!live))return
    const node=map.querySelector('.here .face:last-child')
    if(!node||!node.animate)return
    const old=previous.get(node.dataset.actor)
    const next=node.getBoundingClientRect()
    const dx=old?old.left-next.left:0
    const dy=old?old.top-next.top:8
    node.classList.add('moving')
    node.animate([
      {transform:'translate('+dx+'px,'+dy+'px) scale(.8)',opacity:.55},
      {transform:'translate(0,-3px) scale(1.12)',opacity:1,offset:.8},
      {transform:'none',opacity:1}
    ],{duration:running?Math.max(200,Math.min(450,14000/(events.length*speed))):480,easing:'ease-out'})
  }
  function inspect(path){
    pause()
    onlyRisk=false
    select(path)
    $('review').scrollIntoView({block:'nearest'})
  }
  function controls(){
    $('live').setAttribute('aria-pressed',live)
    $('day').setAttribute('aria-pressed',!live&&!customRange&&days===1)
    $('week').setAttribute('aria-pressed',!live&&!customRange&&days===7)
    $('custom').setAttribute('aria-pressed',!!customRange)
    $('fresh').textContent=repoName?
      (unavailable?'Last update failed · ':'')+(asOf?'As of '+clock(asOf)+' · ':'')+
      (live?'Commits every 5 min':'Commit replay')+' · '+events.length+(all.length===100?' (100-commit limit)':''):
      (live?'Simulated live · 5s':(customRange?'Custom demo':'Demo replay')+' · '+events.length+' events')
  }
  function range(){
    from=customRange?.start??until-days*DAY_MS
    events=customRange?all.filter(e=>e.time>=from&&e.time<=until):historyWindow(all,until,days)
    stops=playbackStops(events,from,until)
    const bins=activityBars(events,from,until)
    const peak=Math.max(...bins,1)
    $('histogram').innerHTML=bins.map(n=>'<i style="height:'+(n?20+n/peak*80:6)+'%"></i>').join('')
    $('play').disabled=$('seek').disabled=!events.length
    active=null
    controls()
    draw()
  }
  function pause(){
    live=false
    stop()
    controls()
  }
  function tick(now){
    if(!running)return
    position+=(now-lastTick)*speed*events.length/20000
    lastTick=now
    const finished=position>=events.length
    $('seek').value=seekForFrame(stops,position)
    // Keep fast week replays readable instead of flashing a new patch each frame.
    const index=Math.min(events.length-1,Math.floor(position))
    if(finished||(index!==active&&now-lastDraw>=260)){
      draw(true,index)
      lastDraw=now
    }else{
      drawTime()
    }
    if(finished){stop();return}
    animation=requestAnimationFrame(tick)
  }
  function play(){
    if(!events.length)return
    if(running){pause();return}
    live=false
    running=true
    controls()
    const restart=Number($('seek').value)===1000||Number($('seek').value)===0
    $('play').textContent='Ⅱ'
    $('play').setAttribute('aria-label','Pause history')
    $('history').setAttribute('data-playing','')
    position=restart?0:frameForSeek(stops,Number($('seek').value))
    lastDraw=lastTick=performance.now()
    $('seek').value=seekForFrame(stops,position)
    draw(true,Math.floor(position))
    animation=requestAnimationFrame(tick)
  }
  function replay(n,custom=null){
    pause()
    customRange=custom
    until=custom?.end??(asOf||Date.now())
    days=n
    $('seek').value=0
    range()
    play()
  }
  async function update(){
    if(!live||document.hidden)return
    if(!repoName){
      const paths=[...files.keys()]
      const path=paths[Math.floor(Math.random()*paths.length)]
      until=Date.now()
      all=all.filter(e=>e.time>until-7*DAY_MS).slice(-200)
      all.push({path,person:files.get(path)[0],time:until})
    }else{
      const request=++version
      try{
        const data=await recentCommits(repoName,AbortSignal.timeout(20000),branch)
        if(request!==version||!live)return
        all=chronological(data)
        onRefresh(data)
        until=asOf=Date.now()
        unavailable=false
      }catch{
        if(request!==version||!live)return
        unavailable=true
      }
    }
    range()
  }
  function reset(name,commits,ref,refreshList){
    branch=ref
    onRefresh=refreshList
    stop()
    version++
    clearInterval(refresh)
    repoName=name
    customRange=null
    days=speed=1
    $('speed').textContent='1×'
    live=true
    until=Date.now()
    asOf=name&&commits?until:null
    unavailable=!commits
    all=name?chronological(commits||[]):sample(until)
    $('seek').value=1000
    $('districts').replaceChildren()
    $('districts').hidden=!!name
    if(!name){
      const folders=new Map([...files.keys()].map(path=>[directory(path),path]))
      for(const [folder,path] of folders){
        const button=document.createElement('button')
        button.dataset.folder=folder
        button.dataset.first=path
        button.innerHTML='<span>'+html(folder.slice(0,-1))+'</span><span class="pile"></span>'
        button.onclick=()=>inspect(button.dataset.samplePath)
        $('districts').append(button)
      }
    }
    range()
    refresh=setInterval(update,name?300000:5000)
  }
  $('play').onclick=play
  $('day').onclick=()=>replay(1)
  $('week').onclick=()=>replay(7)
  $('watchDay').onclick=()=>{$('history').scrollIntoView();replay(1)}
  $('seek').oninput=()=>{pause();draw(true)}
  $('live').onclick=()=>{
    stop()
    customRange=null
    until=asOf||Date.now()
    days=1
    live=true
    $('seek').value=1000
    range()
    if(repoName&&(!asOf||Date.now()-asOf>=300000))update()
  }
  $('speed').onclick=()=>{
    speed=speed===4?1:speed*2
    $('speed').textContent=speed+'×'
  }
  const localDate=t=>{
    const d=new Date(t)
    return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())
  }
  $('custom').onclick=()=>{
    if(running)pause()
    $('dates').hidden=!!repoName
    if(!repoName){
      for(const field of [$('startDate'),$('endDate')]){
        field.min=localDate(all[0].time)
        field.max=localDate(Date.now())
      }
      $('startDate').value=localDate(Date.now()-3*DAY_MS)
      $('endDate').value=localDate(Date.now()-DAY_MS)
      $('endDate').setCustomValidity('')
    }
    $('paid').showModal()
  }
  $('dates').oninput=()=>$('endDate').setCustomValidity('')
  $('dates').onsubmit=e=>{
    e.preventDefault()
    if(repoName)return
    const start=new Date($('startDate').value+'T00:00:00').getTime()
    const end=Math.min(Date.now(),new Date($('endDate').value+'T23:59:59.999').getTime())
    if(!(start<end)){
      $('endDate').setCustomValidity('Choose an end date on or after the start date.')
      $('endDate').reportValidity()
      return
    }
    $('paid').close()
    replay(1,{start,end})
  }
  $('paid').querySelector('.close').onclick=()=>$('paid').close()
  document.addEventListener('visibilitychange',()=>{
    if(running){
      cancelAnimationFrame(animation)
      if(!document.hidden){lastTick=performance.now();animation=requestAnimationFrame(tick)}
    }
    if(!document.hidden&&live&&repoName&&(!asOf||Date.now()-asOf>=300000))update()
  })
  return {reset,pauseReplay:()=>{if(running)pause()}}
}
if(typeof module!=='undefined')module.exports={historyWindow,activityBars,playbackStops,seekForFrame,frameForSeek}
