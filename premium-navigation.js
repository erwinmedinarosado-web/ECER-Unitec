/* Shared academy navigation and local educational search.
   This module moves existing navigation links; it does not remove destinations or access student records. */
'use strict';
(function(){
 const header=document.querySelector('.site-header'),nav=header&&header.querySelector('.site-nav');
 if(!nav)return;
 const create=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
 const directLinks=Array.from(nav.children).filter(n=>n.tagName==='A');
 const academyRoot=new URL('/',location.href);
 const resolve=href=>new URL(href,academyRoot).href;
 const find=href=>directLinks.find(a=>a.href===resolve(href));
 const existingResource=nav.querySelector('details.resources-nav');
 const makeGroup=(label,hrefs)=>{
  const links=hrefs.map(find).filter(Boolean);
  if(!links.length)return null;
  const group=create('details','resources-nav nav-group');
  const title=create('summary','',label),menu=create('div','resources-menu');
  group.append(title,menu);links.forEach(a=>menu.append(a));return group;
 };
 const home=find('index.html'),study=find('index.html#estudio'),dates=find('examenes.html');
 const labs=makeGroup('Laboratorios',['circuitos.html','laboratorio-cc.html','circuito-lab/guided.html','recorridos-unitec.html']);
 const material=makeGroup('Material de estudio',['repaso.html','practica.html','originales.html']);
 // Reuse the original nodes, labels, hrefs and active-page markers.
 const order=[home,study,labs,material,dates,existingResource].filter(Boolean);
 const rest=Array.from(nav.children).filter(n=>!order.includes(n));
 nav.replaceChildren(...order,...rest);
 const toggle=create('button','academy-menu-toggle','Menú');
 toggle.type='button';nav.id='academy-navigation';toggle.setAttribute('aria-controls',nav.id);
 header.insertBefore(toggle,nav);header.dataset.navigationReady='true';
 const small=window.matchMedia('(max-width:850px)');
 function closeGroups(except){for(const g of nav.querySelectorAll('details[open]'))if(g!==except)g.open=false;}
 function menuOpen(open){
  header.dataset.menuOpen=String(open);
  toggle.setAttribute('aria-expanded',String(open));
  toggle.textContent=open?'Cerrar menú':'Menú';
  if(!open)closeGroups();
 }
 function syncMenu(){menuOpen(!small.matches)}
 toggle.addEventListener('click',()=>menuOpen(header.dataset.menuOpen!=='true'));
 small.addEventListener('change',syncMenu);syncMenu();
 nav.addEventListener('toggle',event=>{if(event.target.tagName==='DETAILS'&&event.target.open)closeGroups(event.target)},true);
 document.addEventListener('click',event=>{
  if(!header.contains(event.target))closeGroups();
  const a=event.target.closest('a[href]');
  if(a&&nav.contains(a)&&small.matches)menuOpen(false);
 });
 document.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return;
  const opened=nav.querySelector('details[open]');
  if(opened){opened.open=false;opened.querySelector('summary').focus()}
  else if(small.matches&&header.dataset.menuOpen==='true'){menuOpen(false);toggle.focus()}
 });

 // Use the existing manifest identity and match browser chrome to the reading theme.
 let meta=document.querySelector('meta[name="theme-color"]');
 if(!meta){meta=create('meta');meta.name='theme-color';document.head.append(meta)}
 const systemDark=window.matchMedia('(prefers-color-scheme: dark)');
 function syncTheme(){
  const theme=document.documentElement.dataset.theme;
  meta.content=theme==='dark'||(theme==='system'&&systemDark.matches)?'#101722':'#f1f4f7';
 }
 syncTheme();new MutationObserver(syncTheme).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
 systemDark.addEventListener('change',syncTheme);

 const directory=[
  ['Mi estudio','index.html#estudio','Progreso, historial, errores, repaso, plan, objetivos'],
  ['Simulador de examen de ayudante de perito','index.html','Simulacro, examen, preguntas, cronómetro'],
  ['Simulador de circuitos','circuitos.html','Cableado, instalaciones, receptáculos, interruptores, luminarias, empalmes, 120 V, 240 V'],
  ['Laboratorio de circuitos CA/CC','laboratorio-cc.html','Osciloscopio, corriente alterna, continua, resistor, diodo, capacitor, motor, tensión, voltaje, potencia, resistencia, amperaje'],
  ['Prácticas guiadas de instalaciones','circuito-lab/guided.html','Taller, conexión, conductor, tubería'],
  ['Práctica de recorridos','recorridos-unitec.html','Canalización, cajas, interruptor y luminaria'],
  ['Repaso: materiales e identificación','repaso.html#materiales','Cajas, tubería, conectores, canalización, acoplamiento'],
  ['Repaso: puesta a tierra y unión','repaso.html#tierra','Neutro, electrodo, conductor de tierra, unión'],
  ['Repaso: conductores y protecciones','repaso.html#conductores','AWG, THHN, THWN, protección, interruptor automático'],
  ['Repaso: seguridad práctica','repaso.html#seguridad','Aislamiento, desenergizado, riesgos, protección'],
  ['Repaso: NEC básico aplicado','repaso.html#nec','Código eléctrico, GFCI, AFCI, cajas, TR'],
  ['Repaso: planos y conexiones','repaso.html#planos','Símbolos, esquemas, nodo, interruptor, conexiones'],
  ['Repaso: instrumentos','repaso.html#instrumentos','Multímetro, pinza, voltímetro, amperímetro, continuidad, resistencia'],
  ['Repaso: legislación y servicio local','repaso.html#legislacion','Leyes, Junta, Colegio, LUMA, Puerto Rico'],
  ['Repaso: energía renovable','repaso.html#renovables','Solar, baterías, inversor, generador, kWh'],
  ['Repaso: magnitudes y unidades','repaso.html#fundamentos','Tensión, voltaje, corriente, amperaje, resistencia, potencia, energía, capacitancia'],
  ['Repaso: cálculos paso a paso','repaso.html#calculos','Ohm, potencia, serie, paralelo, energía, fórmula, cálculo'],
  ['Repaso: fuentes de estudio','repaso.html#fuentes','Referencias, fuentes'],
  ['Hojas de práctica','practica.html','Ejercicios originales, hojas, dibujo, pareo, identificación, notas'],
  ['Documentos originales','originales.html','PDF, documentos, preguntas originales, fuentes'],
  ['Fechas de exámenes','examenes.html','Examen, fechas, convocatoria, requisitos, ayudante, perito, Puerto Rico'],
  ['Terminología técnica en español','terminologia.html','Glosario, equivalencias, vocabulario, palabras'],
  ['Revisión profesional','revision-profesional.html','Referencias, revisión, calidad, preguntas'],
  ['Reportes y calidad del material','index.html#recursos','Reportar, errores, revisión, calidad'],
  ['Ajustes y copia de seguridad','index.html#datos','Progreso, exportar, respaldo, restaurar, ajustes']
 ];
 const normal=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').trim();
 const trigger=create('button','academy-search-trigger','Buscar');trigger.type='button';trigger.setAttribute('aria-haspopup','dialog');
 nav.append(trigger);
 const dialog=create('dialog','academy-search-dialog');dialog.setAttribute('aria-labelledby','academySearchTitle');
 const top=create('div','academy-search-header'),title=create('h2','','Buscar material'),close=create('button','secondary','Cerrar');
 title.id='academySearchTitle';close.type='button';top.append(title,close);
 const body=create('div','academy-search-body'),label=create('label','','¿Qué necesitas estudiar?'),input=create('input');
 input.id='academySearchInput';input.type='search';input.maxLength=120;input.placeholder='Ej. ley de Ohm, GFCI, puesta a tierra…';label.htmlFor=input.id;
 const summary=create('p','academy-search-summary');summary.setAttribute('role','status');
 const results=create('div','academy-search-results');body.append(label,input,summary,results);dialog.append(top,body);document.body.append(dialog);
 function resultLink(name,href,detail){
  const a=create('a','academy-search-link'),strong=create('strong','',name);
  a.href=resolve(href);a.append(strong);if(detail)a.append(create('span','',detail));return a;
 }
 function render(){
  const term=input.value.trim();const q=normal(term),words=q.split(/\s+/).filter(Boolean);
  results.replaceChildren();
  if(term){
   const quick=create('div','academy-search-quick');quick.append(
    resultLink('Buscar preguntas del banco','index.html?buscar='+encodeURIComponent(term),'Coincidencias en los enunciados y opciones de respuesta'),
    resultLink('Buscar hojas de práctica','practica.html?buscar='+encodeURIComponent(term),'Coincidencias en los ejercicios originales')
   );results.append(quick);
  }
  const hits=directory.filter(([name,href,keywords])=>words.every(w=>normal(name+' '+keywords).includes(w)));
  const visible=term?hits:directory.slice(0,6);
  summary.textContent=term?hits.length+' secciones relacionadas. También puedes buscar en preguntas y hojas.':'Accesos frecuentes';
  for(const [name,href,keywords] of visible)results.append(resultLink(name,href,keywords));
  if(!visible.length)results.append(create('p','muted','No hay secciones relacionadas; prueba la búsqueda en el banco o las hojas.'));
 }
 trigger.addEventListener('click',()=>{
  const examPanel=document.getElementById('exam');
  if(examPanel&&!examPanel.classList.contains('hidden')){if(typeof announce==='function')announce('Guarda y sal del intento para buscar material.');return;}
  closeGroups();render();dialog.showModal();input.focus();
 });
 close.addEventListener('click',()=>dialog.close());
 input.addEventListener('input',render);
 results.addEventListener('click',event=>{if(event.target.closest('a[href]'))dialog.close()});
 dialog.addEventListener('close',()=>trigger.focus());
 })();
