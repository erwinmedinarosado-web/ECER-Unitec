/* Student dashboard. Derive recommendations locally from the existing profile. */
(function(){
'use strict';
const dayMs=86400000;
const puertoRicoDay=ms=>new Date(ms-4*3600000).toISOString().slice(0,10);
function dateInfo(today,goal,calendar){
 const personal=goal&&/^\d{4}-\d{2}-\d{2}$/.test(goal.date)&&Number.isFinite(Date.parse(goal.date));
 const date=personal?goal.date:calendar?.exams?.[0]?.dates?.[0];
 if(!date||!Number.isFinite(Date.parse(date)))return null;
 return {personal:!!personal,date,days:Math.round((Date.parse(date)-Date.parse(today))/dayMs)};
}
function insight(bank,p,now){
 const cards=p.srs||{},counts=new Map(),today=puertoRicoDay(now);
 let completed=0,due=0;
 for(const q of bank){
  const card=cards[q.id];
  if(!counts.has(q.topic))counts.set(q.topic,{topic:q.topic,size:0,seen:0,wrong:0});
  const group=counts.get(q.topic);group.size++;
  if(!card)continue;
  if(Number.isFinite(card.due)&&card.due<=now)due++;
  if(card.lastCorrect===false)group.wrong++;
  const at=card.lastAnsweredAt??(card.lastCorrect===true||Number.isInteger(card.lastWrongOption)?card.lastAt:null);
  if(Number.isFinite(at)&&at>0&&at<=now){group.seen++;if(puertoRicoDay(at)===today)completed++}
 }
 const groups=Array.from(counts.values()).map(g=>{
  const stat=p.topics?.[g.topic],total=stat?.total,good=stat?.good;
  return {...g,accuracy:Number.isFinite(total)&&total>=5&&Number.isFinite(good)&&good>=0&&good<=total?good/total:null};
 });
 const ranked=groups.filter(g=>g.accuracy!==null).sort((a,b)=>a.accuracy-b.accuracy||b.wrong-a.wrong);
 const weak=ranked[0],strong=ranked.at(-1);
 const errors=groups.filter(g=>g.wrong).sort((a,b)=>b.wrong-a.wrong)[0];
 const next=errors||(weak&&weak.accuracy<.8?weak:groups.slice().sort((a,b)=>a.seen/a.size-b.seen/b.size||b.size-a.size)[0]);
 const exams=(p.history||[]).filter(r=>r&&(!r.kind||r.kind==='exam'||r.kind==='legacy')&&Number.isFinite(r.pct)&&r.pct>=0&&r.pct<=100).slice(0,6);
 const avg=a=>a.reduce((n,r)=>n+r.pct,0)/a.length;
 const change=exams.length===6?Math.round(avg(exams.slice(0,3))-avg(exams.slice(3))):null;
 return {completed,due,next,weak,strong,change};
}
function prioritize(pool,p,now){
 const mistakes=new Set((p.mistakes||[]).map(String));
 const rank=q=>{const c=p.srs?.[q.id];return mistakes.has(String(q.id))?0:Number.isFinite(c?.due)&&c.due<=now?1:!c?2:3};
 return pool.slice().sort((a,b)=>rank(a)-rank(b)).slice(0,10);
}
if(typeof module!=='undefined')module.exports={dateInfo,insight,prioritize};
if(typeof document==='undefined')return;
window.prioritizeStudyTopic=prioritize;
let calendar=null;
const fmt=new Intl.DateTimeFormat('es-PR',{dateStyle:'long',timeZone:'UTC'});
const put=(id,value)=>{$(id).textContent=value};
function redraw(){
 const p=getProfile(),now=Date.now(),g=readStore(GOAL_KEY,null),data=insight(BANK,p,now);
 const info=dateInfo(civilToday(),g,calendar),minutes=Number(g?.minutes);
 const goal=info?.days>=0&&Number.isInteger(minutes)&&minutes>=10&&minutes<=120?Math.min(30,Math.round(minutes/2)):10;
 put('todayCount',data.completed+' de '+goal);
 $('todayBar').max=goal;$('todayBar').value=Math.min(goal,data.completed);
 put('todayNote',data.completed>=goal?'Meta alcanzada. Puedes continuar a tu ritmo.':'Preguntas distintas contestadas en intentos finalizados hoy.');
 put('todayTime',g&&info?.days>=0?'Meta sugerida según tu plan de '+minutes+' min al día':'Meta sugerida');
 put('todayDate',info?(info.days<0?'Fecha pasada':info.days===0?'Hoy':info.days===1?'Mañana':info.days+' días'):'Sin fecha');
 put('todayDateLabel',info?.personal?'Tu fecha objetivo':'Ayudante · inicio del periodo');
 put('todayDateNote',info?fmt.format(new Date(info.date+'T12:00:00Z'))+(info.days<0?' · Revisa tu plan.':info.personal?'':' · Confirma tu cita.'):'Consulta la convocatoria o elige una fecha.');
 const saved=readStore(ATTEMPT_KEY,null),next=data.next,action=$('todayAction');
 let title,detail,label,run;
 if(saved&&!$('resume').disabled){
  title='Continúa donde te quedaste';detail=$('resumeSummary').textContent;label=$('resume').textContent;run=()=>$('resume').click();
 }else if(data.due){
  title='Repaso espaciado';detail='Tienes '+data.due+' preguntas listas para repasar. Comienza con las que llevan más tiempo pendientes.';label='Repasar ahora';run=()=>$('duePractice').click();
 }else if(next){
  title=topicLabel(next.topic);
  detail=next.wrong?(next.wrong===1?'Tienes un error pendiente en este tema. Empezarás por esa pregunta.':'Tienes '+next.wrong+' errores pendientes en este tema. Empezarás por esas preguntas.'):next.accuracy!==null&&next.accuracy<.8?'Acierto acumulado del '+Math.round(next.accuracy*100)+' %. Refuerza este tema con una práctica breve.':'Has contestado '+next.seen+' de '+next.size+' preguntas distintas de este tema. Amplía tu cobertura con una práctica breve.';
  label='Practicar · '+Math.min(10,next.size)+(next.size===1?' pregunta':' preguntas');run=()=>start('topic',next.topic);
 }
 put('todayTitle',title);put('todayDetail',detail);action.textContent=label;action.onclick=run;
 const guide=$('todayGuide'),lab=$('todayLab');
 guide.hidden=!!saved||!!data.due||!next;
 lab.hidden=guide.hidden||!/circuitos|ohm|potencia|instrumentos/i.test(next?.topic||'');
 if(next)guide.href='repaso.html#'+(/Fundamentos|Capacitancia/.test(next.topic)?'fundamentos':topicGuide(next.topic));
 const describe=g=>topicLabel(g.topic)+' · '+Math.round(g.accuracy*100)+' %';
 put('todayStrength',data.strong&&data.strong.accuracy!==data.weak.accuracy?'Mayor acierto · '+describe(data.strong):data.weak?'Acierto observado · '+describe(data.weak):'Compara temas al acumular cinco respuestas por tema.');
 put('todayTrend',data.change===null?'La tendencia compara dos grupos de tres exámenes.':(data.change>0?'+':'')+data.change+' puntos porcentuales en los últimos tres exámenes frente a los tres anteriores.');
}
const prev=window.refreshPremiumStudy;
window.refreshPremiumStudy=function(){prev();redraw()};
$('todayPlan').onclick=()=>{const panel=$('goalForm').closest('details');panel.open=true;$('goalKind').focus();panel.scrollIntoView({block:'start'})};
$('goalForm').addEventListener('submit',redraw);
window.addEventListener('pageshow',redraw);
window.addEventListener('storage',e=>{if(!active&&[PROFILE_KEY,ATTEMPT_KEY,GOAL_KEY,null].includes(e.key))refreshStudyHome()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!active)refreshStudyHome()});
redraw();
fetch('fechas-examenes.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(d=>{calendar=d;redraw()}).catch(()=>{});
})();
