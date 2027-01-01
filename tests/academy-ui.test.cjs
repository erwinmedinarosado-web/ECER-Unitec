const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8');
const pages=['index.html','repaso.html','practica.html','originales.html','examenes.html','circuitos.html','laboratorio-cc.html','circuito-lab/guided.html','recorridos-unitec.html','terminologia.html','revision-profesional.html','pruebas-usuarios.html'];
test('all academy pages share reading preferences, navigation, unique IDs and shared stylesheet',()=>{
 for(const page of pages){
  const source=read(page),ids=[...source.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(ids.length,new Set(ids).size,page);
  for(const required of ['data-academy=','lang="es-PR"','class="site-header"','class="site-nav"','class="skip-link"','id="readingTheme"','id="readingSize"','id="settingsData"','academy-system.css?v=','lectura.js?v=','premium-navigation.js?v=','id="contenido-principal"'])assert.ok(source.includes(required),page+' '+required);
  const nav=source.match(/<nav class="site-nav"[\s\S]*?<\/nav>/)?.[0]||'';
  for(const destination of ['index.html','index.html#estudio','circuitos.html','laboratorio-cc.html','circuito-lab/guided.html','recorridos-unitec.html','repaso.html','practica.html','examenes.html','originales.html','terminologia.html','revision-profesional.html','pruebas-usuarios.html','index.html#recursos'])assert.ok(nav.includes(destination),page+' '+destination);
  assert.equal((nav.match(/aria-current="page"/g)||[]).length,1,page);
 }
});
test('all four diagrams use the same zoom and fullscreen controls; documents retain their answer gate',()=>{
 for(const page of ['circuitos.html','laboratorio-cc.html','circuito-lab/guided.html','recorridos-unitec.html']){
  const source=read(page);for(const token of ['data-zoom-viewport','data-zoom-in','data-zoom-out','data-zoom-reset','id="panel-screen"','pantalla.js','diagram-zoom.js'])assert.ok(source.includes(token),page+' '+token);
 }
 const originals=read('originales.html'),practice=read('practica.html'),dates=read('examenes.html');
 assert.match(originals,/id="contenido-fuente" hidden/);assert.match(originals,/id="mostrar-fuente"/);
 assert.match(practice,/id="solucion-practica" hidden/);assert.match(practice,/id="mostrar-solucion"/);assert.match(practice,/id="respuesta-practica"/);
 assert.match(originals,/id="anterior-original" disabled/);assert.match(originals,/id="siguiente-original" disabled/);
 assert.equal((practice.match(/data-document-viewer/g)||[]).length,2);
 assert.match(dates,/id="academy-calendar" hidden/);assert.match(dates,/data-calendar-mode="list" aria-pressed="true"/);
});
test('shared theme text, interaction and state tokens meet selected contrast targets',()=>{
 const css=read('academy-system.css');
 const light=css.match(/html\[data-academy\]\{color-scheme:light;([^}]+)\}/)[1];
 const dark=css.match(/html\[data-academy\]\[data-theme="dark"\]\{color-scheme:dark;([^}]+)\}/)[1];
 function luminosity(color){let c=color.slice(1);if(c.length===3)c=c.split('').map(x=>x+x).join('');return [0,2,4].map(i=>parseInt(c.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0)}
 for(const source of [light,dark]){
  const tokens=Object.fromEntries([...source.matchAll(/--([\w-]+):(#(?:[0-9a-f]{6}|[0-9a-f]{3}))(?=;)/gi)].map(m=>[m[1],m[2]]));
  for(const [fg,bg,target] of [['text','surface',4.5],['muted','surface',4.5],['muted','surface-alt',4.5],['link','surface',4.5],['link','selected',4.5],['on-primary','primary',4.5],['success','success-bg',4.5],['danger','danger-bg',4.5],['warning','warning-bg',4.5],['focus','surface',3],['control-border','surface',3],['control-border','surface-alt',3],['academy-copper','surface',4.5]]){
   assert.ok(tokens[fg]&&tokens[bg],fg+'/'+bg);
   const [a,b]=[luminosity(tokens[fg]),luminosity(tokens[bg])].sort((a,b)=>a-b);assert.ok((b+.05)/(a+.05)>=target,fg+'/'+bg+' fails '+target);
  }
 }
});
