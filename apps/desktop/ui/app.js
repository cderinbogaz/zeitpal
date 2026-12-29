const el=id=>document.getElementById(id)
async function update(action=''){
 try{
 const s=await window.__TAURI__.core.invoke('control',{action})
 const active=['running','paused'].includes(s.state)
 const next=!s.ready?'login':!active?'start':s.state==='running'?'pause':'resume'
 el('status').textContent=s.failed?'Halted':!s.ready?'Sign in':s.state==='running'?'● Recording':s.state==='paused'?'Paused':'Stopped'
 el('status').classList.toggle('live',s.state==='running')
 el('files').hidden=!s.files||!active
 el('files').textContent=s.accessibility?'Project tracking requested. To share design filenames, enable ZeitPal in macOS Accessibility. App time still works.':'Project tracking on · Admins can see filenames from supported design apps while recording.'
 el('permission').hidden=!active||!s.accessibility
 el('timer').hidden=!s.ready
 el('splash').hidden=s.ready
 el('label').textContent=s.organization||'Session time'
 const sec=Math.floor(s.elapsed/1000)
 document.querySelector('h1').textContent=[Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(x=>String(x).padStart(2,'0')).join(':')
 el('primary').textContent={login:'Sign in & start tracking',start:'▶  Play',pause:'Pause',resume:'▶  Resume'}[next]
 el('primary').disabled=s.failed||s.busy||(!active&&s.pending>0)
 el('primary').onclick=()=>update(next)
 el('stop').hidden=!active
 el('disconnect').hidden=!s.ready||active||s.pending>0||s.busy
 el('message').textContent=s.message||(s.pending?'Syncing saved time…':s.busy?'Connecting…':s.ready?s.state==='stopped'?'Session synced':'Connected · syncs every 10 seconds':'Use your ZeitPal account in the browser.')
 }catch{el('message').textContent='Could not reach the desktop service.'}
}
for(const id of ['permission','web','stop','disconnect','hide'])el(id).onclick=()=>update(id)
update()
setInterval(()=>update(),1000)
