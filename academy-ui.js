/* Interface enhancements only. Document gating, original content, selected
   pages, notes and examination date data remain owned by existing modules. */
(function(){
 'use strict';
 const create=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el};
 let expanded=null,focusReturn=null,previousInert=[];
 function closeViewer(){
  if(!expanded)return;
  const active=expanded,button=active.querySelector('[data-document-expand]');
  active.classList.remove('document-expanded');
  document.documentElement.classList.remove('document-open');
  button.setAttribute('aria-pressed','false');button.textContent='Ampliar visor';
  previousInert.forEach(el=>el.inert=false);previousInert=[];
  expanded=null;focusReturn?.focus({preventScroll:true});focusReturn=null;
 }
 function expandViewer(viewer,button){
  if(expanded===viewer){closeViewer();return}
  if(expanded)closeViewer();
  expanded=viewer;focusReturn=button;
  for(let n=viewer;n.parentElement&&n!==document.body;n=n.parentElement){
   for(const sibling of n.parentElement.children)if(sibling!==n&&!sibling.inert){sibling.inert=true;previousInert.push(sibling)}
  }
  viewer.classList.add('document-expanded');document.documentElement.classList.add('document-open');
  button.setAttribute('aria-pressed','true');button.textContent='Cerrar vista ampliada';button.focus({preventScroll:true});
 }
 for(const viewer of document.querySelectorAll('[data-document-viewer]')){
  const button=viewer.querySelector('[data-document-expand]');
  button.addEventListener('click',()=>expandViewer(viewer,button));
 }
 document.addEventListener('keydown',event=>{if(expanded&&event.key==='Escape'){event.preventDefault();closeViewer()}});
 // A presentation-only calendar derived from the source date elements already
 // visible in the list. No individual appointment or unverified date is inferred.
 const container=document.getElementById('academy-calendar'),list=document.querySelector('.dates-grid');
 if(!container||!list)return;
 const validDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s+'T12:00:00Z'));
 const eventCards=[...list.querySelectorAll('[data-exam-end]')];
 const keys=['A','T','P'];
 const events=eventCards.map((card,index)=>({key:keys[index]||String(index+1),name:card.querySelector('h2')?.textContent.trim()||'Examen',dates:[...card.querySelectorAll('time[datetime]')].map(el=>el.dateTime).filter(validDate),status:card.querySelector('.date-state')?.textContent.trim()||''}));
 const months=[...new Set(events.flatMap(e=>e.dates.map(d=>d.slice(0,7))))].sort();
 const weekdays=['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
 const formatMonth=new Intl.DateTimeFormat('es-PR',{month:'long',year:'numeric',timeZone:'UTC'});
 const formatDay=new Intl.DateTimeFormat('es-PR',{dateStyle:'long',timeZone:'UTC'});
 function renderCalendar(){
  container.replaceChildren();
  container.append(create('p','reading-help','Fechas del periodo publicado. La cita individual debe confirmarse con la comunicación de admisión.'));
  for(const month of months){
   const [year,num]=month.split('-').map(Number),first=new Date(Date.UTC(year,num-1,1)),total=new Date(Date.UTC(year,num,0)).getUTCDate();
   const group=create('section','calendar-month'),heading=create('h2','',formatMonth.format(first));
   const grid=create('div','calendar-grid');grid.setAttribute('aria-label',heading.textContent);
   for(const day of weekdays)grid.append(create('div','calendar-weekday',day));
   for(let pad=(first.getUTCDay()+6)%7;pad>0;pad--)grid.append(create('div','calendar-day'));
   for(let d=1;d<=total;d++){
    const iso=month+'-'+String(d).padStart(2,'0'),hits=events.filter(e=>e.dates.includes(iso));
    const cell=create('div','calendar-day'+(hits.length?' event-day':''));
    cell.append(create('span','',String(d)));
    if(hits.length){cell.append(create('span','calendar-events',hits.map(e=>e.key).join(' · ')));cell.setAttribute('aria-label',formatDay.format(new Date(iso+'T12:00:00Z'))+': '+hits.map(e=>e.name).join('; '))}
    grid.append(cell);
   }
   group.append(heading,grid);container.append(group);
  }
  const keyList=create('ul','calendar-key');
  for(const [i,event] of events.entries()){
   const item=create('li',''),mark=create('b','',event.key);
   item.append(mark,document.createTextNode(event.name+(i<2?' · comienzo del periodo':' · periodo publicado')));
   if(event.status)item.append(create('p','date-state',event.status));
   const source=eventCards[i].querySelector('a[href]');if(source){const link=source.cloneNode(true);item.append(link)}
   keyList.append(item);
  }
  container.append(keyList);
 }
 for(const button of document.querySelectorAll('[data-calendar-mode]'))button.addEventListener('click',()=>{
  const calendar=button.dataset.calendarMode==='calendar';
  if(calendar)renderCalendar();
  container.hidden=!calendar;list.hidden=calendar;
  for(const b of document.querySelectorAll('[data-calendar-mode]'))b.setAttribute('aria-pressed',String(b===button));
 });
})();
