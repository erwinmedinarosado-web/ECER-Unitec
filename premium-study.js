/* Presentation-only charts of existing local study data. No storage writes or network calls. */
'use strict';
(function(){
 const byId=id=>document.getElementById(id);
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
 const validCount=n=>Number.isFinite(n)&&n>=0;
 const percent=n=>Math.min(100,Math.max(0,Math.round(n)));
 function barList(host,items,empty){
  if(!host)return;
  host.replaceChildren();
  if(!items.length){host.append(el('p','analytics-empty',empty));return}
  const list=el('ul','analytics-list');
  for(const item of items){
   const pct=percent(item.accuracy);
   const row=el('li','analytics-row');
   const top=el('div','analytics-row-title');
   top.append(el('span','analytics-name',item.label),el('strong','analytics-value',item.detail?item.detail+' · '+pct+'%':pct+'%'));
   const track=el('div','analytics-track');track.setAttribute('aria-hidden','true');
   const fill=el('div','analytics-fill'+(item.tone==='history'?' is-history':pct>=80?' is-strong':pct>=70?' is-medium':' is-low'));
   fill.style.width=pct+'%';track.append(fill);
   row.append(top,track);list.append(row);
  }
  host.append(list);
 }
 function refresh(){
  const host=byId('premiumKpis');if(!host)return;
  const p=getProfile(),history=Array.isArray(p.history)?p.history:[];
  const examHistory=history.filter(r=>r&&(!r.kind||r.kind==='exam'||r.kind==='legacy')&&Number.isFinite(r.pct)&&r.pct>=0&&r.pct<=100);
  const ids=new Set(BANK.map(q=>String(q.id)));
  const topics=Object.entries(p.topics||{}).filter(([,t])=>t&&validCount(t.total)&&t.total>0&&validCount(t.good)&&t.good<=t.total);
  const seen=new Set(topics.flatMap(([,t])=>Array.isArray(t.seen)?t.seen.map(String).filter(id=>ids.has(id)):[]));
  const mistakes=new Set((p.mistakes||[]).map(String).filter(id=>ids.has(id)));
  byId('kpiAttempts').textContent=String(history.length);
  byId('kpiAverage').textContent=examHistory.length?percent(examHistory.reduce((sum,r)=>sum+r.pct,0)/examHistory.length)+'%':'—';
  byId('kpiCoverage').textContent=seen.size+'/'+ids.size;
  byId('kpiCoverageNote').textContent='Incluidas en intentos finalizados';
  byId('kpiMistakes').textContent=String(mistakes.size);
  const chart=examHistory.slice(0,8).reverse().map((r,i)=>({label:r.date||'Examen '+(i+1),accuracy:r.pct,tone:'history'}));
  barList(byId('examScoreChart'),chart,'Completa un examen para comenzar tu historial.');
  const performance=topics.map(([topic,t])=>({label:topicLabel(topic),accuracy:t.good/t.total*100,detail:t.good+'/'+t.total})).sort((a,b)=>a.accuracy-b.accuracy);
  barList(byId('topicAccuracyChart'),performance.slice(0,6),'Practica para descubrir qué temas conviene reforzar.');
 }
 function results(){
  const host=byId('topicResults');if(!host)return;
  const lines=Array.from(host.children);
  if(!lines.length||lines.some(n=>n.tagName!=='P'))return;
  const items=lines.map(n=>{
   const m=n.textContent.match(/^(.*):\s*(\d+)\/(\d+)$/);
   if(!m||Number(m[3])===0)return null;
   return {label:m[1],accuracy:Number(m[2])/Number(m[3])*100,detail:m[2]+'/'+m[3]};
  });
  if(items.some(i=>!i))return;
  items.sort((a,b)=>a.accuracy-b.accuracy);
  barList(host,items,'No hay resultados por tema.');
 }
 window.refreshPremiumStudy=refresh;
 window.renderPremiumResults=results;
 refresh();
})()
