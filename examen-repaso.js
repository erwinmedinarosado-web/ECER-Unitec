/* Optional self-assessment. Ratings never change the answer key or score. */
const Repaso40=(()=>{
'use strict';
const labels={sure:'Con seguridad',unsure:'Con dudas',guess:'Al azar'};
function ratings(record,n){
 return Array.from({length:n},(_,i)=>typeof record?.confidence?.[i]==='string'&&Object.hasOwn(labels,record.confidence[i])?record.confidence[i]:'');
}
function matches(filter,correct,answer,rating,marked){
 switch(filter){
 case 'wrong':return !correct;
 case 'skipped':return answer===null;
 case 'uncertain':return answer!==null&&['unsure','guess'].includes(rating);
 case 'lucky':return correct&&rating==='guess';
 case 'surprise':return !correct&&rating==='sure'&&answer!==null;
 case 'flagged':return !!marked;
 default:return true;
 }
}
function source(q){
 if(q.originalEvidence)return 'adapted';
 if(/^ex[aá]men/i.test(q.source||''))return 'exam';
 if(/^Ley /i.test(q.source||''))return 'law';
 return 'extra';
}
const sources={adapted:'Adaptación de examen',exam:'Fuente de examen',law:'Fuente legislativa',extra:'Ejercicio complementario'};
function searchable(q){return [q.q,...q.options,q.topic,q.source,...(q.references||[]).map(r=>r.label)].join(' ')}
function summary(items,selected,confidence){
 const totals={skipped:0,lucky:0,surprise:0,uncertain:0,rated:0};
 items.forEach((q,i)=>{
  const a=selected[i],c=confidence[i];
  if(a!==null&&c)totals.rated++;
  for(const key of ['skipped','lucky','surprise','uncertain'])if(matches(key,a===q.answer,a,c))totals[key]++;
 });
 return totals;
}
function solve(code,a,b){
 if(!Number.isFinite(a)||!Number.isFinite(b)||a<=0||b<=0)throw Error('Escribe dos valores positivos y finitos.');
 const [target,first,second]=code;
 const values={[first]:a,[second]:b};
 const v=values.V??values.I*values.R;
 const i=values.I??v/values.R;
 const r=values.R??v/i;
 const result={V:v,I:i,R:r,P:v*i}[target];
 if(!Number.isFinite(result)||result<=0)throw Error('Los valores exceden el intervalo de cálculo.');
 return result;
}
const el=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node};
function confidenceUI(){
 const value=attempt.confidence[index];
 for(const btn of $('confidence40').querySelectorAll('button')){
  btn.disabled=answers[index]===null;
  btn.setAttribute('aria-pressed',String(value===btn.dataset.rating));
  btn.onclick=()=>{
   if(!active||answers[index]===null)return;
   if(attempt.timed&&Date.now()>=attempt.deadline){tick();return}
   attempt.confidence[index]=attempt.confidence[index]===btn.dataset.rating?'':btn.dataset.rating;
   saveAttempt();confidenceUI();
  };
 }
}
function report(){
 const totals=summary(exam,answers,attempt.confidence);
 const host=$('analysis40');host.replaceChildren(el('h2','Qué revisar'));
 host.append(el('p',totals.rated?'Indicaste tu confianza en '+totals.rated+' de '+exam.length+' preguntas.':'En tu próximo intento puedes indicar tu confianza después de elegir una respuesta.'));
 const group=el('div','');group.className='choices40';
 for(const [key,label] of Object.entries({skipped:'Sin contestar',uncertain:'Con dudas o al azar',lucky:'Aciertos al azar',surprise:'Errores con seguridad'})){
  const b=el('button',label+' · '+totals[key]);b.className='secondary';b.disabled=!totals[key];
  b.onclick=()=>{$('reviewFilter').value=key;$('answerReview').open=true;drawReview();$('reviewFilter').focus()};
  group.append(b);
 }
 host.append(group);
}
function provenance(host,q){
 const p=el('p',sources[source(q)]+' · '+(q.source||'Material de estudio'));p.className='reading-help';host.append(p);
 if(q.originalEvidence){
  const link=el('a','Consultar página de origen');link.href='originales.html#'+q.originalEvidence.document+'/'+q.originalEvidence.page;
  link.target='_blank';link.rel='noopener';host.append(link);
 }
}
function review(host,q,i){
 const c=attempt.confidence[i],chosen=answers[i];
 const tags=[c&&labels[c],flags[i]&&'Marcada'].filter(Boolean);
 if(tags.length)host.append(el('p',tags.join(' · ')));
 if(chosen!==null&&chosen!==q.answer&&q.optionExplanations?.[chosen])host.append(el('p','Sobre tu elección · '+q.optionExplanations[chosen]));
 const a=el('a','Repasar '+topicLabel(q.topic));a.href='repaso.html#'+topicGuide(q.topic);a.target='_blank';a.rel='noopener';host.append(a);
}
function notebook(){
 const p=getProfile(),pending=new Set(p.mistakes.map(String)),host=$('notes40');
 host.replaceChildren();
 const doubt=q=>p.srs?.[q.id]?.lastCorrect===true&&['guess','unsure'].includes(p.srs[q.id].confidence);
 const selected=BANK.filter(q=>{
  const wrong=pending.has(String(q.id)),resolved=!wrong&&p.srs?.[q.id]?.wrongCount>0;
  switch($('status40').value){
   case 'pending':return wrong;
   case 'resolved':return resolved;
   case 'doubts':return doubt(q);
   default:return wrong||resolved||doubt(q);
  }
 });
 selected.sort((a,b)=>(p.srs?.[b.id]?.wrongCount||0)-(p.srs?.[a.id]?.wrongCount||0));
 $('notesCount40').textContent=selected.length?selected.length+' preguntas · primero las de más errores.':'No hay preguntas en esta categoría.';
 for(const q of selected){
  const card=p.srs?.[q.id]||{},box=el('details','');box.className='review';
  box.append(el('summary',topicLabel(q.topic)+' · '+q.q));
  box.append(el('p',(pending.has(String(q.id))?'Pendiente':doubt(q)?'Acierto · '+labels[card.confidence]:'Corregida')+(card.wrongCount?' · Fallos registrados: '+card.wrongCount:'')));
  if(card.lastWrongOption===null)box.append(el('p','Último fallo sin contestar.'));
  else if(Number.isInteger(card.lastWrongOption)&&q.options[card.lastWrongOption])box.append(el('p','Última respuesta incorrecta: '+q.options[card.lastWrongOption]));
  box.append(el('p','Respuesta correcta: '+q.options[q.answer]));
  box.addEventListener('toggle',()=>{if(box.open&&!box.dataset.loaded){box.dataset.loaded='1';appendVisual(box,q);appendLearning(box,q)}});
  host.append(box);
 }
}
function setup(){
 $('book40').addEventListener('toggle',()=>{if($('book40').open)notebook()});
 $('status40').onchange=notebook;
 $('origin40').onchange=drawBank;
 const modes={VIR:['Tensión/voltaje','Corriente (A)','Resistencia (Ω)','V','×'],IVR:['Corriente','Tensión/voltaje (V)','Resistencia (Ω)','A','÷'],RVI:['Resistencia','Tensión/voltaje (V)','Corriente (A)','Ω','÷'],PVI:['Potencia','Tensión/voltaje (V)','Corriente (A)','W','×']};
 const mode=$('formula40'),out=$('solution40'),x=$('x40'),y=$('y40');
 const clear=()=>{out.textContent=''};
 mode.onchange=()=>{const m=modes[mode.value];$('xlabel40').textContent=m[1];$('ylabel40').textContent=m[2];x.value='';y.value='';clear()};
 x.oninput=y.oninput=clear;mode.onchange();
 $('calculator40').onsubmit=e=>{
  e.preventDefault();const code=mode.value,m=modes[code];
  try{
   const result=solve(code,x.valueAsNumber,y.valueAsNumber);
   const format=n=>n.toLocaleString('es-PR',{maximumSignificantDigits:7});
   out.textContent=code[0]+' = '+code[1]+' '+m[4]+' '+code[2]+' = '+format(x.valueAsNumber)+' '+m[4]+' '+format(y.valueAsNumber)+' ≈ '+format(result)+' '+m[3];
  }catch(error){out.textContent=error.message}
 };
}
return {ratings,summary,matches,source,searchable,solve,confidenceUI,report,review,provenance,notebook,setup};
})();
if(typeof module!=='undefined')module.exports=Repaso40;
