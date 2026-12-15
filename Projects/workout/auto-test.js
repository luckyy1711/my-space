(() => {
'use strict';
const STORE='myspace.autotest.v1';
const $=id=>document.getElementById(id);
const dayIndex=(d=new Date())=>(d.getDay()+6)%7;
const localDate=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const pct=(a,b)=>b?Math.round(a/b*100):0;
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=sec=>{sec=Math.max(0,Math.floor(sec||0));return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0')};
const now=()=>Date.now();
let db={active:null,history:[]},tickId=null,toastId=null;
const todayPlan=SCHEDULE[dayIndex()];
function readStore(){try{const v=JSON.parse(localStorage.getItem(STORE)||'null');if(v&&typeof v==='object')db={...db,...v}}catch(e){console.warn('Auto Test data could not be loaded.',e)}}
function save(){localStorage.setItem(STORE,JSON.stringify(db))}
function toast(message){$('toast').textContent=message;$('toast').classList.add('show');clearTimeout(toastId);toastId=setTimeout(()=>$('toast').classList.remove('show'),2200)}
function group(name){return name.startsWith('PUSH')?'push':name.startsWith('PULL')?'pull':'legs'}
function workSeconds(repText){
 const text=String(repText||'');
 const times=[...text.matchAll(/(\d+)\s*(?:–|-)\s*(\d+)\s*sec/ig)];
 if(times.length)return Math.max(10,Math.round((Number(times[0][1])+Number(times[0][2]))/2));
 const one=text.match(/(\d+)\s*sec/i);if(one)return Math.max(10,Number(one[1]));
 const nums=[...text.matchAll(/\d+/g)].map(x=>Number(x[0]));
 const reps=nums.length>1?(nums[0]+nums[1])/2:(nums[0]||10);
 return Math.max(15,Math.round(reps*3));
}
function warmSeconds(description){
 const text=String(description||'');
 const m=text.match(/(\d+)\s*sec(?:ond)?s?(?:\s*[×x]\s*(\d+))?/i);
 if(m)return Number(m[1])*(Number(m[2])||1);
 const n=text.match(/(\d+)/);return n?Number(n[1])*2:20;
}
function buildPlan(name){
 const warmups=[...WARMUPS.general,...WARMUPS[group(name)]];
 const plan=[];
 warmups.forEach((w,i)=>plan.push({
  kind:'warmup',name:w[0],detail:w[1],duration:warmSeconds(w[1]),
  durationLabel:'ESTIMATED WARM-UP TIME',setLabel:'WARM-UP',
  restAfter:10,restLabel:'TRANSITION REST',exerciseIndex:-1,setIndex:i,setTotal:warmups.length
 }));
 WORKOUTS[name].exercises.forEach((e,ei)=>{
  const [exerciseName,sets,reps,rest]=e;
  for(let si=0;si<sets;si++){
   const duration=workSeconds(reps);
   const target='SET '+(si+1)+' OF '+sets+' · '+reps+' REPS';
   plan.push({
    kind:'exercise',name:exerciseName,detail:target,duration,durationLabel:'ESTIMATED SET TIME',
    setLabel:target,restAfter:0,restLabel:'REST',restSeconds:rest,
    exerciseIndex:ei,setIndex:si,setTotal:sets,repTarget:reps
   });
  }
 });
 for(let i=0;i<plan.length;i++){
  if(plan[i].kind==='exercise'&&i<plan.length-1)plan[i].restAfter=plan[i].restSeconds;
  plan[i].next=plan[i+1]||null;
 }
 // Warm-up activities flow one into the next without an inserted break.
 for(let i=0;i<plan.length;i++)if(plan[i].kind==='warmup')plan[i].restAfter=0;
 return plan;
}
function makeSession(name){
 const plan=buildPlan(name);
 return {id:'auto-'+now(),name,date:localDate(new Date()),plan,index:0,phase:'countdown',
  remaining:5,deadline:now()+5000,running:true,startedAt:now(),pausedAt:null,
  pausedTotal:0,completedIntervals:0,completedSets:0,adjustedSeconds:0};
}
function current(){return db.active}
function remaining(s=current()){
 if(!s)return 0;
 return s.running&&s.deadline?Math.max(0,Math.ceil((s.deadline-now())/1000)):Math.max(0,s.remaining||0);
}
function duration(s){
 if(!s)return 0;
 const stopped=s.pausedAt?now()-s.pausedAt:0;
 return Math.max(0,Math.floor((now()-s.startedAt-(s.pausedTotal||0)-stopped)/1000));
}
function saveRemainingAndPause(s){
 s.remaining=remaining(s);s.deadline=null;s.running=false;s.pausedAt=now();save();
}
function setPhase(s,phase,seconds){
 s.phase=phase;s.remaining=seconds;s.deadline=now()+seconds*1000;s.running=true;s.pausedAt=null;save();
}
function startWorkout(){
 const name=$('routine').value;
 if(!WORKOUTS[name])return;
 if(current()&&current().phase!=='complete'&&!confirm('Start a new '+name+' test session and replace the unfinished '+current().name+' session?'))return;
 db.active=makeSession(name);$('finishCard').classList.add('hidden');save();render();toast('Workout started · get ready');
}
function resetWorkout(){
 if(!current()){render();return}
 if(!confirm('Reset this test workout and return to the beginning?'))return;
 db.active=null;save();$('finishCard').classList.add('hidden');render();toast('Workout reset');
}
function continueWorkout(){
 const s=current();if(!s||s.phase==='complete')return;
 if(!s.running){
  if(s.pausedAt){s.pausedTotal=(s.pausedTotal||0)+(now()-s.pausedAt);s.pausedAt=null}
  s.deadline=now()+Math.max(1,s.remaining||1)*1000;s.running=true;save();
 }
 render();toast('Workout continued');
}
function finishSession(){
 const s=current();if(!s||s.phase==='complete')return;
 s.phase='complete';s.running=false;s.deadline=null;s.remaining=0;s.finishedAt=now();
 s.duration=duration(s);s.completedAtIndex=s.index;
 db.history.unshift({id:s.id,name:s.name,date:s.date,duration:s.duration,completedSets:s.completedSets,completedIntervals:s.completedIntervals,finishedAt:s.finishedAt});
 db.history=db.history.slice(0,30);save();render();toast('Test workout saved on this device');
}
function completeWorkStep(){
 const s=current(),step=s?.plan[s.index];if(!s||!step)return;
 s.completedIntervals++;
 if(step.kind==='exercise')s.completedSets++;
 if(step.restAfter>0){setPhase(s,'rest',step.restAfter);return}
 moveNext();
}
function moveNext(){
 const s=current();if(!s)return;
 s.index++;
 if(s.index>=s.plan.length){finishSession();return}
 const next=s.plan[s.index];setPhase(s,'work',next.duration);
}
function onTimerEnd(){
 const s=current();if(!s||!s.running)return;
 if(s.phase==='countdown'){const first=s.plan[s.index];if(!first){finishSession();return}setPhase(s,'work',first.duration);return}
 if(s.phase==='work'){completeWorkStep();return}
 if(s.phase==='rest'){moveNext();return}
}
function pausePlay(){
 const s=current();if(!s||s.phase==='complete')return;
 if(s.running)saveRemainingAndPause(s);
 else{
  if(s.pausedAt){s.pausedTotal=(s.pausedTotal||0)+(now()-s.pausedAt);s.pausedAt=null}
  s.deadline=now()+Math.max(1,s.remaining||1)*1000;s.running=true;save();
 }
 render();
}
function adjustTime(delta){
 const s=current();if(!s||s.phase==='complete'||s.phase==='ready')return;
 const next=Math.max(1,remaining(s)+delta);s.remaining=next;
 if(s.running)s.deadline=now()+next*1000;
 save();render();
}
function tick(){
 const s=current();if(!s||!s.running||!s.deadline)return;
 const left=Math.max(0,Math.ceil((s.deadline-now())/1000));
 $('timerValue').textContent=fmt(left);
 if(now()>=s.deadline)onTimerEnd();
}
function stepInfo(step){
 if(!step)return null;
 if(step.kind==='warmup')return {title:step.name,subtitle:'WARM-UP MOVEMENT',plan:step.detail,sets:'WARM-UP',rest:'10 sec transition after warm-up steps'};
 return {title:step.name,subtitle:'CURRENT EXERCISE',plan:step.repTarget+' reps · '+step.setTotal+' sets total',sets:'Set '+(step.setIndex+1)+' of '+step.setTotal,rest:step.restSeconds+' sec rest'};
}
function renderActivity(s){
 const step=s.plan[s.index],next=step?.next;
 if(s.phase==='rest'){
  const nextInfo=stepInfo(next);
  $('activityLabel').textContent='REST TIME';
  $('sequenceLabel').textContent='RECOVER · '+(s.index+1)+' / '+s.plan.length;
  $('activityContent').innerHTML='<div class="rest-banner">REST TIME</div><h2>Take a breather.</h2><p>Your rest timer is running automatically. Get ready for the next movement below.</p>'+
   (nextInfo?'<div class="detail-grid"><div class="detail"><span>NEXT EXERCISE</span><b>'+safe(nextInfo.title)+'</b></div><div class="detail"><span>WHAT TO DO</span><b>'+safe(nextInfo.plan)+'</b></div><div class="detail"><span>SET</span><b>'+safe(nextInfo.sets)+'</b></div><div class="detail"><span>REST AFTER THAT SET</span><b>'+safe(nextInfo.rest)+'</b></div></div>':'<p>This is the final rest period.</p>');
  $('nextCard').classList.add('hidden');return;
 }
 if(s.phase==='countdown'){
  const info=stepInfo(step);$('activityLabel').textContent='GET READY';$('sequenceLabel').textContent='STARTING · '+s.name;
  $('activityContent').innerHTML='<div class="eyebrow">FIRST UP</div><h2>'+safe(info?.title||'Get ready')+'</h2><p>'+safe(info?.plan||'')+'</p><div class="detail-grid"><div class="detail"><span>ACTIVITY</span><b>'+safe(info?.subtitle||'')+'</b></div><div class="detail"><span>THIS STEP</span><b>'+safe(step?.duration+' sec estimated'||'—')+'</b></div></div>';
  $('nextCard').classList.add('hidden');return;
 }
 if(s.phase==='work'){
  const info=stepInfo(step);$('activityLabel').textContent=step.kind==='warmup'?'CURRENT WARM-UP':'CURRENT EXERCISE';
  $('sequenceLabel').textContent=(s.index+1)+' / '+s.plan.length+' · '+s.name;
  $('activityContent').innerHTML='<div class="eyebrow">'+safe(info.subtitle)+'</div><h2>'+safe(info.title)+'</h2><p>'+safe(info.plan)+'</p><div class="detail-grid"><div class="detail"><span>WHAT YOU NEED TO DO</span><b>'+safe(info.sets)+'</b></div><div class="detail"><span>REST AFTER THIS</span><b>'+(step.restAfter?fmt(step.restAfter):'No rest · next step starts immediately')+'</b></div><div class="detail"><span>ESTIMATED WORK TIME</span><b>'+fmt(step.duration)+'</b></div><div class="detail"><span>STEP</span><b>'+(s.index+1)+' OF '+s.plan.length+'</b></div></div>';
  const nextInfo=stepInfo(next);
  if(nextInfo){$('nextCard').classList.remove('hidden');$('nextTitle').textContent=nextInfo.title;$('nextDetail').textContent=nextInfo.plan+' · '+nextInfo.sets}
  else $('nextCard').classList.add('hidden');
 }
}
function render(){
 const s=current(),routine=$('routine');
 if(s&&s.phase!=='complete')routine.value=s.name;
 const active=!!s&&s.phase!=='complete';
 $('continueWorkout').disabled=!active;
 $('pauseTimer').disabled=!active;
 $('minusTime').disabled=!active;
 $('plusTime').disabled=!active;
 $('pauseTimer').textContent=s?.running?'Ⅱ PAUSE':'▶ PLAY';
 $('runState').textContent=!s?'NOT STARTED':s.phase==='complete'?'COMPLETED':s.running?'RUNNING':'PAUSED';
 $('runState').className='state-pill '+(s?.running?'running':s?'paused':'');
 $('timerPhase').textContent=!s?'READY':s.phase==='countdown'?'STARTING':s.phase==='rest'?'REST TIMER':s.phase==='work'?'WORK TIMER':'COMPLETE';
 $('timerValue').textContent=s?fmt(remaining(s)):'00:00';
 $('timerCaption').textContent=!s?'WAITING TO START':s.phase==='rest'?'RECOVERY · NEXT MOVEMENT SHOWN →':s.phase==='countdown'?'GET INTO POSITION':s.phase==='complete'?'SESSION COMPLETE':'FOLLOW THE MOVEMENT ON THE RIGHT';
 $('totalClock').textContent=s?fmt(duration(s)):'00:00';
 $('stepCount').textContent=s?(s.completedIntervals+(s.phase==='rest'?1:0))+' / '+s.plan.filter(x=>x.kind==='exercise').length:'0 / 0';
 $('progressWorkout').textContent=s?s.name:'NO ACTIVE SESSION';
 $('progressPlan').textContent=s?s.completedSets+' SETS FINISHED':'—';
 const total=s?s.plan.length:1,done=s?(s.index+(s.phase==='rest'?1:0)):0;
 const p=s&&s.phase==='complete'?100:pct(done,total);
 $('progressText').textContent=p+'%';$('progressFill').style.width=p+'%';
 if(!s){
  $('activityLabel').textContent='UP NEXT';$('sequenceLabel').textContent='—';
  $('activityContent').innerHTML='<div class="ready-mark">▶</div><h2>Ready when you are.</h2><p>Choose a workout above and press Start Workout. Your first step will begin after a five-second countdown.</p>';
  $('nextCard').classList.add('hidden');$('finishCard').classList.add('hidden');
 }else if(s.phase==='complete'){
  $('activityLabel').textContent='SESSION FINISHED';$('sequenceLabel').textContent=s.name;
  $('activityContent').innerHTML='<div class="eyebrow">ALL STEPS FINISHED</div><h2>That is the workout.</h2><p>All planned timed steps are complete. Your session is saved locally.</p>';
  $('nextCard').classList.add('hidden');$('finishCard').classList.remove('hidden');
  $('finishSummary').textContent=s.name+' · '+s.completedSets+' sets · '+fmt(s.duration||0)+' total active time.';
 }else{
  $('finishCard').classList.add('hidden');renderActivity(s);
 }
}
$('startWorkout').addEventListener('click',startWorkout);
$('resetWorkout').addEventListener('click',resetWorkout);
$('continueWorkout').addEventListener('click',continueWorkout);
$('pauseTimer').addEventListener('click',pausePlay);
$('minusTime').addEventListener('click',()=>adjustTime(-15));
$('plusTime').addEventListener('click',()=>adjustTime(15));
$('newWorkout').addEventListener('click',()=>{db.active=null;save();render();$('routine').focus()});
$('routine').addEventListener('change',()=>{if(current()&&current().phase!=='complete'){$('routine').value=current().name;toast('Reset the active workout before changing its plan.')}});
function init(){
 readStore();
 const options=Object.keys(WORKOUTS);
 const preferred=WORKOUTS[todayPlan]?todayPlan:options[0];
 $('routine').innerHTML=options.map(n=>'<option value="'+safe(n)+'">'+safe(n)+'</option>').join('');
 $('routine').value=current()&&current().phase!=='complete'?current().name:preferred;
 render();
 if(current()&&current().running&&current().deadline&&now()>=current().deadline)onTimerEnd();
 tickId=setInterval(()=>{tick();$('totalClock').textContent=current()?fmt(duration(current())):'00:00'},200);
}
init();
})();