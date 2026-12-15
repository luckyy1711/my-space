/* TRAINING LOG — local-first workout tracker */
(() => {
'use strict';
const $=s=>document.querySelector(s), app=$('#app'), STORE='myspace.workout.v1';
const DAYS=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'], FULL=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
let prefs={unit:'kg',sound:true,theme:'dark'}, db={version:1,sessions:[],draft:null,skips:[]}, page='home', selectedDay=null, timer={left:0,total:0,running:false,interval:null}, toastTimer;
const todayISO=()=>{const d=new Date();return localDate(d)};
function localDate(d){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
function dateObj(s){const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)}
function dayIndex(d=new Date()){return (d.getDay()+6)%7}
function esc(s){return String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')}
function load(){try{const x=JSON.parse(localStorage.getItem(STORE)||'null');if(x&&x.version===1&&Array.isArray(x.sessions)){db={...db,...x};}}catch(e){console.warn('Workout data could not be read; using a safe empty store.',e)}try{const p=JSON.parse(localStorage.getItem(STORE+'.prefs')||'null');if(p)prefs={...prefs,...p}}catch{}}
function save(){localStorage.setItem(STORE,JSON.stringify(db))}
function savePrefs(){localStorage.setItem(STORE+'.prefs',JSON.stringify(prefs))}
function workoutFor(date=todayISO()){return SCHEDULE[dayIndex(dateObj(date))]}
function plannedSets(name){return name==='REST DAY'?0:WORKOUTS[name].exercises.reduce((n,e)=>n+e[1],0)}
function sessionsOn(date){return db.sessions.filter(s=>s.date===date)}
function completedDates(){return new Set(db.sessions.filter(s=>s.status==='completed').map(s=>s.date))}
function pct(a,b){return b?Math.round(a/b*100):0}
function fmtDuration(sec){const m=Math.floor(sec/60),s=sec%60;return m+'m '+String(s).padStart(2,'0')+'s'}
function fmtClock(sec){sec=Math.max(0,Math.floor(sec||0));const h=Math.floor(sec/3600),m=Math.floor((sec%3600)/60),s=sec%60;return [h,m,s].map(n=>String(n).padStart(2,'0')).join(':')}function fmtTimerClock(sec){sec=Math.max(0,Math.floor(sec||0));return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0')}
let sessionClockInterval=null;
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),2200)}
function unitValue(v){return v===''||v==null?'':Number(v)}
function setPage(p){page=p;document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.page===p));render()}
function head(kicker,title,sub,action=''){return '<div class="page-head"><div><div class="eyebrow">'+kicker+'</div><h1 class="page-title">'+title+'</h1>'+(sub?'<p class="sub">'+sub+'</p>':'')+'</div>'+action+'</div>'}
function stat(label,value,note=''){return '<div class="stat"><span class="stat-label">'+label+'</span><div class="stat-value">'+value+'</div><div class="stat-note">'+note+'</div></div>'}
function weekStart(d){const x=new Date(d);x.setDate(x.getDate()-dayIndex(x));x.setHours(0,0,0,0);return x}
function weeklyPct(date=todayISO()){const start=weekStart(dateObj(date)),done=completedDates();let eligible=0,complete=0;for(let i=0;i<7;i++){const d=new Date(start);d.setDate(d.getDate()+i);const iso=localDate(d);if(d<=dateObj(date)&&SCHEDULE[i]!=='REST DAY'){eligible++;if(done.has(iso))complete++}}return pct(complete,eligible)}
function monthlyPct(){const d=dateObj(todayISO()),done=completedDates();let eligible=0,complete=0;for(let day=1;day<=d.getDate();day++){const x=new Date(d.getFullYear(),d.getMonth(),day),iso=localDate(x);if(SCHEDULE[dayIndex(x)]!=='REST DAY'){eligible++;if(done.has(iso))complete++}}return pct(complete,eligible)}
function streak(){const done=completedDates();let d=dateObj(todayISO()),n=0;if(!done.has(todayISO()))d.setDate(d.getDate()-1);while(true){if(SCHEDULE[dayIndex(d)]==='REST DAY'){d.setDate(d.getDate()-1);continue}if(done.has(localDate(d))){n++;d.setDate(d.getDate()-1)}else break}return n}
function longestStreak(){const done=completedDates(),dates=[...done].sort();let best=0,run=0,prev=null;for(const iso of dates){const d=dateObj(iso);if(SCHEDULE[dayIndex(d)]==='REST DAY')continue;if(prev){let x=new Date(prev);x.setDate(x.getDate()+1);while(x<d&&SCHEDULE[dayIndex(x)]==='REST DAY')x.setDate(x.getDate()+1);run=localDate(x)===iso?run+1:1}else run=1;best=Math.max(best,run);prev=d}return best}
function lastSession(){return [...db.sessions].filter(s=>s.status==='completed').sort((a,b)=>b.finishedAt-a.finishedAt)[0]}
function previousPerformance(exercise){const sessions=[...db.sessions].filter(s=>s.status==='completed').sort((a,b)=>b.finishedAt-a.finishedAt);for(const s of sessions){const e=s.exercises.find(x=>x.name===exercise);if(e){const set=e.sets.filter(x=>x.done).slice(-1)[0];if(set)return (set.weight||'—')+' '+prefs.unit+' × '+(set.reps||'—')+' reps · '+s.date}}return 'No previous log'}
function dayStatus(iso){if(SCHEDULE[dayIndex(dateObj(iso))]==='REST DAY')return 'rest';if(completedDates().has(iso))return 'done';if(iso<todayISO())return 'missed';return iso===todayISO()?'today':'upcoming'}
function begin(name,date=todayISO(),mode='manual'){if(name==='REST DAY'){selectedDay=date;setPage('home');return}if(db.draft&&db.draft.date===date&&db.draft.name===name){page=db.draft.mode==='guided'?'guided':'session';render();return}db.draft={id:'draft-'+date+'-'+Date.now(),name,date,mode,startedAt:Date.now(),elapsed:0,paused:false,pausedAt:null,notes:'',warmups:{},guided:mode==='guided'?makeGuidedState():null,exercises:WORKOUTS[name].exercises.map(e=>({name:e[0],sets:Array.from({length:e[1]},()=>({weight:'',reps:'',done:false}))})),skipped:[]};save();page=mode==='guided'?'guided':'session';render()}
function draftCounts(d=db.draft){let total=0,done=0;d.exercises.forEach(e=>e.sets.forEach(s=>{total++;if(s.done)done++}));return{total,done}}
function sessionElapsed(d){return Math.max(0,Math.floor((Date.now()-d.startedAt)/1000)-(d.pausedAt?Math.floor((Date.now()-d.pausedAt)/1000):0)+(d.elapsed||0))}
function warmupGroup(name){return name.startsWith('PUSH')?'push':name.startsWith('PULL')?'pull':'legs'}
function renderHome(){const date=todayISO(),name=workoutFor(date),data=WORKOUTS[name],last=lastSession(),active=db.draft&&db.draft.date===date;
const days=Array.from({length:7},(_,i)=>{const d=weekStart(dateObj(date));d.setDate(d.getDate()+i);const iso=localDate(d),st=dayStatus(iso),w=SCHEDULE[i];return '<button class="day '+(iso===date?'current ':'')+(st==='done'?'done':'')+'" data-date="'+iso+'"><span class="day-name">'+DAYS[i]+'</span><span class="day-work">'+(w==='REST DAY'?'REST':w)+'</span><span class="day-mark">'+({done:'✓ DONE',rest:'REST',missed:'MISSED',today:'TODAY',upcoming:'—'}[st])+'</span></button>'}).join('');
let action=active?(db.draft.mode==='guided'?'RESUME GUIDED SESSION':'RESUME WORKOUT'):'START GUIDED WORKOUT';
return head('TUESDAY, 15 DECEMBER 2026','Your training, in focus.','A steady week is built one session at a time.')
.replace('TUESDAY, 15 DECEMBER 2026',FULL[dayIndex(dateObj(date))].toUpperCase()+' · '+dateObj(date).toLocaleDateString(undefined,{day:'numeric',month:'long',year:'numeric'}))+
'<div class="today-card"><div><div class="today-meta">'+(name==='REST DAY'?'RECOVERY / NO SESSION':'TODAY’S SESSION · '+plannedSets(name)+' TOTAL SETS')+'</div><h2>'+(name==='REST DAY'?'REST DAY':name)+'</h2><p>'+(name==='REST DAY'?'Take the day to recover. Your next session is '+SCHEDULE[(dayIndex(dateObj(date))+1)%7]+'.':data.muscles)+'</p></div><div>'+(name==='REST DAY'?'<span class="tag">RECOVER WELL</span>':'<button class="btn" id="startMain">'+action+' ↗</button>')+'</div></div>'+
'<div class="grid stats">'+stat('WEEKLY CONSISTENCY',weeklyPct()+'%','Completed scheduled sessions')+stat('CURRENT STREAK',streak(),'Training days · rest days excluded')+stat('WORKOUTS LOGGED',db.sessions.filter(s=>s.status==='completed').length,'All-time completed')+stat('LONGEST STREAK',longestStreak(),'Training days')+'</div>'+
'<div class="section-row"><span class="section-title">This week</span><span class="tag">MON — SUN</span></div><div class="week">'+days+'</div>'+
'<div class="section-row"><span class="section-title">Last completed workout</span><button class="text-link" data-go="history">VIEW HISTORY →</button></div><div class="panel">'+(last?'<div class="today-meta">'+last.date+'</div><h3 style="margin:8px 0">'+last.name+'</h3><p class="sub">'+last.exercises.length+' exercises · '+last.setsCompleted+' sets · '+fmtDuration(last.duration||0)+'</p>':'<div class="empty-state">No completed workouts yet. Your first session will appear here.</div>')+'</div>'}
function renderWorkouts(){return head('YOUR PROGRAM','The weekly split.','Six sessions. One rest day. Follow the plan or open any workout.')+'<div class="grid work-grid">'+Object.entries(WORKOUTS).map(([n,w])=>'<button class="work-card" data-work="'+n+'"><span class="tag">'+w.exercises.length+' EXERCISES · '+plannedSets(n)+' SETS</span><h3>'+n+'</h3><p>'+w.muscles+'</p><div class="work-foot"><span>'+w.exercises.map(e=>e[1]).join(' + ')+' SETS</span><span>OPEN ↗</span></div></button>').join('')+'</div>'}
function renderSession(){const d=db.draft;if(!d){page='home';return renderHome()}const c=draftCounts(),totalEx=d.exercises.length,doneEx=d.exercises.filter(e=>e.sets.every(s=>s.done)).length;
const warm=[...WARMUPS.general,...WARMUPS[warmupGroup(d.name)]];
return head('SESSION IN PROGRESS',d.name,'Started '+new Date(d.startedAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}))+
'<div class="session-bar"><div class="session-clock-inline"><span>SESSION TIME</span><strong data-session-clock>'+fmtClock(sessionElapsed(d))+'</strong><small data-session-status>'+(d.paused?'PAUSED':'RUNNING')+'</small></div><div><b>'+c.done+' / '+c.total+' SETS</b><div class="progress-track" style="width:170px;margin-top:8px"><div class="progress-fill" style="width:'+pct(c.done,c.total)+'%"></div></div></div><div class="session-actions"><button class="btn-outline" id="pauseSession">'+(d.paused?'RESUME':'PAUSE')+'</button><button class="btn-outline" id="openTimer">REST TIMER</button><button class="btn" id="finishSession">FINISH & SAVE</button></div></div>'+
'<section class="panel warmup"><h3>01 / Warm-up</h3>'+warm.map((w,i)=>'<label class="warm-row"><input type="checkbox" data-warm="'+i+'" '+(d.warmups[i]?'checked':'')+'><span>'+w[0]+'</span><span>'+w[1]+'</span></label>').join('')+'</section>'+
'<div class="section-row"><span class="section-title">02 / Main workout</span><span class="tag">'+doneEx+' / '+totalEx+' EXERCISES</span></div><div class="exercise-list">'+d.exercises.map((e,i)=>{const def=WORKOUTS[d.name].exercises[i],n=e.sets.filter(s=>s.done).length;return '<section class="exercise" data-ex="'+i+'"><div class="exercise-head"><div><h3>'+String(i+1).padStart(2,'0')+' / '+e.name+'</h3><div class="exercise-meta">'+def[1]+' SETS · '+def[2]+' REPS · '+def[3]+' SEC REST</div></div><button class="btn-quiet" data-skip="'+i+'">'+(d.skipped.includes(i)?'SKIPPED':'SKIP')+'</button></div><table class="set-table"><thead><tr><th>SET</th><th>WEIGHT ('+prefs.unit.toUpperCase()+')</th><th>ACTUAL REPS</th><th>DONE</th></tr></thead><tbody>'+e.sets.map((s,j)=>'<tr><td>'+(j+1)+'</td><td><input type="number" min="0" step=".5" inputmode="decimal" data-field="weight" data-ex="'+i+'" data-set="'+j+'" value="'+esc(s.weight)+'" placeholder="—"></td><td><input type="number" min="0" step="1" inputmode="numeric" data-field="reps" data-ex="'+i+'" data-set="'+j+'" value="'+esc(s.reps)+'" placeholder="—"></td><td><input class="set-check" type="checkbox" data-field="done" data-ex="'+i+'" data-set="'+j+'" '+(s.done?'checked':'')+'></td></tr>').join('')+'</tbody></table><div class="exercise-progress"><span>'+n+' / '+e.sets.length+' SETS COMPLETE</span><span>'+pct(n,e.sets.length)+'%</span></div><div class="progress-track"><div class="progress-fill" style="width:'+pct(n,e.sets.length)+'%"></div></div></section>'}).join('')+'</div><div class="section-row"><span class="section-title">03 / Session notes</span></div><textarea id="sessionNotes" class="notes" placeholder="How did the session feel? Any notes for next time...">'+esc(d.notes)+'</textarea><p class="sub">Progress saves automatically on every change. You can leave and resume this session later.</p>'}
function renderHistory(){const sessions=[...db.sessions].sort((a,b)=>b.date.localeCompare(a.date));const now=new Date(),y=now.getFullYear(),m=now.getMonth(),first=new Date(y,m,1),offset=dayIndex(first),daysIn=new Date(y,m+1,0).getDate(),done=new Map(sessions.filter(s=>s.status==='completed').map(s=>[s.date,s.name]));let cells=DAYS.map(x=>'<div class="cal-cell head">'+x+'</div>').join('');for(let i=0;i<offset;i++)cells+='<div class="cal-cell"></div>';for(let d=1;d<=daysIn;d++){const iso=localDate(new Date(y,m,d)),st=dayStatus(iso),nm=done.get(iso);cells+='<div class="cal-cell '+(nm?'done ':st==='missed'?'missed ':'')+(iso===todayISO()?'today':'')+'">'+d+(nm?'<small>'+nm+'</small>':st==='rest'?'<small>REST</small>':st==='missed'?'<small>MISSED</small>':'')+'</div>'}
return head('YOUR RECORD','History & sessions.','Every finished session, exactly as you logged it.')+'<div class="panel"><div class="section-row" style="margin-top:0"><span class="section-title">'+now.toLocaleDateString(undefined,{month:'long',year:'numeric'})+'</span><span class="tag">COMPLETED / REST</span></div><div class="calendar">'+cells+'</div></div><div class="section-row"><span class="section-title">Session log</span><span class="tag">'+sessions.length+' RECORDS</span></div><div class="panel table-wrap">'+(sessions.length?'<table class="data-table"><thead><tr><th>DATE</th><th>WORKOUT</th><th>TIME</th><th>SETS</th><th>VOLUME</th><th></th></tr></thead><tbody>'+sessions.map(s=>'<tr><td>'+s.date+'</td><td>'+s.name+'</td><td>'+fmtDuration(s.duration||0)+'</td><td>'+s.setsCompleted+'</td><td>'+Math.round(s.volume||0)+' '+prefs.unit+'</td><td><button data-session="'+s.id+'">VIEW ↗</button></td></tr>').join('')+'</tbody></table>':'<div class="empty-state">Your history will appear here after your first saved workout.</div>')+'</div>'}
function renderSessionDetail(id){const s=db.sessions.find(x=>x.id===id);if(!s)return toast('Session not found');app.innerHTML=head('SESSION RECORD',s.name,s.date,'<button class="btn-outline" id="backHistory">← BACK</button>')+'<div class="grid stats">'+stat('DURATION',fmtDuration(s.duration||0),'Total session time')+stat('EXERCISES',s.exercises.length,'In this session')+stat('SETS COMPLETED',s.setsCompleted,'Recorded sets')+stat('TRAINING VOLUME',Math.round(s.volume||0)+' '+prefs.unit,'Weight × reps')+'</div><div class="exercise-list">'+s.exercises.map(e=>'<section class="exercise"><h3>'+e.name+'</h3><table class="set-table"><thead><tr><th>SET</th><th>WEIGHT</th><th>REPS</th><th>STATUS</th></tr></thead><tbody>'+e.sets.map((x,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(x.weight||'—')+' '+prefs.unit+'</td><td>'+esc(x.reps||'—')+'</td><td>'+(x.done?'✓ DONE':'—')+'</td></tr>').join('')+'</tbody></table></section>').join('')+'</div><div class="panel" style="margin-top:14px"><span class="tag">NOTES</span><p class="sub">'+esc(s.notes||'No notes recorded.')+'</p></div>';$('#backHistory').onclick=()=>setPage('history')}
function renderProgress(){const done=db.sessions.filter(s=>s.status==='completed'),volume=done.reduce((n,s)=>n+(s.volume||0),0),sets=done.reduce((n,s)=>n+(s.setsCompleted||0),0);let weeks=[];for(let i=5;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i*7);const start=weekStart(d),end=new Date(start);end.setDate(end.getDate()+6);const n=done.filter(s=>dateObj(s.date)>=start&&dateObj(s.date)<=end).length;weeks.push({label:start.toLocaleDateString(undefined,{day:'numeric',month:'short'}),n})}
const names=[...new Set(done.flatMap(s=>s.exercises.map(e=>e.name)))];return head('MEASURE WHAT MATTERS','Progress, not guesses.','Only saved workout records are used in these numbers.')+'<div class="grid stats">'+stat('TOTAL WORKOUTS',done.length,'Completed sessions')+stat('TOTAL SETS',sets,'Completed sets')+stat('TOTAL VOLUME',Math.round(volume)+' '+prefs.unit,'Weight × reps')+stat('MONTHLY CONSISTENCY',monthlyPct()+'%','Scheduled sessions completed')+stat('LONGEST STREAK',longestStreak(),'Training days')+'</div><div class="grid two-col"><div class="panel"><div class="section-title">Weekly consistency</div><p class="sub">Completed workouts per week · last six weeks</p><div class="bars">'+weeks.map(w=>'<div class="bar-col"><div class="bar" style="height:'+Math.max(2,w.n/6*100)+'%"></div><span class="bar-label">'+w.label+'</span><span class="bar-label">'+w.n+'</span></div>').join('')+'</div></div><div class="panel"><div class="section-title">Consistency snapshot</div><div class="setting-row"><div><strong>This week</strong><small>Scheduled training days completed</small></div><b>'+weeklyPct()+'%</b></div><div class="setting-row"><div><strong>Current streak</strong><small>Rest days do not break streaks</small></div><b>'+streak()+'</b></div><div class="setting-row"><div><strong>Monthly sessions</strong><small>Completed this month</small></div><b>'+done.filter(s=>s.date.slice(0,7)===todayISO().slice(0,7)).length+'</b></div></div></div><div class="section-row"><span class="section-title">Exercise performance</span></div><div class="panel">'+(names.length?names.map(n=>{const records=done.flatMap(s=>s.exercises.filter(e=>e.name===n).flatMap(e=>e.sets.filter(x=>x.done).map(x=>({date:s.date,weight:x.weight,reps:x.reps})))).filter(x=>x.weight!==''||x.reps!=='').slice(-12);return '<div class="section-row"><b>'+n+'</b><span class="tag">'+records.length+' SET RECORDS</span></div><div class="table-wrap"><table class="data-table"><thead><tr><th>DATE</th><th>WEIGHT ('+prefs.unit.toUpperCase()+')</th><th>REPS</th></tr></thead><tbody>'+records.map(x=>'<tr><td>'+x.date+'</td><td>'+esc(x.weight||'—')+'</td><td>'+esc(x.reps||'—')+'</td></tr>').join('')+'</tbody></table></div>'}).join(''):'<div class="empty-state">No exercise data yet. Log and finish a workout to see your progress.</div>')+'</div>'}

function makeGuidedState(){
 return {phase:'countdown',nextPhase:'warmup',warmupIndex:0,exerciseIndex:0,setIndex:0,remainingSeconds:5,timerEndsAt:Date.now()+5000,timerRunning:true,stepSeconds:5,afterRest:null,restSeconds:0};
}
function guidedWarmups(d=db.draft){return [...WARMUPS.general,...WARMUPS[warmupGroup(d.name)]]}
function warmupSeconds(description){
 const m=String(description||'').match(/(\d+)\s*sec(?:ond)?s?(?:\s*[×x]\s*(\d+))?/i);
 return m?Number(m[1])*(Number(m[2])||1):0;
}
function guidedRemaining(g=db.draft?.guided){
 if(!g)return 0;
 return g.timerRunning&&g.timerEndsAt?Math.max(0,Math.ceil((g.timerEndsAt-Date.now())/1000)):Math.max(0,g.remainingSeconds||0);
}
function guidedStartTimer(seconds){
 const d=db.draft,g=d.guided;
 g.remainingSeconds=Math.max(1,Math.round(seconds));
 if(d.paused){g.timerEndsAt=null;g.timerRunning=false}
 else{g.timerEndsAt=Date.now()+g.remainingSeconds*1000;g.timerRunning=true}
 save();
}
function guidedStartCountdown(target){
 const g=db.draft.guided;
 g.phase='countdown';g.nextPhase=target;g.stepSeconds=5;g.segmentSeconds=0;
 guidedStartTimer(5);
 if(page==='guided')render();
}
function guidedPrepareNext(){
 const d=db.draft,g=d.guided;
 if(g.warmupIndex<guidedWarmups(d).length){guidedStartCountdown('warmup');return}
 if(g.exerciseIndex<d.exercises.length){guidedStartCountdown('exercise');return}
 g.phase='complete';g.timerRunning=false;g.timerEndsAt=null;g.remainingSeconds=0;save();
 if(page==='guided')render();
}
function guidedEnterTarget(){
 const d=db.draft,g=d.guided;
 if(g.nextPhase==='warmup'){
  const step=guidedWarmups(d)[g.warmupIndex];
  if(!step){g.warmupIndex++;guidedPrepareNext();return}
  const seconds=warmupSeconds(step[1]);
  if(seconds>0){g.phase='timed';g.segmentSeconds=seconds;g.stepSeconds=seconds;guidedStartTimer(seconds)}
  else{g.phase='prompt';g.timerRunning=false;g.timerEndsAt=null;g.remainingSeconds=0;save()}
 }else if(g.nextPhase==='exercise'){
  g.phase='exercise';g.timerRunning=false;g.timerEndsAt=null;g.remainingSeconds=0;save();
 }
 if(page==='guided')render();
}
function guidedAfterRest(){
 const d=db.draft,g=d.guided;
 if(g.afterRest==='nextSet')g.setIndex++;
 else if(g.afterRest==='nextExercise'){g.exerciseIndex++;g.setIndex=0}
 g.afterRest=null;g.restSeconds=0;
 guidedPrepareNext();
}
function guidedTimerFinished(){
 const d=db.draft,g=d?.guided;if(!g)return;
 g.timerRunning=false;g.timerEndsAt=null;g.remainingSeconds=0;
 if(g.phase==='countdown')guidedEnterTarget();
 else if(g.phase==='timed'){d.warmups[g.warmupIndex]=true;g.warmupIndex++;toast('Warm-up complete. Next step.');guidedPrepareNext()}
 else if(g.phase==='rest'){if(prefs.sound)beep();toast('Rest complete. Get ready.');guidedAfterRest()}
 save();
 if(page==='guided')render();
}
function guidedPausePlay(){
 const d=db.draft,g=d?.guided;if(!d||!g)return;
 if(!d.paused){
  if(g.timerRunning){g.remainingSeconds=guidedRemaining(g);g.timerRunning=false;g.timerEndsAt=null}
  d.pausedAt=Date.now();d.paused=true;
 }else{
  if(d.pausedAt){d.startedAt+=Date.now()-d.pausedAt;d.pausedAt=null}
  d.paused=false;
  if(['countdown','timed','rest'].includes(g.phase))guidedStartTimer(Math.max(1,g.remainingSeconds||g.stepSeconds||5));
 }
 save();render();
}
function guidedAdjustTimer(delta){
 const g=db.draft?.guided;if(!g||!['countdown','timed','rest'].includes(g.phase))return;
 const next=Math.max(1,guidedRemaining(g)+delta);
 g.remainingSeconds=next;if(db.draft.paused){g.timerEndsAt=null;g.timerRunning=false}else{g.timerEndsAt=Date.now()+next*1000;g.timerRunning=true}
 save();render();
}
function guidedRestartTimer(){
 const g=db.draft?.guided;if(!g)return;
 let seconds=g.phase==='countdown'?5:g.phase==='timed'?g.segmentSeconds:g.phase==='rest'?g.restSeconds:0;
 if(seconds>0){if(db.draft.pausedAt){db.draft.startedAt+=Date.now()-db.draft.pausedAt;db.draft.pausedAt=null}db.draft.paused=false;g.stepSeconds=seconds;guidedStartTimer(seconds);render()}
}
function guidedSkipStep(){
 const d=db.draft,g=d?.guided;if(!d||!g)return;
 if(g.phase==='countdown'||g.phase==='timed'||g.phase==='prompt'){
  if(g.nextPhase==='warmup'||g.phase==='timed'||g.phase==='prompt')g.warmupIndex++;
  else if(g.nextPhase==='exercise'||g.phase==='exercise')guidedSkipSet();
  guidedPrepareNext();
 }else if(g.phase==='exercise'){guidedSkipSet();guidedPrepareNext()}
 else if(g.phase==='rest'){guidedAfterRest()}
 else if(g.phase==='complete'){finish();return}
 save();if(page==='guided')render();
}
function guidedSkipSet(){
 const d=db.draft,g=d.guided;
 if(g.setIndex+1<d.exercises[g.exerciseIndex].sets.length)g.setIndex++;
 else{g.exerciseIndex++;g.setIndex=0}
}
function guidedCompleteWarmup(){
 const d=db.draft,g=d?.guided;if(!g||g.phase!=='prompt'||d.paused)return;
 d.warmups[g.warmupIndex]=true;g.warmupIndex++;guidedPrepareNext();save();if(page==='guided')render();
}
function guidedCompleteSet(){
 const d=db.draft,g=d?.guided;if(!d||g.phase!=='exercise'||d.paused)return;
 const e=d.exercises[g.exerciseIndex],set=e.sets[g.setIndex],weight=$('#guidedWeight'),reps=$('#guidedReps');
 if(weight)set.weight=weight.value;
 if(reps)set.reps=reps.value;
 set.done=true;
 const def=WORKOUTS[d.name].exercises[g.exerciseIndex];
 const moreSets=g.setIndex+1<e.sets.length,moreExercises=g.exerciseIndex+1<d.exercises.length;
 if(!moreSets&&!moreExercises){g.phase='complete';g.timerRunning=false;g.timerEndsAt=null;g.remainingSeconds=0;save();render();return}
 g.phase='rest';g.afterRest=moreSets?'nextSet':'nextExercise';g.restSeconds=def[3];g.stepSeconds=def[3];
 guidedStartTimer(def[3]);save();render();
}
function tickGuided(){
 const g=db.draft?.guided;
 if(!g||!g.timerRunning||!g.timerEndsAt)return;
 const remain=Math.max(0,Math.ceil((g.timerEndsAt-Date.now())/1000));
 document.querySelectorAll('[data-guided-clock]').forEach(el=>el.textContent=fmtTimerClock(remain));
 if(Date.now()>=g.timerEndsAt){guidedTimerFinished();return}
}
function guidedStepInfo(d,g){
 if(g.phase==='countdown'){
  if(g.nextPhase==='warmup'){const w=guidedWarmups(d)[g.warmupIndex];return {title:w?.[0]||'Warm-up',detail:w?.[1]||'Get ready',kind:'NEXT UP'}}
  const e=d.exercises[g.exerciseIndex];return {title:e?.name||'Workout',detail:e?'Set '+(g.setIndex+1)+' of '+e.sets.length:'Get ready',kind:'NEXT UP'};
 }
 if(g.phase==='timed'){const w=guidedWarmups(d)[g.warmupIndex];return {title:w?.[0]||'Warm-up',detail:w?.[1]||'Timed warm-up',kind:'WARM-UP'}}
 if(g.phase==='prompt'){const w=guidedWarmups(d)[g.warmupIndex];return {title:w?.[0]||'Warm-up',detail:w?.[1]||'Complete the movement',kind:'WARM-UP'}}
 if(g.phase==='exercise'){const e=d.exercises[g.exerciseIndex],def=WORKOUTS[d.name].exercises[g.exerciseIndex];return {title:e?.name||'Exercise',detail:'SET '+(g.setIndex+1)+' OF '+e.sets.length+' · TARGET '+def[2]+' REPS',kind:'WORKOUT'}}
 if(g.phase==='rest'){
  const next=g.afterRest==='nextSet'?d.exercises[g.exerciseIndex]?.name:d.exercises[g.exerciseIndex+1]?.name;
  const nextSet=g.afterRest==='nextSet'?'SET '+(g.setIndex+2):'NEXT EXERCISE';
  return {title:'Recover',detail:'Next: '+(next||'Finish')+(next?' · '+nextSet:''),kind:'REST'};
 }
 return {title:'Session complete',detail:'You have reached the end of this workout.',kind:'COMPLETE'};
}
function renderGuidedPage(){
 const d=db.draft;
 if(!d){
  const today=workoutFor(),last=lastSession();
  return head('STEP-BY-STEP TRAINING','Guided workout.','Your workout runs itself: warm-up countdowns, set prompts and automatic rest timers.')+
   '<div class="guided-empty panel"><div class="today-meta">TODAY’S PLAN</div><h2>'+(today==='REST DAY'?'REST DAY':today)+'</h2><p class="sub">'+(today==='REST DAY'?'Today is your recovery day. Choose any session below when you are ready.':WORKOUTS[today].muscles)+'</p>'+(today==='REST DAY'?'':'<button class="btn" data-guided-start="'+today+'">START GUIDED '+today+' ↗</button>')+'</div>'+
   '<div class="section-row"><span class="section-title">Choose a workout</span><span class="tag">6 ROUTINES</span></div><div class="grid work-grid">'+Object.entries(WORKOUTS).map(([n,w])=>'<button class="work-card" data-guided-start="'+n+'"><span class="tag">'+w.exercises.length+' EXERCISES · '+plannedSets(n)+' SETS</span><h3>'+n+'</h3><p>'+w.muscles+'</p><div class="work-foot"><span>GUIDED MODE</span><span>START ↗</span></div></button>').join('')+'</div>'+
   (last?'<p class="sub">Last session: '+last.name+' · '+last.date+'</p>':'');
 }
 if(d.mode!=='guided'||!d.guided){
  return head('GUIDED PLAYER','A workout is already open.','There is a manual session in progress. Continue it or finish it before starting a guided session.')+
   '<div class="guided-empty panel"><div class="today-meta">ACTIVE SESSION</div><h2>'+esc(d.name)+'</h2><button class="btn" id="goToWorkout">RETURN TO WORKOUT ↗</button></div>';
 }
 const g=d.guided,info=guidedStepInfo(d,g),c=draftCounts(),remaining=guidedRemaining(g);
 const timerPhase=['countdown','timed','rest'].includes(g.phase);
 let main='';
 if(g.phase==='exercise'){
  const e=d.exercises[g.exerciseIndex],set=e.sets[g.setIndex];
  main='<div class="guided-set-fields"><label>WEIGHT ('+prefs.unit.toUpperCase()+')<input id="guidedWeight" type="number" min="0" step=".5" placeholder="Enter weight" value="'+esc(set.weight)+'"></label><label>ACTUAL REPS<input id="guidedReps" type="number" min="0" step="1" placeholder="'+esc(WORKOUTS[d.name].exercises[g.exerciseIndex][2])+'" value="'+esc(set.reps)+'"></label></div><button class="btn guided-primary-action" id="guidedSetDone">SET COMPLETE · START REST ↗</button><div class="guided-controls guided-secondary-controls"><button class="btn-outline" id="guidedPause">'+(d.paused?'RESUME SESSION':'PAUSE SESSION')+'</button><button class="btn-quiet" id="guidedSkip">SKIP THIS SET →</button></div>';
 }else if(g.phase==='prompt'){
  main='<div class="guided-instruction">Complete '+esc(info.detail)+' at a controlled pace, then continue.</div><button class="btn guided-primary-action" id="guidedWarmDone">WARM-UP COMPLETE ↗</button><div class="guided-controls guided-secondary-controls"><button class="btn-outline" id="guidedPause">'+(d.paused?'RESUME SESSION':'PAUSE SESSION')+'</button><button class="btn-quiet" id="guidedSkip">SKIP STEP →</button></div>';
 }else if(g.phase==='complete'){
  main='<div class="guided-complete"><div class="today-meta">THAT’S THE SESSION</div><h2>Workout complete.</h2><p>'+c.done+' of '+c.total+' planned sets recorded. Your duration and set data will be saved to History.</p><button class="btn" id="guidedFinish">FINISH & SAVE WORKOUT ↗</button></div>';
 }else{
  main='<div class="guided-instruction">'+(g.phase==='countdown'?'Get into position. The next activity starts automatically.':g.phase==='rest'?'Rest now. Your next set or exercise is shown above.':'Keep moving until the timer reaches zero.')+'</div><div class="guided-controls"><button class="btn-outline" id="guidedPause">'+(d.paused?'RESUME':'PAUSE')+'</button><button class="btn-outline" id="guidedMinus">−15 SEC</button><button class="btn-outline" id="guidedPlus">+15 SEC</button><button class="btn-outline" id="guidedRestart">RESTART</button><button class="btn-quiet" id="guidedSkip">SKIP STEP →</button></div>';
 }
 const clock=timerPhase?fmtTimerClock(remaining):'—';
 return head('GUIDED PLAYER · '+esc(d.name),'Follow the next step.','Workout time <span data-session-clock>'+fmtClock(sessionElapsed(d))+'</span> · <span data-session-status>'+(d.paused?'PAUSED':'RUNNING')+'</span> · '+c.done+'/'+c.total+' sets logged')+
  '<div class="guided-player panel"><div class="guided-player-head"><span class="tag">'+info.kind+'</span><span class="guided-progress">'+(g.phase==='complete'?'100%':Math.round((g.warmupIndex+g.exerciseIndex)/Math.max(1,guidedWarmups(d).length+d.exercises.length)*100)+'%')+'</span></div><div class="guided-progress-track"><span style="width:'+(g.phase==='complete'?100:Math.round((g.warmupIndex+g.exerciseIndex)/Math.max(1,guidedWarmups(d).length+d.exercises.length)*100))+'%"></span></div><div class="guided-step-copy"><div class="guided-kicker">'+(g.phase==='countdown'?'STARTING IN':g.phase==='rest'?'REST TIMER':g.phase==='timed'?'MOVE UNTIL ZERO':g.phase==='exercise'?'YOUR NEXT SET':g.phase==='prompt'?'REP-BASED WARM-UP':'SESSION STATUS')+'</div><h2>'+esc(info.title)+'</h2><p>'+esc(info.detail)+'</p></div>'+(timerPhase?'<div class="guided-clock" data-guided-clock>'+clock+'</div>':'<div class="guided-no-clock">'+(g.phase==='exercise'?'READY FOR YOUR SET':'NO TIMER · COMPLETE WHEN READY')+'</div>')+main+'</div>'+
  '<div class="guided-footer"><span><i class="live-dot"></i> AUTO-SAVING · '+esc(d.name)+'</span><button class="text-link" id="guidedAbandon">END SESSION</button></div>';
}
function guidedAbandon(){
 if(!db.draft)return;
 if(confirm('End and discard this unfinished guided workout?')){db.draft=null;save();page='guided';render();toast('Guided session discarded')}
}

function renderTimerPage(){
 const d=db.draft;
 if(!d){
  const todayWorkout=workoutFor();
  const last=lastSession();
  return head('AUTOMATIC SESSION CLOCK','No active workout.','Start a workout and this clock will begin automatically. It keeps its time if you switch menus or refresh the page.')+
   '<div class="panel timer-empty"><div class="timer-empty-mark">◴</div><div class="today-meta">READY WHEN YOU ARE</div><h2>Nothing running right now.</h2><p class="sub">'+(todayWorkout==='REST DAY'?'Today is a planned rest day. Your next workout will start its clock when you begin it.':'Your scheduled session is '+todayWorkout+'. Start it whenever you are ready.')+'</p>'+(todayWorkout==='REST DAY'?'':'<button class="btn" id="startTimerWorkout">START '+todayWorkout+' ↗</button>')+(last?'<p class="timer-last">LAST SESSION · '+last.name+' · '+fmtDuration(last.duration||0)+'</p>':'')+'</div>';
 }
 const c=draftCounts(),doneEx=d.exercises.filter(e=>e.sets.every(s=>s.done)).length;
 return head('AUTOMATIC SESSION CLOCK','Stay in the workout.','The clock started with your session. No stopwatch tapping or manual time entry needed.')+
  '<div class="timer-page-grid"><section class="panel timer-page-panel"><div class="timer-page-top"><div><div class="today-meta">CURRENT SESSION</div><h2>'+esc(d.name)+'</h2><p class="sub">Started '+new Date(d.startedAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+'</p></div><span class="clock-state '+(d.paused?'paused':'running')+'" data-session-status>'+(d.paused?'PAUSED':'RUNNING')+'</span></div><div class="session-clock-large" data-session-clock>'+fmtClock(sessionElapsed(d))+'</div><div class="timer-clock-caption">ELAPSED WORKOUT TIME</div><div class="timer-completion"><div><strong>'+c.done+' / '+c.total+'</strong><span>SETS COMPLETED</span></div><div><strong>'+doneEx+' / '+d.exercises.length+'</strong><span>EXERCISES FINISHED</span></div></div><div class="progress-track"><div class="progress-fill" style="width:'+pct(c.done,c.total)+'%"></div></div><div class="timer-page-actions"><button class="btn-outline" id="timerPauseSession">'+(d.paused?'RESUME CLOCK':'PAUSE CLOCK')+'</button><button class="btn-outline" id="goToWorkout">RETURN TO WORKOUT ↗</button><button class="btn" id="finishFromTimer">FINISH & SAVE</button></div></section><aside class="panel timer-how"><div class="today-meta">AUTOMATIC TRACKING</div><h3>Nothing to manage.</h3><p>The clock starts when you start a workout. It keeps counting while you use other menus, switch browser tabs, or refresh this page.</p><p>Pause the session whenever you take a longer break. Your final workout duration is saved to History when you finish.</p><div class="timer-how-foot"><span class="live-dot"></span> TIME IS TRACKED LOCALLY ON THIS DEVICE</div></aside></div>';
}
function renderSettings(){return head('PREFERENCES','Your data. Your rules.','Everything is stored in this browser on this device.')+'<div class="panel"><div class="setting-row"><div><strong>Weight unit</strong><small>Used for set inputs and reports</small></div><select id="unit"><option value="kg" '+(prefs.unit==='kg'?'selected':'')+'>Kilograms (kg)</option><option value="lb" '+(prefs.unit==='lb'?'selected':'')+'>Pounds (lb)</option></select></div><div class="setting-row"><div><strong>Theme</strong><small>Choose your console appearance</small></div><select id="theme"><option value="dark" '+(prefs.theme==='dark'?'selected':'')+'>Dark</option><option value="light" '+(prefs.theme==='light'?'selected':'')+'>Light</option></select></div><div class="setting-row"><div><strong>Timer sound</strong><small>Play a short tone when rest ends</small></div><input id="sound" type="checkbox" '+(prefs.sound?'checked':'')+'></div><div class="setting-row"><div><strong>Export backup</strong><small>Download all sessions and preferences as JSON</small></div><button class="btn-outline" id="export">EXPORT JSON ↓</button></div><div class="setting-row"><div><strong>Import backup</strong><small>Validate a JSON backup before replacing local data</small></div><label class="btn-outline">IMPORT JSON ↑<input id="import" type="file" accept="application/json,.json" hidden></label></div><div class="setting-row"><div><strong>Reset unfinished workout</strong><small>Discard the current in-progress session</small></div><button class="btn-outline" id="resetDraft">RESET SESSION</button></div><div class="setting-row"><div><strong>Clear all workout data</strong><small>Removes saved sessions and active workout</small></div><button class="btn-outline" id="clearData">CLEAR DATA</button></div></div><p class="sub" style="margin-top:14px">Storage key: <code>'+STORE+'</code> · Schema v1 · No network sync.</p>'}
function applyTheme(){document.body.classList.toggle('light',prefs.theme==='light')}
function render(){const date=todayISO();$('#todayLabel').textContent=dateObj(date).toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short'}).toUpperCase();if(page==='session'){app.innerHTML=renderSession();return}if(page==='home')app.innerHTML=renderHome();if(page==='workouts')app.innerHTML=renderWorkouts();if(page==='history')app.innerHTML=renderHistory();if(page==='progress')app.innerHTML=renderProgress();if(page==='settings')app.innerHTML=renderSettings();if(page==='timer')app.innerHTML=renderTimerPage();if(page==='guided')app.innerHTML=renderGuidedPage()}
function toggleSessionPause(){
 const d=db.draft;if(!d)return;
 if(d.pausedAt){d.startedAt+=Date.now()-d.pausedAt;d.pausedAt=null;d.paused=false}
 else{d.pausedAt=Date.now();d.paused=true}
 save();render();
}
function updateSessionClock(){
 const d=db.draft;
 document.querySelectorAll('[data-session-clock]').forEach(el=>{el.textContent=d?fmtClock(sessionElapsed(d)):'00:00:00'});
 document.querySelectorAll('[data-session-status]').forEach(el=>{if(d){el.textContent=d.paused?'PAUSED':'RUNNING';el.classList.toggle('paused',!!d.paused);el.classList.toggle('running',!d.paused)}});
}
function startSessionClock(){
 if(sessionClockInterval)clearInterval(sessionClockInterval);
 updateSessionClock();
 sessionClockInterval=setInterval(updateSessionClock,1000);
}
function finish(){const d=db.draft;if(!d)return;const c=draftCounts();if(!c.done){if(!confirm('No sets are marked complete. Save this workout as an incomplete session?'))return}const duration=sessionElapsed(d),volume=d.exercises.reduce((sum,e)=>sum+e.sets.reduce((n,s)=>n+(s.done&&s.weight!==''&&s.reps!==''?Number(s.weight)*Number(s.reps):0),0),0);const rec={...d,id:'session-'+Date.now(),status:c.done===c.total?'completed':'incomplete',finishedAt:Date.now(),duration,setsCompleted:c.done,volume,exercises:d.exercises.map(e=>({name:e.name,sets:e.sets.map(s=>({...s}))}))};db.sessions=db.sessions.filter(s=>!(s.date===rec.date&&s.name===rec.name&&s.status==='completed'));db.sessions.push(rec);db.draft=null;save();page='history';render();toast(rec.status==='completed'?'Workout saved. Nice work.':'Incomplete session saved to history.')}
function updateSet(el){const d=db.draft;if(!d)return;const e=Number(el.dataset.ex),s=Number(el.dataset.set),field=el.dataset.field;const set=d.exercises[e].sets[s];if(field==='done'){const was=set.done;set.done=el.checked;if(!was&&set.done){const rest=WORKOUTS[d.name].exercises[e][3];startTimer(rest,d.exercises[e].name);toggleTimer()}}else set[field]=el.value;save();const pos=el.closest('.exercise');if(pos){const count=d.exercises[e].sets.filter(x=>x.done).length;pos.querySelector('.exercise-progress').innerHTML='<span>'+count+' / '+d.exercises[e].sets.length+' SETS COMPLETE</span><span>'+pct(count,d.exercises[e].sets.length)+'%</span>';pos.querySelector('.progress-fill').style.width=pct(count,d.exercises[e].sets.length)+'%'}const c=draftCounts();$('.session-bar b').textContent=c.done+' / '+c.total+' SETS';$('.session-bar .progress-fill').style.width=pct(c.done,c.total)+'%'}
function startTimer(seconds,exercise){timer.left=seconds;timer.total=seconds;timer.running=false;$('#timerExercise').textContent=exercise||'REST';$('#timerDock').classList.remove('hidden');updateTimer();if(exercise)toast('Rest timer set · '+seconds+' sec')}
function updateTimer(){const m=Math.floor(timer.left/60),s=timer.left%60;$('#timerDisplay').textContent=String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');$('#timerToggle').textContent=timer.running?'Pause':'Start'}
function toggleTimer(){if(timer.running){clearInterval(timer.interval);timer.running=false}else{if(timer.left<=0)timer.left=timer.total||90;timer.running=true;timer.interval=setInterval(()=>{timer.left--;updateTimer();if(timer.left<=0){clearInterval(timer.interval);timer.running=false;updateTimer();toast('Rest complete — next set.');if(prefs.sound)beep()}},1000)}updateTimer()}
function beep(){try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;const c=new C(),o=c.createOscillator(),g=c.createGain();o.connect(g);g.connect(c.destination);o.frequency.value=660;g.gain.value=.08;o.start();o.stop(c.currentTime+.22)}catch{}}
function exportData(){const payload={app:'MY SPACE WORKOUT TRACKER',version:1,exportedAt:new Date().toISOString(),data:db,prefs};const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='workout-backup-'+todayISO()+'.json';a.click();URL.revokeObjectURL(url);toast('Backup exported')}
function importData(file){const r=new FileReader();r.onload=()=>{try{const x=JSON.parse(r.result);const candidate=x.data||x;if(x.version!==1||candidate.version!==1||!Array.isArray(candidate.sessions))throw Error('Unsupported backup format');if(!confirm('Replace current workout data with '+candidate.sessions.length+' imported session(s)?'))return;db={version:1,sessions:candidate.sessions,draft:candidate.draft||null,skips:candidate.skips||[]};if(x.prefs)prefs={...prefs,...x.prefs};save();savePrefs();render();toast('Backup imported')}catch(e){alert('Import failed: '+e.message)}};r.readAsText(file)}
document.addEventListener('click',e=>{const nav=e.target.closest('[data-page]');if(nav){setPage(nav.dataset.page);return}const guidedStart=e.target.closest('[data-guided-start]');if(guidedStart){begin(guidedStart.dataset.guidedStart,todayISO(),'guided');return}const go=e.target.closest('[data-go]');if(go){setPage(go.dataset.go);return}const day=e.target.closest('[data-date]');if(day){const date=day.dataset.date;selectedDay=date;const name=workoutFor(date);if(name==='REST DAY'){toast('REST DAY · Recovery is part of the plan.');return}if(confirm(name+' · '+date+'\nOpen this scheduled workout?'))begin(name,date,'guided');return}const work=e.target.closest('[data-work]');if(work){begin(work.dataset.work);return}if(e.target.closest('#startToday')||e.target.closest('#startMain')){begin(workoutFor(),todayISO(),'guided');return}const skip=e.target.closest('[data-skip]');if(skip){const i=Number(skip.dataset.skip),d=db.draft;if(d.skipped.includes(i))d.skipped=d.skipped.filter(x=>x!==i);else d.skipped.push(i);save();render();return}const sess=e.target.closest('[data-session]');if(sess){renderSessionDetail(sess.dataset.session);return}if(e.target.closest('#finishSession'))finish();if(e.target.closest('#pauseSession')||e.target.closest('#timerPauseSession'))toggleSessionPause();if(e.target.closest('#goToWorkout')){setPage('session');return}if(e.target.closest('#finishFromTimer')){finish();return}if(e.target.closest('#guidedPause'))guidedPausePlay();if(e.target.closest('#guidedMinus'))guidedAdjustTimer(-15);if(e.target.closest('#guidedPlus'))guidedAdjustTimer(15);if(e.target.closest('#guidedRestart'))guidedRestartTimer();if(e.target.closest('#guidedSkip'))guidedSkipStep();if(e.target.closest('#guidedWarmDone'))guidedCompleteWarmup();if(e.target.closest('#guidedSetDone'))guidedCompleteSet();if(e.target.closest('#guidedFinish'))finish();if(e.target.closest('#guidedAbandon'))guidedAbandon();if(e.target.closest('#startTimerWorkout')){begin(workoutFor());return}if(e.target.closest('#openTimer')||e.target.closest('#quickTimer')){startTimer(90,'MANUAL REST')}if(e.target.closest('#timerToggle'))toggleTimer();if(e.target.closest('#timerMinus')){timer.left=Math.max(0,timer.left-15);timer.total=Math.max(0,timer.total-15);updateTimer()}if(e.target.closest('#timerPlus')){timer.left+=15;timer.total+=15;updateTimer()}if(e.target.closest('#timerSkip')){timer.left=0;timer.running=false;clearInterval(timer.interval);updateTimer()}if(e.target.closest('#timerClose')){$('#timerDock').classList.add('hidden');clearInterval(timer.interval);timer.running=false}});
document.addEventListener('input',e=>{if(e.target.matches('[data-field]'))updateSet(e.target);if(e.target.matches('#guidedWeight,#guidedReps')&&db.draft?.guided){const g=db.draft.guided,set=db.draft.exercises[g.exerciseIndex]?.sets[g.setIndex];if(set){set[e.target.id==='guidedWeight'?'weight':'reps']=e.target.value;save()}}if(e.target.id==='sessionNotes'&&db.draft){db.draft.notes=e.target.value;save()}});
document.addEventListener('change',e=>{if(e.target.matches('[data-warm]')&&db.draft){db.draft.warmups[e.target.dataset.warm]=e.target.checked;save()}if(e.target.id==='unit'){prefs.unit=e.target.value;savePrefs();render()}if(e.target.id==='theme'){prefs.theme=e.target.value;savePrefs();applyTheme();render()}if(e.target.id==='sound'){prefs.sound=e.target.checked;savePrefs()}if(e.target.id==='import'&&e.target.files[0])importData(e.target.files[0]);});
document.addEventListener('click',e=>{if(e.target.id==='export')exportData();if(e.target.id==='resetDraft'){if(!db.draft){toast('No active workout to reset');return}if(confirm('Discard the unfinished '+db.draft.name+' session?')){db.draft=null;save();render();toast('Unfinished session reset')}}if(e.target.id==='clearData'){if(confirm('Permanently clear all saved workout data on this device? This cannot be undone.')){db={version:1,sessions:[],draft:null,skips:[]};save();render();toast('Workout data cleared')}}});
load();applyTheme();render();startSessionClock();setInterval(tickGuided,250);tickGuided();window.addEventListener('focus',updateSessionClock);document.addEventListener('visibilitychange',updateSessionClock);
if(db.draft&&db.draft.pausedAt===null&&db.draft.paused){/* remain paused until user resumes */}
})();