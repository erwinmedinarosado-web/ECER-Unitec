const $=id=>document.getElementById(id);
const titles={lamp:'Luminaria',single:'Interruptor',three:'Interruptor 3 vías',outlet:'Receptáculo',240:'Receptáculo 240 V'};
const labels={'P.1':'C1 · L1','P.2':'C2 · L2','P.3':'C3 · L1','P.4':'C4 · L2','P.N':'Neutro','P.T':'Tierra'};
const palette=['#ffbd76','#83c6fb','#d2a6ff','#8ce2d1','#e99dad'];
let undoStack=[],redoStack=[];
let wires=[],switches={A:false,B:false,C:false,D:false},live=false,mode='wire',pick=null,meterPair=null,feedback='Selecciona dos terminales para instalar un conductor.',fault='',example='blank';
const wireColors={auto:['Automático',''],negro:['Negro','#121212'],rojo:['Rojo','#ef5555'],azul:['Azul','#599eff'],blanco:['Blanco','#ffffff'],verde:['Verde','#59c86d'],amarillo:['Amarillo','#ffd54f'],naranja:['Naranja','#ff963c'],violeta:['Violeta','#c298ff'],gris:['Gris','#afb6bd'],marron:['Marrón','#ac744d']};
const rows=[['1','2','3','4'],['A','B','C','D'],['W','X','Y','Z']];
const boxes=new Map();
rows.forEach((row,r)=>row.forEach((id,c)=>boxes.set(id,{x:191+c*250,y:51+r*228,r,c})));
// Keep the original E numbers so saved conductors retain their endpoints.
const slots=[1,2,3].flatMap(number=>rows.flat().map((owner,index)=>{
 const box=boxes.get(owner),firstId=[1,13,27][number-1];
 return {id:'E'+(firstId+index),owner,number,x:box.x+187,y:box.y+48+(number-1)*48};
}));
const slotById=new Map(slots.map(slot=>[slot.id,slot]));
function ownerOf(end){return slotById.get(end)?.owner||end.split('.')[0]}
const junctions=slots.map(s=>s.id),spliceStyles={},spliceSizes={};
let strictConnections=true,pickPort=null,portIndex=new Map();
let selectedColor='auto';
function colorOptions(selected){
 return Object.entries(wireColors).map(([id,[label]])=>'<option value="'+id+'" '+(id===selected?'selected':'')+'>'+label+'</option>').join('');
}
const lampTypes={inc:{name:'Incandescente',watts:60},led:{name:'LED',watts:9},fluor:{name:'Fluorescente compacta',watts:32},halogen:{name:'Halógena PAR',watts:50},tube:{name:'Tubo fluorescente T8',watts:32},ledtube:{name:'Tubo LED',watts:18},down:{name:'Empotrada LED',watts:12},panel:{name:'Panel LED',watts:40},flood:{name:'Reflector LED',watts:30}};
const lampIds=deviceList.filter(d=>d.type==='lamp').map(d=>d.id);
const lamps=Object.fromEntries(lampIds.map(id=>[id,{type:'inc',watts:60}]));
function validWatts(w){return Number.isFinite(w)&&w>=0.1&&w<=2000}
function setSwitchType(id,type){
 const device=deviceList.find(d=>d.id===id);
 device.type=type;device.pins=switchSpecs[type].pins;
}
function switchTypes(){return Object.fromEntries(Object.keys(defaultSwitchTypes).map(id=>[id,deviceList.find(d=>d.id===id).type]))}
function allTerminals(){return terminals().concat(junctions)}
try{
 const s=JSON.parse(localStorage.getItem('unitec-wall-v1'));
 if(s&&Array.isArray(s.wires)){
  // Keep a one-time local recovery copy before the legacy section indices change.
  if(s.wires.some(w=>Array.isArray(w)&&!w[4]?.v))try{
   if(!localStorage.getItem('unitec-wall-v1-route-legacy-backup'))
    localStorage.setItem('unitec-wall-v1-route-legacy-backup',JSON.stringify(s));
  }catch{}
  for(const id of junctions){if(s.spliceStyles?.[id]==='lever')spliceStyles[id]='lever';if([2,3,5].includes(s.spliceSizes?.[id]))spliceSizes[id]=s.spliceSizes[id]}
  if(typeof s.strictConnections==='boolean')strictConnections=s.strictConnections;
  // Preserve the independent splice terminals from earlier D and Z boxes.
  for(const id of lampIds){
   const lamp=s.lamps?.[id];
   if(lamp&&Object.hasOwn(lampTypes,lamp.type)&&validWatts(lamp.watts))lamps[id]={type:lamp.type,watts:lamp.watts};
  }
  const oldPins=['D.a','D.b','D.c','Z.a','Z.b','Z.c'];
  const restored=s.wires.filter(Array.isArray).map(([a,b,color,missing,route])=>{
   const ends=[a,b].map(pin=>{
    const index=oldPins.indexOf(pin);
    if(index<0)return pin;
    const point='E'+(13+index);
    
    return point;
   });
   return [...ends,color,missing,route];
  });
  for(const id of Object.keys(defaultSwitchTypes))if(Object.hasOwn(switchSpecs,s.switchTypes?.[id]))setSwitchType(id,s.switchTypes[id]);
  for(const d of deviceList){
   d.empty=Array.isArray(s.empty)&&s.empty.includes(d.id);
   if(d.model&&Object.hasOwn(outletSpecs,s.outlets?.[d.id])){configureOutlet(d,s.outlets[d.id]);d.trip=s.trips?.[d.id]!==false}
  }
  const allowed=allTerminals();
  // Collapse each retired splice into a surviving endpoint on its own net.
  const retired=['E25','E26','E39'];
  let migrated=restored.filter(([a,b])=>a!==b&&[a,b].every(end=>allowed.includes(end)||retired.includes(end)));
  for(const id of retired){
   const attached=migrated.filter(([a,b])=>a===id||b===id);
   if(!attached.length)continue;
   const ends=attached.map(([a,b])=>a===id?b:a);
   const anchor=ends.find(end=>allowed.includes(end))||ends[0];
   migrated=migrated.map(([a,b,color,missing,route])=>[a===id?anchor:a,b===id?anchor:b,color,missing,route]).filter(([a,b])=>a!==b);
  }
  wires=migrated.filter(([a,b])=>allowed.includes(a)&&allowed.includes(b)).map(([a,b,color,missing,route])=>[
   a,b,Object.hasOwn(wireColors,color)?color:'auto',
   Array.isArray(missing)?[...new Set(missing.filter(i=>Number.isInteger(i)&&i>=0))]:[],route
  ]);
  switches={...switches,...s.switches};
  if(Object.hasOwn(wireColors,s.selectedColor))selectedColor=s.selectedColor;
 }
}catch{}
function save(){try{localStorage.setItem('unitec-wall-v1',JSON.stringify({wires,switches,junctions,spliceStyles,spliceSizes,strictConnections,selectedColor,lamps,switchTypes:switchTypes(),trips:Object.fromEntries(deviceList.filter(d=>outletSpecs[d.model]?.gfci).map(d=>[d.id,d.trip])),empty:deviceList.filter(d=>d.empty).map(d=>d.id),outlets:Object.fromEntries(deviceList.filter(d=>d.model).map(d=>[d.id,d.model]))}))}catch{}}
$('wireColor').innerHTML=colorOptions(selectedColor);
const quickColors=['auto','negro','rojo','azul','blanco','verde'];
$('wire-palette').innerHTML=quickColors.map(id=>{
 const [name,color]=wireColors[id];return '<button class="wire-swatch" type="button" data-color="'+id+'" aria-label="Color: '+name+'" title="'+name+'"><i style="--swatch:'+(color||'#8299a9')+'"></i></button>';
}).join('');
function setColor(id){if(!live&&mode==='wire'&&Object.hasOwn(wireColors,id)){selectedColor=id;render()}}
$('wireColor').onchange=e=>setColor(e.target.value);
$('wire-palette').onclick=e=>{const button=e.target.closest('[data-color]');if(button)setColor(button.dataset.color)};
for(const id of lampIds){
 const type=$('technology-'+id),watts=$('watts-'+id);
 type.innerHTML=Object.entries(lampTypes).map(([k,s])=>'<option value="'+k+'">'+s.name+'</option>').join('');
 type.value=lamps[id].type;
 watts.value=lamps[id].watts;
 type.onchange=()=>{
  if(live)return;
  lamps[id]={type:type.value,watts:lampTypes[type.value].watts};
  watts.value=lamps[id].watts;
  render();
 };
 watts.onchange=()=>{
  if(live)return;
  const value=watts.valueAsNumber;
  if(validWatts(value))lamps[id].watts=value;
  else {watts.reportValidity();watts.value=lamps[id].watts;feedback='Escribe una potencia entre 0.1 y 2000 W.'}
  render();
 };
}
for(const id of Object.keys(defaultSwitchTypes)){
 const select=$('type-'+id);
 select.innerHTML=Object.entries(switchSpecs).map(([key,spec])=>'<option value="'+key+'">'+spec.label+'</option>').join('');
 select.onchange=()=>{
  const type=select.value;
  const current=switchTypes()[id];
  select.value=current;
  if(live||!Object.hasOwn(switchSpecs,type))return;
  const incompatible=w=>w.slice(0,2).some(p=>p.startsWith(id+'.')&&!p.endsWith('.G')&&!switchSpecs[type].pins.includes(p.split('.')[1]));
  const removed=wires.filter(incompatible).length;
  function apply(){
   undoStack=[];redoStack=[];wires=wires.filter(w=>!incompatible(w));setSwitchType(id,type);
   for(const key of [id,id+':1',id+':2',id+':3'])delete switches[key];
   pick=meterPair=null;refreshOptions();feedback='Interruptor '+id+' actualizado.';render();
  }
  if(!removed){apply();return}
  modal('Cambiar interruptor '+id,'<p>Este cambio retirará '+removed+' conductor(es) conectado(s) a bornes que desaparecerán.</p><button id="replaceSwitch">Cambiar y retirar esos conductores</button>');
  $('replaceSwitch').onclick=()=>{$('modal').close();apply()};
 };
}
function changePosition(d,pins,update){
 if(live)return;
 const keep=w=>w.slice(0,2).every(p=>!p.startsWith(d.id+'.')||p.endsWith('.G')||pins.includes(p.split('.')[1]));
 const next=wires.filter(keep),removed=wires.length-next.length;
 function apply(){undoStack=[];redoStack=[];wires=next;update();pick=meterPair=null;refreshOptions();feedback='Posición '+d.id+' actualizada.';render()}
 if(!removed){apply();return}
 modal('Cambiar posición '+d.id,'<p>Se retirarán '+removed+' conductor(es) conectado(s) a bornes que desaparecerán.</p><button id="replacePosition">Confirmar cambio</button>');
 $('replacePosition').onclick=()=>{$('modal').close();apply()};
}
for(const d of deviceList){
 const empty=$('empty-'+d.id);
 empty.onchange=()=>{const value=empty.checked;empty.checked=!!d.empty;changePosition(d,value?[]:d.pins,()=>{d.empty=value})};
 if(!d.model)continue;
 const select=$('outlet-'+d.id);
 select.innerHTML=Object.entries(outletSpecs).map(([model,s])=>'<option value="'+model+'">'+model+' · '+s.rating+'</option>').join('');
 select.onchange=()=>{const model=select.value;select.value=d.model;if(!d.empty&&Object.hasOwn(outletSpecs,model))changePosition(d,outletSpecs[model].pins,()=>configureOutlet(d,model))};
}
const pos=Object.fromEntries(slots.map(({id,x,y})=>[id,[x,y+10]]));
// The lower panel entry crosses the gap at the upper left side of box W.
const lowerEntryY=boxes.get('W').y+39;
const router=WiringRouter.create(rows,boxes,ownerOf,lowerEntryY);
let tracedWire=null;
let filterColor='all',filterConduit='all',filterSource='all';
const conduitKey=(a,b)=>[a,b].sort().join('|');
const conduitList=[['P','1'],['P','W']];
for(const row of rows)for(let c=0;c<row.length-1;c++)conduitList.push([row[c],row[c+1]]);
for(let r=0;r<rows.length-1;r++)for(let c=0;c<rows[r].length;c++)conduitList.push([rows[r][c],rows[r+1][c]]);
const boxLabel=id=>id==='P'?'Panel':'Caja '+id;
$('filter-color').innerHTML='<option value="all">Todos los colores</option>'+colorOptions('auto').replace(' selected','');
$('filter-conduit').innerHTML='<option value="all">Todos los conductos</option>'+conduitList.map(([a,b])=>'<option value="'+conduitKey(a,b)+'">'+boxLabel(a)+' ↔ '+boxLabel(b)+'</option>').join('');
function installedThrough(wire,key){
 const nodes=wire[4]?.nodes||[];
 return nodes.slice(1).some((node,i)=>conduitKey(nodes[i],node)===key&&!wire[3]?.includes(i+1));
}
function visibleWire(wire){return (filterColor==='all'||(wire[2]||'auto')===filterColor)&&(filterConduit==='all'||installedThrough(wire,filterConduit))&&(filterSource==='all'||wire.slice(0,2).includes(filterSource));}
function resetFilters(){filterColor=filterConduit=filterSource='all';}
function chooseWire(index,{reset=false}={}){
 const wire=wires[index];if(!wire){tracedWire=null;render();return}
 if(reset&&!visibleWire(wire))resetFilters();
 tracedWire=wire;pick=meterPair=null;
 $('second').value='';feedback='Conductor C'+(index+1)+' seleccionado.';
 render();
}
function clearWire(){tracedWire=null;resetFilters();render()}
function wireSnapshot(){return {wires:JSON.parse(JSON.stringify(wires)),selected:wires.indexOf(tracedWire)}}
function recordWireEdit(){undoStack.push(wireSnapshot());if(undoStack.length>60)undoStack.shift();redoStack=[]}
function restoreWireSnapshot(snapshot,message){wires=snapshot.wires;tracedWire=wires[snapshot.selected]||null;resetFilters();pick=meterPair=null;fault='';$('second').value='';feedback=message;render()}
function changeWireColor(index,color){
 if(live||!wires[index]||!Object.hasOwn(wireColors,color))return;
 if((wires[index][2]||'auto')===color)return;recordWireEdit();wires[index][2]=color;if(!visibleWire(wires[index]))resetFilters();
 feedback='Color del conductor C'+(index+1)+' actualizado.';render();
}
function removeWire(index){
 if(live||!wires[index])return;
 recordWireEdit();const removed=wires[index];wires.splice(index,1);
 if(tracedWire===removed)tracedWire=null;
 feedback='Conductor C'+(index+1)+' retirado.';render();
}
function updateWireTools(prefix,wire,index){
 const panel=$(prefix==='inspect'?'inspect-wire-tools':'selected-wire-tools');
 const info=$(prefix==='inspect'?'inspect-wire-info':'selected-wire-info');
 const select=$(prefix==='inspect'?'inspect-wire-edit-color':'selected-wire-color');
 const remove=$(prefix==='inspect'?'inspect-wire-remove':'selected-wire-remove');
 const clear=$(prefix==='inspect'?'inspect-wire-clear':'selected-wire-clear');
 panel.hidden=!wire;
 if(!wire)return;
 const sections=conductorSections(wire),missing=wire[3]||[];
 info.textContent='C'+(index+1)+' · '+wire[0]+' → '+wire[1]+' · '+(sections.length-missing.length)+'/'+sections.length+' tramos · '+(missing.length?'Abierto':'Completo');
 select.innerHTML=colorOptions(wire[2]||'auto');select.disabled=remove.disabled=live;
 select.onchange=()=>changeWireColor(index,select.value);remove.onclick=()=>removeWire(index);clear.onclick=clearWire;
 if(prefix==='main'){$('selected-wire-sections').disabled=live;$('selected-wire-sections').onclick=()=>{sectionEditor.open=true;render()}}
}
for(const [id,set] of [['filter-color',v=>filterColor=v],['filter-conduit',v=>filterConduit=v],['filter-source',v=>filterSource=v]]){
 $(id).onchange=e=>{set(e.target.value);if(tracedWire&&!visibleWire(tracedWire))tracedWire=null;render()};
}
$('reset-filters').onclick=()=>{resetFilters();tracedWire=null;render()};

let labView=true,flowSpeed=1,flowValues=true,flowPaused=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
$('panel-view').onchange=()=>{labView=$('panel-view').value==='lab';render()};
function syncFlowControls(){
 const svg=$('diagram');
 $('flow-controls').hidden=!labView;
 $('flow-pause').textContent=flowPaused?'Reanudar animación':'Pausar animación';
 $('flow-pause').setAttribute('aria-pressed',String(flowPaused));
 $('flow-speed').value=String(flowSpeed);$('flow-values').checked=flowValues;
 if(flowPaused)svg.pauseAnimations?.();else svg.unpauseAnimations?.();
}
$('flow-pause').onclick=()=>{flowPaused=!flowPaused;syncFlowControls()};
$('flow-speed').onchange=e=>{flowSpeed=Number(e.target.value);render()};
$('flow-values').onchange=e=>{flowValues=e.target.checked;render()};
const meterNumber=value=>value===null?'—':Number(value.toFixed(3)).toLocaleString('es-PR',{maximumFractionDigits:3});
const connectedWires=()=>wires.filter(wire=>!wire[3]?.length);
const pathData=points=>points.map(([x,y],i)=>(i?'L':'M')+x+' '+y).join(' ');
function displayColor(wire){
 const [a,b,color]=wire;
 if(wireColors[color]?.[1])return wireColors[color][1];
 if([a,b].some(t=>/\.(T|G)$/.test(t)))return '#a5d67f';
 if([a,b].some(t=>/\.(N|N2|NS)$/.test(t)))return '#e6edf2';
 let hash=0;for(const ch of [a,b].sort().join('|'))hash=(hash*31+ch.charCodeAt(0))>>>0;
 return palette[hash%palette.length];
}
const sectionEditor=$('wire-sections');
$('wire-route').onchange=()=>chooseWire(Number($('wire-route').value),{reset:true});
function portCapacity(k){return ConnectionPorts.capacity(k,spliceStyles,spliceSizes)}
function portEntry(k,slot){return portIndex.get(k)?.get(slot)}
function portOffset(k,slot){
 if(!Number.isInteger(slot)||slot<0||slot>=portCapacity(k))return [0,0];
 const cap=portCapacity(k);
 if(ConnectionPorts.splice(k))return [(slot-(cap-1)/2)*(spliceStyles[k]==='lever'?7:4),0];
 if(ConnectionPorts.bus(k))return [0,(slot-(cap-1)/2)*2];
 return [0,0];
}
function conductorSections(wire){
 const [a,b]=wire,ports=wire[4]?.ports||[];
 return ConnectionPorts.shift(router.sections(wire,pos),portOffset(a,ports[0]),portOffset(b,ports[1]))
}
function freePort(k,requested=null){return ConnectionPorts.next(portIndex,k,strictConnections?portCapacity(k):Infinity,requested)}
function capacityMessage(k){return name(k)+' no tiene entradas libres. Elige otro borne o un empalme disponible.'}
function choosePhysicalPort(k,slot){
 if(mode==='select'){const entry=portEntry(k,slot);if(entry)chooseWire(entry.index,{reset:true});return}
 if(mode==='meter'){terminal(k);return}
 if(live)return;
 if(portEntry(k,slot)||freePort(k,slot)===null){feedback='Entrada '+(slot+1)+' ocupada o no disponible en '+name(k)+'.';render();return}
 if(!pick){pick=k;pickPort={k,slot};feedback='Entrada '+(slot+1)+' seleccionada. Elige el destino.';render()}
 else if(pick===k){cancelPlacement()}
 else pair(pick,k,slot);
}
function portSummary(k){
 const count=portIndex.get(k)?.size||0,cap=portCapacity(k),overflow=ConnectionPorts.issues(new Map([[k,portIndex.get(k)||new Map()]]),spliceStyles,spliceSizes)[0];
 return {count,cap,overflow,slots:Array.from({length:Math.min(64,Math.max(cap,...[...(portIndex.get(k)?.keys()||[])].map(n=>n+1)))},(_,slot)=>{
  const entry=portEntry(k,slot);return {slot,occupied:!!entry,installed:!!entry?.installed,color:entry?displayColor(entry.wire):null,index:entry?.index,selected:pick===k&&pickPort?.k===k&&pickPort.slot===slot,overflow:slot>=cap}
 })}
}


function toggleSection(index){
 if(live||!tracedWire||!wires.includes(tracedWire))return;
 const sections=conductorSections(tracedWire);
 if(!sections[index])return;
 const missing=new Set(tracedWire[3]);
 const install=missing.delete(index);
 if(!install)missing.add(index);
 recordWireEdit();tracedWire[3]=[...missing];if(!visibleWire(tracedWire))resetFilters();
 meterPair=null;
 feedback=(install?'Tramo añadido: ':'Tramo retirado: ')+sections[index].label+'. '+(missing.size?'El cable está abierto.':'El cable tiene continuidad.');
 render();
 $('section-options').querySelector('[data-section="'+index+'"]')?.focus({preventScroll:true});
}

function name(k){if(k.endsWith('.G'))return 'Caja '+ownerOf(k)+' · tornillo verde de puesta a tierra';if(junctions.includes(k))return 'Empalme '+k+' · '+(ownerOf(k)==='P'?'panel':'caja '+ownerOf(k));if(labels[k])return 'Alimentación · '+labels[k];let [id,p]=k.split('.');const d=deviceList.find(dev=>dev.id===id);return id+' · '+(d.model||switchSpecs[d.type]?.label||titles[d.type])+' · '+p+' · '+terminalName(d,p)}
function options(el){el.innerHTML='<option value="">Elegir terminal…</option>'+allTerminals().map(k=>'<option value="'+k+'">'+name(k)+'</option>').join('')}
function refreshOptions(){options($('first'));options($('second'))}

const txt=(x,y,t,size=12,color='#cedce6',anchor='start',weight=500)=>'<text x="'+x+'" y="'+y+'" fill="'+color+'" font-family="Arial,sans-serif" font-weight="'+weight+'" font-size="'+size+'" text-anchor="'+anchor+'">'+t+'</text>';
const rect=(x,y,w,h,fill,stroke='none',r=5)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+fill+'" stroke="'+stroke+'" rx="'+r+'"/>';
function pin(k,x,y,label,side=false){
 pos[k]=[x,y];const capacity=portCapacity(k),summary=portSummary(k);
 const c=k.endsWith('.T')?'#a9d888':k.endsWith('.N')?'#f0f1e9':'#ebba76';
 let art='';
 if(ConnectionPorts.bus(k)){
  art=rect(x-4,y-14,8,28,'#78878d','#aebbc4',3);
  for(let n=0;n<capacity;n++){const [,dy]=portOffset(k,n),entry=portEntry(k,n);art+='<circle cx="'+x+'" cy="'+(y+dy)+'" r="1.4" fill="'+(entry?.installed?displayColor(entry.wire):'#253440')+'" stroke="'+(entry?'#d8e5df':'#a8b3bc')+'" stroke-width=".5"/>'}
 }else{
  art='<circle cx="'+x+'" cy="'+y+'" r="7" fill="#b49b6a" stroke="'+c+'" stroke-width="2"/><path d="M'+(x-3)+' '+(y+3)+'l6 -6" stroke="#354345" stroke-width="2"/>';
  if(summary.count)art+='<circle cx="'+x+'" cy="'+y+'" r="8.5" fill="none" stroke="'+(summary.overflow?'#f28070':'#92c4a4')+'" stroke-width="1.2"/>';
 }
 return '<g class="terminal" role="button" tabindex="0" aria-label="'+name(k)+'" data-pin="'+k+'">'+rect(x-15,y-18,30,36,'transparent')+art+'<circle class="dot" cx="'+x+'" cy="'+y+'" r="8" fill="transparent" stroke="'+(pick===k?'#c9ff76':'transparent')+'" stroke-width="2"/>'+(!side?txt(x,y-12,label,12,'#d7e2e7','middle',600):'')+'</g>';
}
// Positions are relative to the device body, with the marking beside its screw.
const mounts={
 lamp:{H:[110,70],N:[42,70],T:[42,115]},
 single:{'1':[110,65],'2':[110,103],T:[42,115]},
 three:{C:[42,65],V1:[110,65],V2:[110,103],T:[42,115]},
 four:{A1:[42,60],A2:[110,60],B1:[42,95],B2:[110,95],T:[76,120]},
 dual:{L:[42,68],S1:[110,65],S2:[110,103],T:[42,115]},
 triple:{L:[42,68],S1:[110,52],S2:[110,83],S3:[110,114],T:[42,115]},
 pilot:{'1':[110,65],'2':[110,103],N:[42,65],T:[42,115]},
 bipolar:{L1:[42,60],L2:[110,60],S1:[42,95],S2:[110,95],T:[76,120]},
 outlet:{H:[110,59],H2:[110,94],N:[42,59],N2:[42,94],T:[76,120]},
 '240':{X:[42,62],Y:[110,62],N:[110,102],T:[42,113]}
};
const terminalNames={H:'Fase',H2:'Fase · segundo tornillo',N:'Neutro',N2:'Neutro · segundo tornillo',T:'Tierra del equipo',C:'Común',V1:'Viajero 1',V2:'Viajero 2',A1:'Par A · 1',A2:'Par A · 2',B1:'Par B · 1',B2:'Par B · 2',X:'Línea X',Y:'Línea Y',L:'Alimentación común',L1:'Línea 1',L2:'Línea 2',S1:'Salida 1',S2:'Salida 2',S3:'Salida 3'};
function terminalName(d,p){
 if(outletSpecs[d.model]?.gfci&&p!=='T')return ({H:'LINE · fase',N:'LINE · neutro',HS:'LOAD · fase',NS:'LOAD · neutro'})[p];
 if(d.type==='lamp'&&lamps[d.id].type==='inc'&&p!=='T')return p==='H'?'Fase · contacto central':'Neutro · casquillo roscado';
 if(d.type==='pilot'&&(p==='1'||p==='2'))return p==='1'?'Entrada':'Salida conmutada';
 return terminalNames[p]||'Contacto '+p;
}
function material(id,colors){
 const stops=colors.map((color,i)=>'<stop offset="'+(i*100/(colors.length-1))+'%" stop-color="'+color+'"/>').join('');
 return '<linearGradient id="'+id+'" x2="0.9" y2="0.65">'+stops+'</linearGradient>';
}
const deviceMaterials=[
 material('steel',['#889296','#f4f6ee','#a8afb0','#dadecf','#5c6668']),
 material('bakelite',['#6b6863','#3b3835','#252423','#131413']),
 material('ivory',['#fffef2','#f2eedf','#ded9c9','#b4afa2']),
 material('lever',['#aaa798','#fffdf1','#e2decf','#8a887c']),
 material('brass',['#826734','#ffdf93','#c39949','#785629']),
 material('glass',['#657a86','#e2ece9','#94a6ab','#556d78']),
 material('opal',['#e7ece4','#fffef2','#d9dfdc','#a4afb0']),
 material('litGlass',['#e5a84c','#fffbd0','#ffe699','#e2ab54'])
].join('')+'<radialGradient id="halo"><stop stop-color="#fff2a4" stop-opacity=".65"/><stop offset="1" stop-color="#ffd981" stop-opacity="0"/></radialGradient>';
function yoke(){
 return '<path d="M52 32h48v10h-4v65h4v22H52v-22h4V42h-4z" fill="url(#steel)" stroke="#657074"/>'+
 [37,124].map(y=>rect(69,y-2.4,14,4.8,'#314048','#9da9a8',2)).join('')+
 rect(39,49,74,65,'url(#bakelite)','#111b20',6);
}
function receptacleFace(d){
 const ground='<path d="M-4 4a4 4 0 0 1 8 0v3h-8z" fill="#202223"/>';
 if(outletSpecs[d.model]?.locking)return yoke()+'<circle cx="76" cy="82" r="30" fill="url(#bakelite)" stroke="#a7a79b"/>'+d.pins.map((p,i)=>'<path transform="rotate('+i*360/d.pins.length+' 76 82)" d="M62 69q7 -8 17 -8v5" fill="none" stroke="#080909" stroke-width="4"/>').join('');
 if(d.type==='outlet'){
  let face=rect(51,45,50,67,'url(#ivory)','#ada99f',5);
  for(const y of [62,94])face+='<g transform="translate(76 '+y+')"><path d="M-21 -9q4 -7 12 -7H9q10 0 12 8v13q-4 8 -13 8H-8q-10 0 -13 -8z" fill="url(#ivory)" stroke="#9e9b92"/><path d="M-10 -9v9 M10 -8v8" stroke="#252627" stroke-width="3.7"/>'+(d.model.includes('5-20R')?'<path d="M-15 -5h6" stroke="#252627" stroke-width="3.3"/>':'')+ground+'</g>';
  if(outletSpecs[d.model]?.gfci)face+=rect(60,73,32,10,'#c9c7bd','#777',1)+txt(76,80,'TEST / RESET',5,'#333','middle');
  if(d.model.endsWith(' TR')||d.model.endsWith(' WR'))face+=txt(76,80,d.model.slice(-2),6,'#494a45','middle');
  return yoke()+rect(40,59,4,35,'url(#steel)')+rect(108,59,4,35,'url(#brass)')+face;
 }
 const four=d.pins.includes('N'),is20=d.model==='6-20R';
 let blades=four?'<path d="M-15 -3v12 M15 -3v12 M0 11v9'+(d.model==='14-30R'?'h5':'')+'" stroke="#080909" stroke-width="4"/><path d="M-4 -12v-3a4 4 0 0 1 8 0v3z" fill="#080909"/>':'<path d="M-17 -6h11 M6 -6h11'+(is20?' M-11 -11v10':'')+'" stroke="#080909" stroke-width="4"/>'+ground;
  return yoke()+'<g transform="translate(76 80)"><circle r="30" fill="url(#bakelite)" stroke="#96948a" stroke-width="2"/><circle r="26" fill="none" stroke="#595952"/>'+blades+'</g>';
}
function switchFace(d,pilotLit){
 const count=switchSpecs[d.type].keys||1;
 let face=yoke()+rect(53,45,46,68,'url(#ivory)','#b6b2a5',4);
 if(switchSpecs[d.type].base){face+=rect(56,49,40,58,'url(#lever)','#9c998d',4)+rect(58,switches[d.id]?51:100,36,4,'#aba799','none',1)}else if(count>1){
  const height=57/count;
  for(let n=1;n<=count;n++){const top=49+(n-1)*height,on=switches[d.id+':'+n];
   face+=rect(56,top,40,height-2,'#706e63','#c7c3b6',2)+rect(58,top+(on?3:1),36,height-6,'url(#lever)','#b2afa1',2);
  }
 }else{
  const on=switches[d.id],base=on?76:87,tip=on?59:100;
  face+=rect(65,58,22,44,'#77766e','#c7c3b8',5)+'<path d="M67 '+base+'l3 -4h12l3 4 -2 '+(tip-base)+'h-14z" fill="url(#lever)" stroke="#74746a"/>'+rect(69,tip-2,14,4,'#ede9db','#ada99d',2);
  if(d.type==='pilot')face+=rect(63,48,26,8,pilotLit?'#ffbd43':'#884c2e','#744832',4);
 }
 return face;
}
// Relative light output, with a display floor of 0.01% of nominal flux.
function incandescentOutput(volts){
 const ratio=Math.max(0,volts||0)/120;
 const flux=ratio**3.4;
 return flux<0.0001?0:flux;
}
function lightLabel(flux){
 if(!flux)return 'Sin luz visible';
 const percent=flux*100;
 return 'Luz estimada: '+(percent<1?'<1':Math.round(percent))+' %';
}
// Illustrative 120 V equipment profiles. Restart requires a higher voltage than sustaining operation.
const lightStates={};
function lampResponse(tech,volts,previous){
 if(volts===null||volts<=0)return {flux:0,status:volts===null?'Sin referencia':'Sin luz visible'};
 if(tech==='inc'||tech==='halogen'){
  const flux=incandescentOutput(volts);
  return {flux,status:lightLabel(flux)};
 }
 const ballast=tech==='fluor'||tech==='tube';
 if(volts>132)return {flux:0,unknown:true,status:'Fuera del rango modelado'};
 const operating=previous?.tech===tech&&previous.flux>0;
 if(volts<(operating?100:108))return {flux:0,status:ballast?'Sin encendido · balastro':'Controlador sin salida'};
 const flux=ballast?Math.min(1,volts/120)**2:Math.min(1,(volts-95)/13);
 return {flux,status:lightLabel(flux)};
}
function lampFace(tech,flux){
 const brightness=Math.sqrt(Math.min(1,flux)),on=flux>0;
 const shade=!on?'url(#opal)':brightness>=1?'url(#litGlass)':'rgb('+Math.round(130+125*brightness)+','+Math.round(105+130*brightness)+','+Math.round(85+95*brightness)+')';
 let art='<ellipse cx="76" cy="109" rx="34" ry="13" fill="url(#steel)" stroke="#667579"/><ellipse cx="76" cy="106" rx="29" ry="10" fill="url(#ivory)" stroke="#a1a397"/>';
 if(on)art+='<ellipse cx="76" cy="72" rx="42" ry="42" opacity="'+brightness+'" fill="url(#halo)"/>';
 if(['tube','ledtube','panel','down','flood','halogen'].includes(tech)){
  const lens=on?shade:'url(#opal)';
  if(tech==='tube'||tech==='ledtube')return art+rect(45,64,62,22,'url(#steel)','#9aa1a5',4)+rect(47,68,58,6,lens,'#8c9697',3)+(tech==='tube'?rect(47,77,58,6,lens,'#8c9697',3):'');
  if(tech==='down'||tech==='halogen')return art+'<ellipse cx="76" cy="71" rx="29" ry="24" fill="url(#steel)" stroke="#888"/><ellipse cx="76" cy="71" rx="22" ry="18" fill="'+lens+'" stroke="#ddd"/>'+(tech==='halogen'?'<circle cx="76" cy="71" r="6" fill="#c6a466"/>':'');
  return art+rect(44,54,64,43,tech==='panel'?'url(#steel)':'url(#bakelite)','#90999b',4)+rect(49,59,54,33,lens,'#929998',3);
 }
 if(tech==='fluor'){
  art+=rect(64,88,24,19,'url(#ivory)','#969b98',4);
  for(const xx of [61,77])art+='<path d="M'+xx+' 89V53q0 -11 10 -11 3 0 3 7v40" fill="none" stroke="#909898" stroke-width="8"/><path d="M'+xx+' 89V53q0 -11 10 -11 3 0 3 7v40" fill="none" stroke="'+shade+'" stroke-width="5.5"/>';
 }else{
  art+=rect(65,86,22,20,'url(#steel)','#686f71',4);
  for(let n=0;n<4;n++)art+='<path d="M66 '+(91+3*n)+'l20 -2" stroke="#627176" stroke-width="1.5"/>';
  if(tech==='inc'){
   const bulb='M66 90c-1 -12 -14 -17 -14 -33a24 24 0 0 1 48 0c0 16 -13 21 -14 33z';
   const filament='M71 89l-5 -25 4 3 3 -3 4 3 3 -3 5 2 -5 23';
   art+='<path d="'+bulb+'" fill="url(#glass)" stroke="#d9e4dc"/>';
   if(on)art+='<path d="'+bulb+'" fill="url(#litGlass)" opacity="'+brightness+'"/>';
   art+='<path d="'+filament+'" fill="none" stroke="#796246" stroke-width="1.5"/>';
   if(on){
    const green=Math.round(64+185*brightness),blue=Math.round(20+190*brightness);
    art+='<path d="'+filament+'" fill="none" stroke="rgb(255,'+green+','+blue+')" opacity="'+Math.sqrt(brightness)+'" stroke-width="2"/>';
   }
   art+='<path d="M59 56q0 -12 11 -16" fill="none" stroke="#fff" opacity=".7" stroke-width="3"/>';
  }
  else art+='<path d="M52 65a24 26 0 0 1 48 0q0 4 -4 6H56q-4 -2 -4 -6z" fill="'+shade+'" stroke="#dce4dd"/><path d="M55 70h42l-12 20H67z" fill="url(#ivory)" stroke="#a4a9a4"/>';
 }
 return art;
}
function body(d,x,y,v,pilotLit){
 let artwork=d.model?receptacleFace(d):d.type==='lamp'?lampFace(lamps[d.id].type,lightStates[d.id].flux):switchFace(d,pilotLit);
 return '<g transform="translate('+x+' '+y+')" aria-hidden="true">'+artwork+'</g>';
}
function screw(d,p,x,y){
 const mount=mounts[switchSpecs[d.type]?.base||d.type];
 const [dx,dy]=mount[p==='HS'?'H2':p==='NS'?'N2':p],cx=x+dx,cy=y+dy,key=d.id+'.'+p;
 pos[key]=[cx,cy];
 if(d.type==='lamp'&&lamps[d.id].type!=='inc'&&p!=='T'){
  const end=cx+(dx<76?-15:15),insulation=p==='N'?'#f0eee4':'#202224';
  pos[key]=[end,cy];
  return '<g class="terminal" role="button" tabindex="0" data-pin="'+key+'" aria-label="'+name(key)+'"><title>'+name(key)+'</title>'+rect(end-14,cy-15,28,30,'transparent')+'<path d="M'+(dx<76?x+57:x+94)+' '+(cy+4)+' L'+cx+' '+cy+' H'+end+'" fill="none" stroke="'+insulation+'" stroke-width="5"/><circle class="dot" cx="'+end+'" cy="'+cy+'" r="5" fill="#d7975f" stroke="'+(pick===key?'#c9ff76':'#e9be97')+'"/>'+txt(end,cy-11,p,11,'white','middle',700)+'</g>';
 }
 const fill=p==='T'?'#73bb72':p.startsWith('N')?'#dfE6e8':p==='C'?'#303235':'#d9ad60';
 const right=dx>=76,mark=p==='N2'?'N₂':p==='H2'?'H₂':p;
 return '<g class="terminal" role="button" tabindex="0" data-pin="'+key+'" aria-label="'+name(key)+'"><title>'+name(key)+'</title>'+rect(cx-13,cy-13,26,26,'transparent')+'<circle class="dot" cx="'+cx+'" cy="'+cy+'" r="7" fill="'+fill+'" stroke="'+(pick===key?'#c9ff76':'#d7e1df')+'" stroke-width="'+(pick===key?4:1.4)+'"/><path d="M'+(cx-3)+' '+(cy+3)+' l6 -6" stroke="'+(p==='C'?'#fff':'#354345')+'" stroke-width="2"/>'+txt(cx+(right?11:-11),cy+4,mark,12,'white',right?'start':'end',700)+'</g>';
}
let reportActive=false,diagnosticKey=null,diagnosticIssues=[],diagnosticFocus=null;
const issueKey=issue=>issue.code+'|'+issue.message+'|'+issue.pins.join(',');
function updateDiagnostics(result){
 const panel=$('diagnosis');panel.hidden=!reportActive;
 $('check-circuit').setAttribute('aria-expanded',String(reportActive));
 $('check-circuit').textContent=reportActive?'Ocultar diagnóstico':'Comprobar circuito';
 diagnosticIssues=reportActive?CircuitDiagnostics.collect(result,wires,ConnectionPorts.issues(portIndex,spliceStyles,spliceSizes)):[];
 diagnosticFocus=diagnosticIssues.find(i=>issueKey(i)===diagnosticKey)||null;
 if(!diagnosticFocus)diagnosticKey=null;
 if(!reportActive)return;
 const critical=diagnosticIssues.filter(i=>i.severity==='fault').length,review=diagnosticIssues.length-critical;
 $('diagnosis-summary').innerHTML='<div class="diagnostic-heading"><strong>'+(critical?(fault?'Protección simulada activada':'Fallos que impiden energizar'):review?'Revisa el circuito':wires.length?'Sin anomalías detectadas':'Tablero sin cableado')+'</strong><span>'+critical+' '+(critical===1?'fallo':'fallos')+' · '+review+' '+(review===1?'aviso':'avisos')+'</span></div><p>Evaluación didáctica del estado actual de los interruptores. No certifica una instalación real.</p>';
 $('diagnosis-results').innerHTML=diagnosticIssues.map((issue,index)=>{
  const picked=diagnosticFocus===issue,boxes=[...new Set(issue.pins.map(ownerOf))],label=issue.severity==='fault'?'Fallo':'Aviso';
  return '<article class="diagnostic-item '+issue.severity+(picked?' focused':'')+'"><div><span class="diagnostic-level">'+label+'</span><strong>'+issue.message+'</strong><p>'+issue.guidance+'</p>'+(issue.indices.length?'<p class="diagnostic-refs">Conductores: '+issue.indices.map(i=>'C'+(i+1)).join(' · ')+'</p>':'')+'</div><div class="diagnostic-actions"><button type="button" data-diagnose="'+index+'" aria-pressed="'+picked+'">'+(picked?'Quitar resaltado':'Localizar en el panel')+'</button>'+boxes.map(b=>'<button type="button" data-diagnose-box="'+b+'">'+boxLabel(b)+'</button>').join('')+(issue.code==='open-wire'&&!live?'<button type="button" data-diagnose-edit="'+issue.indices[0]+'">Editar tramos</button>':'')+'</div></article>';
 }).join('');
}
$('check-circuit').onclick=()=>{reportActive=!reportActive;diagnosticKey=null;render()};
$('diagnosis-results').onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.diagnose!==undefined){
  const issue=diagnosticIssues[+b.dataset.diagnose];if(!issue)return;
  diagnosticKey=diagnosticKey===issueKey(issue)?null:issueKey(issue);
  if(diagnosticKey){tracedWire=null;resetFilters();pick=meterPair=null;feedback='Localización: '+issue.message}
  render();$('diagnosis-results').querySelector('[data-diagnose="'+b.dataset.diagnose+'"]')?.focus({preventScroll:true});
 }else if(b.dataset.diagnoseBox)inspector.open(b.dataset.diagnoseBox);
 else if(b.dataset.diagnoseEdit!==undefined&&!live){sectionEditor.open=true;chooseWire(+b.dataset.diagnoseEdit,{reset:true})}
};
$('spliceTarget').innerHTML=[...slots].sort((a,b)=>a.owner.localeCompare(b.owner)||a.number-b.number).map(s=>'<option value="'+s.id+'">'+(s.owner==='P'?'Panel':'Caja '+s.owner)+' · Empalme '+s.number+' ('+s.id+')</option>').join('');
$('spliceTarget').value='E1';
function syncSpliceControls(){
 const k=$('spliceTarget').value,style=spliceStyles[k]||'cap';
 $('spliceStyle').value=style;$('spliceStyle').disabled=live;
 $('splice-size').hidden=$('splice-size-label').hidden=style!=='lever';
 $('splice-size').value=String(spliceSizes[k]||3);$('splice-size').disabled=live;
 $('strict-connections').checked=strictConnections;$('strict-connections').disabled=live;
}
function configureSplice(k,style,size){
 if(live||!slotById.has(k)||!['cap','lever'].includes(style))return;
 const occupied=[...(portIndex.get(k)?.keys()||[])];
 if(size===undefined){size=spliceSizes[k]||3;if(style==='lever'&&occupied.some(slot=>slot>=size))size=[2,3,5].find(n=>occupied.every(slot=>slot<n))||5}
 if(![2,3,5].includes(size))return;
 const limit=style==='lever'?size:5;
 if(occupied.some(slot=>slot>=limit)){
  feedback=k+' · No puedes reducir el conector mientras haya entradas ocupadas fuera del nuevo tamaño.';render();return;
 }
 spliceStyles[k]=style;spliceSizes[k]=size;feedback=k+' · Conector actualizado.';render();
}
$('spliceTarget').onchange=syncSpliceControls;
$('spliceStyle').onchange=()=>configureSplice($('spliceTarget').value,$('spliceStyle').value);
$('splice-size').onchange=()=>configureSplice($('spliceTarget').value,'lever',Number($('splice-size').value));
$('strict-connections').onchange=()=>{if(!live){strictConnections=$('strict-connections').checked;feedback=strictConnections?'Conexiones individuales activadas.':'Modo libre de práctica: se admiten conexiones múltiples para estudiar errores.';render()}};
function spliceFace(s,count){
 const {id,x,y}=s,lever=spliceStyles[id]==='lever',cap=portCapacity(id),summary=portSummary(id);
 const description=name(id)+' · '+count+(count===1?' cable conectado':' cables conectados');
 const span=cap*7+4;
 let art=lever?rect(-span/2,-11,span,21,'#b5c1c4','#6c7a80',3):'<path d="M-11 8l3 -18q8 -6 16 0l3 18z" fill="#eba636" stroke="#92561e"/><path d="M-9 0l-5 5 5 2m18 -7l5 5 -5 2" fill="#d98823"/><path d="M-5 -8l-2 13m7 -15v15m5 -15l2 13" stroke="#ffe0a2"/><path d="M-10 8h20" stroke="#8f581b" stroke-width="3"/>';
 for(let n=0;n<cap;n++){
  const [dx]=portOffset(id,n),entry=portEntry(id,n),color=entry&&entry.installed?displayColor(entry.wire):'#25343f';
  if(lever)art+=rect(dx-2.8,-9,5.6,12,'#ff8e22','#b25a12',1.5)+rect(dx-2.6,5,5.2,5,'#303b42','#89969a',1);
  // On the cap these are separated wire tails beneath the common housing,
  // not claimed to be distinct electrical terminals.
  art+='<circle cx="'+dx+'" cy="10" r="'+(lever?2.1:1.7)+'" fill="'+color+'" stroke="'+(entry?.installed?'#d9e6df':entry?'#e5bc78':'#6e7d80')+'" stroke-width=".7"/>';
 }
 const badge=summary.overflow?'#a14f3f':'#172a39',badgeText=summary.overflow?count+'!':String(count);
 return '<g transform="translate('+x+' '+y+')" class="terminal" role="button" tabindex="0" data-pin="'+id+'" aria-label="'+description+'"><title>'+description+' · '+(lever?'Palanca · '+cap+' entradas':'Capuchón · haz común')+'</title>'+rect(-22,-15,44,39,'transparent')+art+rect(-15,-33,30,17,badge,'#829aa5',6)+txt(0,-20,badgeText,13,'#fff','middle',700)+'<circle class="dot" cx="0" cy="10" r="2.6" fill="transparent" stroke="'+(pick===id?'#c9ff76':'transparent')+'" stroke-width="2"/>'+txt(-22,3,id,10,'white','end')+'</g>';
}
function boxGround(id,x,y){
 const k=id+'.G';pos[k]=[x,y];
 return '<g class="terminal" tabindex="0" role="button" data-pin="'+k+'" aria-label="'+name(k)+'"><title>'+name(k)+'</title>'+rect(x-22,y-12,45,25,'transparent')+'<circle cx="'+x+'" cy="'+y+'" r="10" fill="url(#steel)"/><circle class="dot" cx="'+x+'" cy="'+y+'" r="7.5" fill="#328751" stroke="'+(pick===k?'#c9ff76':'#96dda6')+'"/><path d="M'+(x-4)+' '+(y+3)+'l8 -6" stroke="#123b25" stroke-width="2"/>'+txt(x+13,y+4,'⏚',13,'#baf3bf')+'</g>';
}
function render(){
 router.prepare(wires);portIndex=ConnectionPorts.allocate(wires);if(!pick)pickPort=null;
 const complete=connectedWires();
 const result=solve(complete,switches,junctions,lamps);
 if(live&&result.faults.length){live=false;fault=result.faults.join(' ');feedback='Tablero desenergizado por la protección simulada.'}
 updateDiagnostics(result);
 const svg=$('diagram');let base='<defs>'+deviceMaterials+'<pattern id="grid" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.9" fill="#354959"/></pattern></defs>'+rect(0,0,1176,728,'url(#grid)')+txt(18,28,'ACOMETIDA',11,'#a8b8c5')+txt(194,28,'VISTA DE CABLEADO',11,'#a8b8c5');
 let total=0,unknownPower=false;
 for(const id of lampIds){
  const volts=result.readings[id],tech=lamps[id].type;
  lightStates[id]={tech,...lampResponse(tech,live?volts:0,lightStates[id])};
  const filament=tech==='inc'||tech==='halogen';
  const power=live&&volts!==null?lamps[id].watts*(filament?(volts/120)**2:lightStates[id].flux):0;
  total+=power;
  if(lightStates[id].unknown)unknownPower=true;
  $('power-'+id).textContent=(lightStates[id].unknown?'Consumo indeterminado':'Consumo estimado: '+Number(power.toFixed(2))+' W')+' · '+lightStates[id].status;
  $('lamp-'+id).disabled=live;
 }
 $('total-lamps').textContent=unknownPower?'Consumo total indeterminado · Hay una luminaria fuera del rango modelado.':'Consumo total de las luminarias: '+Number(total.toFixed(2))+' W';
 let pins='',controls='';
 const boxOpen=(id,x,y,w,h)=>'<g class="box-open" data-box="'+id+'" role="button" tabindex="0" aria-label="Ampliar '+(id==='P'?'panel de alimentación':'caja '+id)+'"><title>Ampliar '+(id==='P'?'panel':'caja '+id)+'</title><rect class="box-open-target" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="5"/></g>';
 controls+=boxOpen('P',21,59,132,29);
 base+=rect(13,51,147,510,'#203343','#476171',9)+txt(28,79,'Panel 120/240 V',16,'#eff5f2','start',700)+txt(28,99,'FASE DIVIDIDA',10,'#abc1cc');
 ['P.1','P.2','P.3','P.4','P.N','P.T'].forEach((k,j)=>{let y=141+j*55;base+=rect(23,y-19,125,38,'#192b3a','#415666',5)+txt(32,y+5,labels[k],14,'#e3ecec','start',600);pins+=pin(k,133,y,'',true)});
 base+=txt(28,470,'C3–C4 · bipolar',12,'#aebfc8');
 base+=rect(160,175,31,20,'#304554','#718492',0);
 base+='<g><title>Conducto de entrada del panel a la caja W</title>'+rect(160,lowerEntryY-10,31,20,'#304554','#718492',0)+rect(160,lowerEntryY-12,4,24,'url(#steel)','#718492',1)+rect(187,lowerEntryY-12,4,24,'url(#steel)','#718492',1)+'</g>';
 rows.forEach((row,r)=>row.forEach((id,c)=>{let {x,y}=boxes.get(id),d=deviceList.find(dev=>dev.id===id),val=result.readings[id];
 $('empty-'+id).checked=!!d.empty;
 $('empty-'+id).disabled=live;
 if(d.model){$('outlet-'+id).value=d.model;$('outlet-'+id).disabled=live||d.empty}
 if(switchSpecs[d.type]){$('switch-box-'+id).disabled=live;$('type-'+id).disabled=!!d.empty;$('type-'+id).value=d.type}
 if(d.type==='lamp'){$('watts-'+id).disabled=!!d.empty;$('technology-'+id).disabled=!!d.empty}
 if(c<3)base+=rect(x+222,y+124,28,20,'#304554','#596b74',0);
 if(r<2)base+=rect(x+135,y+200,20,28,'#304554','#596b74',0);
 controls+=boxOpen(id,x+5,y+5,28,27);
 if(d.empty){base+=rect(x,y,222,200,'#192b39','#526779',8)+txt(x+15,y+25,id,14)+txt(x+78,y+69,'Sin dispositivo',13,'#acbeca','middle');return}
 base+=rect(x,y,222,200,'#213646','#577080',8)+rect(x+9,y+9,21,20,'#354f5f','none',4)+txt(x+19.5,y+24,id,14,'#d5f89f','middle',700)+txt(x+35,y+23,d.type==='lamp'?lampTypes[lamps[id].type].name:(d.model||switchSpecs[d.type]?.label||titles[d.type]),d.type==='240'?12:13,'#e0e9e9','start',600)+body(d,x,y,val,d.type==='pilot'&&live&&result.read(id+'.2',id+'.N')>1);
 if(['lamp','outlet','240'].includes(d.type)){base+=txt(x+78,y+154,live?(val===null?'Flotante':Math.round(val*10)/10+' V'):'— V',15,live&&val>0?'#d5f58e':'#b9c7d0','start',700)+txt(x+12,y+178,d.type==='lamp'?lamps[id].watts+' W · 120 V':d.model?outletSpecs[d.model].rating:'',11,'#96adbd')}
 if(outletSpecs[d.model]?.gfci){
  controls+='<g class="switchOp" role="button" tabindex="0" data-switch="gfci-'+id+'" aria-label="GFCI '+id+' '+(d.trip?'RESET':'TEST')+'">'+rect(x+16,y+137,58,24,'#354e58','#829987')+txt(x+45,y+153,d.trip?'RESET':'TEST',12,'white','middle')+'</g>';
 }
 if(d.type==='lamp'){
  const label=lightStates[id].status.replace('<','&lt;');
  base+=txt(x+12,y+194,label,11,'#f3d6a5');
 }
 if(switchSpecs[d.type]){
  const spec=switchSpecs[d.type],count=spec.keys||1;
  for(let n=1;n<=count;n++){
   const key=spec.keys?id+':'+n:id,on=!!switches[key];
   const state=spec.keys?n+(on?' ON':' OFF'):d.type==='four'?(on?'Cruzado':'Directo'):(switchSpecs[d.type].base||d.type)==='three'?(on?'C–V2':'C–V1'):(on?'Cerrado':'Abierto');
   const left=spec.keys?x+9+(n-1)*47:x+65,top=y+146,width=spec.keys?45:83;
   controls+='<g class="switchOp" role="button" tabindex="0" aria-pressed="'+on+'" data-switch="'+key+'" aria-label="Accionar interruptor '+id+(spec.keys?' tecla '+n:'')+'">'+rect(left,top,width,26,'#344e58','#738e86',4)+txt(left+width/2,top+17,state,12,'#d8f0cf','middle',700)+'</g>';
  }
  if(d.type==='pilot'){
   const lit=live&&(result.read(id+'.2',id+'.N')??0)>1;
   base+=txt(x+85,y+189,lit?'Piloto encendido':'Piloto apagado',10,lit?'#ffff89':'#b6c8cf','middle');
  }
  $('type-'+id).value=d.type;$('switch-box-'+id).disabled=live;
 }
 d.pins.forEach(p=>pins+=screw(d,p,x,y))
 }));
 const spliceCounts=new Map();
 let groundPins='';
 for(const [id,box] of boxes)groundPins+=boxGround(id,box.x+184,box.y+183);
 const routes=wires.map(conductorSections);
 for(const [index,[origin,destination,,missing=[]]] of wires.entries()){
  if(slotById.has(origin)&&!missing.includes(0))spliceCounts.set(origin,(spliceCounts.get(origin)||0)+1);
  if(slotById.has(destination)&&!missing.includes(routes[index].length-1))spliceCounts.set(destination,(spliceCounts.get(destination)||0)+1);
 }
 for(const s of slots)pins+=spliceFace(s,spliceCounts.get(s.id)||0);
 pins+=groundPins;
 syncSpliceControls();
 const routePicker=$('wire-route');
 const selected=wires.indexOf(tracedWire);
 if(selected<0)tracedWire=null;
 routePicker.innerHTML='<option value="-1">Todos los cables</option>'+wires.map(([a,b,,missing],i)=>'<option value="'+i+'">C'+(i+1)+' · '+a+' → '+b+(missing?.length?' · abierto':'')+'</option>').join('');
 routePicker.value=String(selected);routePicker.disabled=!wires.length;
 $('filter-color').value=filterColor;$('filter-conduit').value=filterConduit;$('filter-source').value=filterSource;
 const shown=wires.filter(visibleWire).length;
 $('filter-status').textContent=shown+' de '+wires.length+' conductores visibles. El filtro no cambia las conexiones eléctricas.';
 updateWireTools('main',tracedWire,selected);

 const editing=sectionEditor.open&&selected>=0&&!live;
 $('start-by-section').disabled=live;
 $('section-options').innerHTML=selected<0?'Selecciona un cable en «Seguir un cable».':routes[selected].map(({label},index)=>{
  const removed=tracedWire[3]?.includes(index);
  const action=removed?'Añadir':'Quitar';
  return '<button type="button" data-section="'+index+'" '+(live?'disabled':'')+'>'+action+' tramo '+(index+1)+' · '+label+'</button>';
 }).join('');
 $('flow-note').hidden=!labView;
 $('flow-controls').hidden=!labView;
 const meters=new Map(live&&labView?result.wireMeasurements().map((reading,index)=>[complete[index],reading]):[]);
 const flowing=[...meters].filter(([w,r])=>visibleWire(w)&&Number.isFinite(r.signedAmps)&&Math.abs(r.signedAmps)>1e-6&&(selected<0||w===tracedWire)).length;
 $('flow-status').textContent=live?(flowing?flowing+' '+(flowing===1?'conductor':'conductores')+' con corriente':'Sin corriente calculada en la vista'):'Tablero apagado';
 let markers='',topWire='',sectionTargets='',wireTargets='';
 let paths=wires.map((wire,j)=>{const [a,b,color,missing=[]]=wire;let col=displayColor(wire);
 const active=j===selected,problem=diagnosticFocus?.indices.includes(j);
 if(!visibleWire(wire))return '';
 const sections=routes[j];
 const installed=sections.map(({points},index)=>missing.includes(index)?'':pathData(points)).join(' ');
 const pts=sections.flatMap(({points})=>points);
 const path=missing.length?installed:pathData(pts);
 if(mode==='select'&&path.trim()){
  wireTargets+='<path class="wire-select-target" data-wire-index="'+j+'" role="button" tabindex="0" aria-pressed="'+active+'" aria-label="Seleccionar conductor C'+(j+1)+' · '+name(a)+' a '+name(b)+'" d="'+path+'"><title>C'+(j+1)+' · '+name(a)+' → '+name(b)+'</title></path>';
 }
 if(editing&&active){
  sectionTargets=sections.map(({points},index)=>{
   const sectionPath=pathData(points);
   return (missing.includes(index)?'<path class="section-gap" d="'+sectionPath+'"/>':'')+
    '<path class="section-target" data-board-section="'+index+'" d="'+sectionPath+'"><title>Tramo '+(index+1)+'</title></path>';
  }).join('');
 }
 if(labView&&!missing.length&&(active||selected<0&&meters.get(wire)?.amps>0.000001)){
  const reading=meters.get(wire)||{amps:0,voltage:0,watts:0,signedAmps:0};
  const label='C'+(j+1)+' · '+meterNumber(reading.amps)+' A · '+meterNumber(reading.voltage)+' V · '+meterNumber(reading.watts)+' W';
  const length=pts.slice(1).reduce((sum,[x,y],i)=>sum+Math.hypot(x-pts[i][0],y-pts[i][1]),0);
  const flow=live?CurrentFlow.markers(length,reading.signedAmps,{speed:flowSpeed}):[];
  const width=label.length*6.5+12,offset=(j%2?-1:1)*(16+12*(j%3));
  const badgeX=ownerOf(a)==='P'||ownerOf(b)==='P'?Math.max(-width/2,-100):-width/2;
  const badge=rect(badgeX,offset-9,width,18,'#152532','#94aeb7',4)+txt(badgeX+width/2,offset+4,label,11,'#fff','middle',600);
  if(flow.length)for(const marker of flow){
   const points=marker.points.map(n=>n.toFixed(4)).join(';');
   markers+='<g data-flow-wire="'+j+'" data-flow-direction="'+(reading.signedAmps>0?'forward':'reverse')+'" pointer-events="none"><title>'+label+'</title>'+
    '<animateMotion path="'+path+'" dur="'+marker.duration+'s" begin="0s" repeatCount="indefinite" calcMode="linear" keyPoints="'+points+'" keyTimes="0;0.5;1"/>'+
    '<circle r="5" fill="'+col+'" stroke="white" stroke-width="1.8"/>'+(flowValues&&marker.label?badge:'')+'</g>';
  }else if(active&&flowValues){
   const loc=CurrentFlow.along(pts,.5);
   markers+='<g pointer-events="none" transform="translate('+loc.join(' ')+')"><title>'+label+'</title>'+badge+'</g>';
  }
 }
 const line='<g pointer-events="none" opacity="'+(problem||selected<0||active?1:.16)+'"><title>C'+(j+1)+' · '+name(a)+' → '+name(b)+'</title>'+(problem?'<path class="diagnostic-path" d="'+path+'" fill="none" stroke="'+(diagnosticFocus.severity==='fault'?'#ff8e7c':'#ffdc80')+'" stroke-width="9" stroke-linecap="round"/>':'')+'<path d="'+path+'" fill="none" stroke="'+(active?'#fff':'#768491')+'" stroke-width="'+(active?6:3.6)+'"/><path d="'+path+'" fill="none" stroke="'+col+'" stroke-width="'+(active?4:2.2)+'" stroke-linejoin="round"/>'+(active&&!labView?'<path class="wire-trace" d="'+path+'" fill="none" stroke="'+(color==='blanco'?'#263844':'#fff')+'" stroke-width="1.6" stroke-dasharray="5 13"/>':'')+'</g>';
 if(active||problem){topWire+=line;return ''}
 return line}).join('');
 svg.innerHTML=base+paths+topWire+markers+wireTargets+sectionTargets+'<g id="wire-preview-layer" pointer-events="none"></g>'+controls+pins;
 decorateTerminals(svg);syncFlowControls();
 previewKey='';$('placement-preview').textContent='';
 
 $('power').textContent=live?'Desenergizar':'Energizar tablero';$('powerState').textContent=live?'ACTIVA':'APAGADA';$('powerState').style.background=live?'#c8ef9d':'#edf0eb';
 $('wire').className=mode==='wire'?'selected':'';$('meter').className=mode==='meter'?'selected':'';
 $('wire').setAttribute('aria-pressed',String(mode==='wire'));$('meter').setAttribute('aria-pressed',String(mode==='meter'));$('select-wire').setAttribute('aria-pressed',String(mode==='select'));
 $('wireColor').value=selectedColor;
 $('wire-palette').querySelectorAll('button').forEach(button=>{button.disabled=live||mode!=='wire';button.setAttribute('aria-pressed',String(button.dataset.color===selectedColor))});
 $('cancel-placement').disabled=!pick&&!meterPair;
 $('first').value=pick||'';$('first').disabled=$('second').disabled=mode==='select';$('connect').textContent=mode==='wire'?'Instalar conductor':'Medir tensión/voltaje';$('connect').disabled=mode==='select'||mode==='wire'&&live;
 $('selection').textContent=pick?'Origen: '+name(pick)+(pickPort?.k===pick?' · Entrada '+(pickPort.slot+1):'')+' · Selecciona el destino':mode==='wire'?(live?'Desenergiza para colocar conductores.':'Elige un color · Toca dos bornes o arrastra entre ellos.'):mode==='meter'?'Toca dos puntos para medir tensión/voltaje.':'Toca un conductor para destacar su recorrido o usa «Seguir un cable».';
 $('counter').textContent=wires.length+' conductores';$('undo').disabled=live||(!wires.length&&!undoStack.length);$('redo').disabled=live||!redoStack.length;
 $('feedback').textContent=feedback;
 $('meterValue').textContent='';if(meterPair){let [a,b]=meterPair,v=result.read(a,b);
 $('meterValue').textContent=(live?(v===null?'Sin referencia':Math.round(v*10)/10+' V'):'0 V · apagado')+' ('+meterPair.join(' ↔ ')+')'}
 $('wireColor').disabled=live||mode!=='wire';
 $('entries').innerHTML=wires.length?wires.map(([a,b,color],j)=>'<div>'+name(a)+' ↔ '+name(b)+' <select data-color="'+j+'" aria-label="Color del conductor '+(j+1)+'" '+(live?'disabled':'')+'>'+colorOptions(color||'auto')+'</select> <button data-remove="'+j+'" '+(live?'disabled':'')+'>Quitar</button></div>').join(''):'Ningún conductor instalado.';
 save();inspector.refresh()
}
function pair(a,b,destinationPort=null){
 if(mode==='select')return;
 if(!a||!b){feedback='Selecciona origen y destino.'}
 else if(a===b){feedback='Selecciona dos terminales diferentes.'}
 else if(mode==='meter'){meterPair=[a,b];feedback='Lectura entre '+name(a)+' y '+name(b)+'.'}
 else if(live){feedback='Desenergiza antes de editar.'}
 else{
  const selectedA=freePort(a,pickPort?.k===a&&pick===a?pickPort.slot:null),selectedB=freePort(b,destinationPort);
  if(selectedA===null||selectedB===null){feedback=capacityMessage(selectedA===null?a:b);render();return}
  recordWireEdit();const installed=[a,b,selectedColor];
  wires.push(installed);
  resetFilters();
  router.prepare(wires);installed[4].ports=[selectedA,selectedB];portIndex=ConnectionPorts.allocate(wires);
  fault='';
  tracedWire=sectionEditor.open||$('start-by-section').checked?installed:null;
  if($('start-by-section').checked){
   const sections=conductorSections(installed);
   installed[3]=sections.slice(1).map((_,index)=>index+1);
   sectionEditor.open=true;
   feedback='Primer tramo instalado. Añade los tramos restantes para conectar los dos terminales.';
  }else feedback='Conductor instalado entre '+name(a)+' y '+name(b)+'.';
 }
 pick=null;pickPort=null;$('second').value='';render();
}
function terminal(k){
 if(mode==='select')return;
 if(mode==='wire'&&live){feedback='Para medir, elige Medir. Para modificar, desenergiza.';render();return}
 if(pick===null){if(mode==='wire'&&freePort(k)===null){feedback=capacityMessage(k);render();return}pick=k;pickPort=null;feedback='Ahora selecciona el otro extremo.';render()}
 else if(pick===k){cancelPlacement()}
 else pair(pick,k)
}
function activate(e){
 const section=e.target.closest('[data-board-section]');
 if(section){toggleSection(Number(section.dataset.boardSection));return}
 const selectedPath=e.target.closest('[data-wire-index]');if(selectedPath&&mode==='select'){chooseWire(Number(selectedPath.dataset.wireIndex));return}
 const boxTarget=e.target.closest('[data-box]');if(boxTarget){inspector.open(boxTarget.dataset.box);return}
let pin=e.target.closest('[data-pin]'),sw=e.target.closest('[data-switch]');if(pin&&e.type==='click'&&performance.now()<suppressPinClickUntil)return;if(pin){const k=pin.dataset.pin;if(slotById.has(k)){$('spliceTarget').value=k;$('spliceTarget').onchange()}terminal(k)}if(sw){let id=sw.dataset.switch;if(id.startsWith('gfci-')){
 const d=deviceList.find(dev=>dev.id===id.slice(5)),r=solve(connectedWires(),switches,junctions,lamps),line=r.read(d.id+'.H',d.id+'.N');
 if(live&&line>=100&&line<=125){d.trip=!d.trip;feedback=d.id+(d.trip?' · TEST abrió la salida.':' · RESET restableció la salida.')}
 else feedback=d.id+' · Para probar el GFCI se requiere alimentación en LINE.';
 render();return}switches[id]=!switches[id];feedback='Interruptor '+id+' accionado.';render()}}
// The diagram node remains stable while its children are redrawn. All pointer
// input uses a nearest-terminal hit test so dense SVG hit areas cannot steal a tap.
let gesture=null,previewKey='',suppressPinClickUntil=0;
const diagram=$('diagram'),SVG_NS='http://www.w3.org/2000/svg';
function svgPoint(clientX,clientY){
 const matrix=diagram.getScreenCTM();if(!matrix)return null;
 const p=diagram.createSVGPoint();p.x=clientX;p.y=clientY;
 return p.matrixTransform(matrix.inverse());
}
function nearestPin(e){
 const p=svgPoint(e.clientX,e.clientY),matrix=diagram.getScreenCTM();if(!p||!matrix)return null;
 const scale=Math.max(0.001,Math.min(Math.hypot(matrix.a,matrix.b),Math.hypot(matrix.c,matrix.d)));
 const threshold=Math.max(13,Math.min(34,22/scale));
 let best=null,distance=threshold;
 for(const k of allTerminals()){
  if(!pos[k])continue;
  const [x,y]=pos[k],d=Math.hypot(p.x-x,p.y-y);
  if(d<distance){distance=d;best=k}
 }
 return best;
}
function decorateTerminals(svg){
 svg.classList.toggle('choosing-destination',mode==='wire'&&!live&&!!pick);
 for(const group of svg.querySelectorAll('[data-pin]')){
  const dot=group.querySelector('.dot');if(!dot)continue;
  const hit=document.createElementNS(SVG_NS,'circle');
  hit.setAttribute('class','terminal-hit');
  hit.setAttribute('cx',dot.getAttribute('cx'));hit.setAttribute('cy',dot.getAttribute('cy'));
  hit.setAttribute('r','18');group.insertBefore(hit,group.firstChild);
  const selected=group.dataset.pin===pick;
  group.classList.toggle('diagnostic-pin',!!diagnosticFocus?.pins.includes(group.dataset.pin));
  group.classList.toggle('origin-pin',selected);group.setAttribute('aria-pressed',String(selected));
 }
}
function clearPreview(){
 const layer=$('wire-preview-layer');if(layer)layer.innerHTML='';
 diagram.querySelectorAll('.snap-pin').forEach(el=>el.classList.remove('snap-pin'));
 $('placement-preview').textContent='';previewKey='';
}
function previewPlacement(a,b,point){
 if(!a||!pos[a]||live||mode!=='wire'){clearPreview();return}
 const layer=$('wire-preview-layer');if(!layer)return;
 const key=b&&b!==a?a+'|'+b+'|'+selectedColor+'|'+(pickPort?.slot??'auto'):'cursor';
 if(key!=='cursor'&&previewKey===key)return;
 previewKey=key;
 diagram.querySelectorAll('.snap-pin').forEach(el=>el.classList.remove('snap-pin'));
 let points=[],col=wireColors[selectedColor]?.[1]||'#a5d6f8';
 if(b&&b!==a&&pos[b]){
  // Clone tuples, not the live installation. Existing lane allocations remain
  // reserved, so the preview uses the very same route as the completed cable.
  const selectedA=freePort(a,pickPort?.k===a&&pick===a?pickPort.slot:null),selectedB=freePort(b);
  if(selectedA===null||selectedB===null){layer.innerHTML='';$('placement-preview').textContent=capacityMessage(selectedA===null?a:b);return}
  const candidate=[a,b,selectedColor];router.prepare([...wires.map(w=>w.slice()),candidate]);candidate[4].ports=[selectedA,selectedB];
  const sections=conductorSections(candidate);points=sections.flatMap(s=>s.points);col=displayColor(candidate);
  diagram.querySelector('[data-pin="'+b+'"]')?.classList.add('snap-pin');
  $('placement-preview').textContent='Destino: '+name(b)+' · '+sections.length+' tramos';
 }else{
  if(point)points=[pos[a],[point.x,point.y]];
  $('placement-preview').textContent='Mueve el puntero hacia un borne para ver el recorrido.';
 }
 layer.innerHTML=points.length?'<path class="wire-preview-path" d="'+pathData(points)+'" stroke="#f2e2c1" stroke-width="7"/><path class="wire-preview-path" d="'+pathData(points)+'" stroke="'+col+'" stroke-width="4"/>':'';
}
function cancelPlacement(){
 pick=null;pickPort=null;meterPair=null;$('second').value='';feedback='Selección cancelada.';render();
}
$('cancel-placement').onclick=cancelPlacement;
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('modal').open&&!$('box-inspector').open&&(pick||meterPair)){e.preventDefault();cancelPlacement()}});
diagram.addEventListener('pointerdown',e=>{
 if(live||mode!=='wire'||!e.isPrimary||(e.pointerType==='mouse'&&e.button!==0))return;
 if(e.target.closest('[data-box]')||e.target.closest('[data-switch],[data-board-section]')&&!e.target.closest('[data-pin]'))return;
 const start=nearestPin(e);if(!start)return;
 gesture={id:e.pointerId,start,x:e.clientX,y:e.clientY,dragging:false};
 try{diagram.setPointerCapture(e.pointerId)}catch{}
 if(pick&&pick!==start)previewPlacement(pick,start,svgPoint(e.clientX,e.clientY));
 // Pointer capture preserves a drag across boxes without making the background
 // unscrollable; only terminal hit areas disable touch panning.
});
diagram.addEventListener('pointermove',e=>{
 if(live||mode!=='wire')return;
 const g=gesture,point=svgPoint(e.clientX,e.clientY);if(!point)return;
 if(g&&g.id===e.pointerId){
  if(!g.dragging&&Math.hypot(e.clientX-g.x,e.clientY-g.y)>8){g.dragging=true;diagram.classList.add('placement-dragging')}
  if(g.dragging)previewPlacement(g.start,nearestPin(e),point);
 }else if(!g&&pick&&e.pointerType==='mouse')previewPlacement(pick,nearestPin(e),point);
});
diagram.addEventListener('pointerleave',()=>{if(!gesture)clearPreview()});
diagram.addEventListener('focusin',e=>{
 const end=e.target.closest('[data-pin]')?.dataset.pin;
 if(mode==='wire'&&!live&&pick&&end&&end!==pick)previewPlacement(pick,end,null)
});
diagram.addEventListener('pointerup',e=>{
 const g=gesture;if(!g||g.id!==e.pointerId)return;
 gesture=null;diagram.classList.remove('placement-dragging');
 try{if(diagram.hasPointerCapture(e.pointerId))diagram.releasePointerCapture(e.pointerId)}catch{}
 suppressPinClickUntil=performance.now()+450;
 if(g.dragging){
  const end=nearestPin(e);
  if(end&&end!==g.start)pair(g.start,end);
  else{pick=g.start;feedback='No se encontró un destino. Toca un borne para completar el conductor.';render()}
 }else terminal(g.start);
});
diagram.addEventListener('pointercancel',e=>{
 if(gesture?.id!==e.pointerId)return;gesture=null;diagram.classList.remove('placement-dragging');clearPreview()
});
$('diagram').onclick=activate;$('diagram').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){let target=e.target.closest('[data-pin],[data-switch],[data-slot],[data-box],[data-wire-index],[data-board-section]');if(target){e.preventDefault();let k=target.dataset.pin||target.dataset.switch,wireIndex=target.dataset.wireIndex;activate(e);if(wireIndex!==undefined)$('diagram').querySelector('[data-wire-index="'+wireIndex+'"]')?.focus();else $('diagram').querySelector('[data-pin="'+k+'"],[data-switch="'+k+'"]')?.focus()}}};
sectionEditor.ontoggle=render;
$('section-options').onclick=e=>{
 const section=e.target.closest('[data-section]');
 if(section)toggleSection(Number(section.dataset.section));
};
$('first').onchange=()=>{pick=$('first').value||null;pickPort=null;render();if(pick&&$('second').value)previewPlacement(pick,$('second').value,null)};$('second').onchange=()=>{if(pick&&$('second').value)previewPlacement(pick,$('second').value,null);else clearPreview()};$('connect').onclick=()=>pair($('first').value,$('second').value);
function setMode(m){mode=m;pick=null;pickPort=null;meterPair=null;$('second').value='';if(m==='select')sectionEditor.open=false;render()}
for(let m of ['wire','meter'])$(m).onclick=()=>setMode(m);$('select-wire').onclick=()=>setMode('select');
$('power').onclick=()=>{live=!live;reportActive=live||reportActive;pick=null;fault='';feedback=live?'Tablero energizado. Acciona un interruptor o mide entre dos terminales.':'Tablero desenergizado. Puedes editar los conductores.';render()};
$('undo').onclick=()=>{
 if(live||(!undoStack.length&&!wires.length))return;
 redoStack.push(wireSnapshot());
 if(undoStack.length)restoreWireSnapshot(undoStack.pop(),'Última edición de cableado deshecha.');
 else{wires.pop();tracedWire=null;pick=meterPair=null;render()}
};
$('redo').onclick=()=>{
 if(live||!redoStack.length)return;
 undoStack.push(wireSnapshot());restoreWireSnapshot(redoStack.pop(),'Edición de cableado restaurada.');
};
$('entries').onchange=e=>{
 if(live||e.target.dataset.color===undefined||!Object.hasOwn(wireColors,e.target.value))return;
 const index=Number(e.target.dataset.color);
 changeWireColor(index,e.target.value);
 $('entries').querySelector('[data-color="'+index+'"]')?.focus();
};
$('entries').onclick=e=>{if(e.target.dataset.remove!==undefined&&!live){removeWire(+e.target.dataset.remove)}};
function modal(t,html){$('modalTitle').textContent=t;$('modalBody').innerHTML=html;if(!$('modal').open)$('modal').showModal()}
$('close').onclick=()=>$('modal').close();
const lessons={four:['Control desde tres puntos','Dos interruptores de tres vías y uno de cuatro vías controlan la luminaria 1.'],blank:['Cableado libre','Comienza con el panel sin conductores.'],parallel:['Luminarias en paralelo','Dos lámparas de 120 V controladas por A.'],series:['Luminarias en serie','Compara la caída de tensión/voltaje en dos lámparas.'],three:['Control desde dos puntos','Los interruptores B y C controlan la luminaria 3.'],outlets:['Receptáculos de 120 y 240 V','Dos ramales de 120 V y un receptáculo bipolar de 240 V.']};
function applyExample(k){undoStack=[];redoStack=[];resetFilters();tracedWire=null;reportActive=false;diagnosticKey=null;fault='';if(k!=='blank')for(const d of deviceList){d.empty=false;if(d.model)configureOutlet(d,defaultOutlets[d.id])}if(k!=='blank')for(const [id,type] of Object.entries(defaultSwitchTypes))setSwitchType(id,k==='four'&&id==='A'?'four':type);const allocated=new Set();refreshOptions();wires=modelExamples[k].map(w=>[...w]);// Branches in the prepared exercises use splice points and one lead to each device contact.
 const counts=new Map();
 for(const wire of wires)for(const end of wire.slice(0,2))if(!end.startsWith('P.'))counts.set(end,(counts.get(end)||0)+1);
 for(const [end,count] of counts)if(count>1){
  const joint=(slots.find(s=>s.owner===ownerOf(end)&&!allocated.has(s.id))||slots.find(s=>!allocated.has(s.id))).id;allocated.add(joint);
  wires=wires.map(([a,b])=>[a===end?joint:a,b===end?joint:b]);wires.push([joint,end]);
 }
 refreshOptions();switches={A:true,B:false,C:false,D:false};live=false;mode='wire';pick=meterPair=null;example=k;$('second').value='';feedback=k==='blank'?'Selecciona dos terminales para instalar un conductor.':'Configuración cargada. Energiza el tablero para probarla.';$('modal').close();render()}
function confirmLoad(k){if(!wires.length){applyExample(k);return}modal('¿Reemplazar el cableado?','<p>La configuración seleccionada sustituirá el cableado y los empalmes. Los ejemplos con cableado también ocuparán las posiciones y cargarán sus tipos de interruptor y receptáculo.</p><button class="option" id="confirm">Cargar '+lessons[k][0]+'</button>');$('confirm').onclick=()=>applyExample(k)}
$('examples').onclick=()=>{modal('Configuraciones',Object.entries(lessons).map(([k,[t,d]])=>'<button class="option" data-example="'+k+'">'+t+'<p>'+d+'</p></button>').join(''));document.querySelectorAll('[data-example]').forEach(b=>b.onclick=()=>confirmLoad(b.dataset.example))};
$('clear').onclick=()=>confirmLoad('blank');
$('help').onclick=()=>modal('Cómo usar el taller','<p><b>Cablear.</b> Con el tablero apagado, elige un color y toca el origen y el destino, o arrastra de un borne a otro. La línea discontinua muestra una vista previa antes de soltar. Usa Cancelar o Escape para descartar la selección. También puedes elegir origen y destino por nombre. En el modo de conexión individual, cada borne de tornillo admite un conductor; usa los empalmes para derivaciones. Las entradas de los conectores son identificables en la vista ampliada. El modo libre permite estudiar errores. Los límites son didácticos y no sustituyen las especificaciones del equipo real. En el receptáculo dúplex, H y H₂ comparten la lengüeta de fase; N y N₂ comparten la de neutro. Elige el color antes de conectar. En Seleccionar cable, toca un conductor para destacar su ruta y cambiar su color o retirarlo. Los filtros de color, conducto y alimentador directo solo afectan la vista. Elige un empalme de la caja y cambia su conector entre capuchón y palanca. El tornillo verde de la caja admite un conductor independiente de la tierra del dispositivo. Los cables conectados al mismo empalme comparten continuidad eléctrica.</p><p><b>Probar.</b> Energiza, acciona A, B, C o D y observa las lecturas. Usa Medir para comparar dos puntos. Una isla sin referencia aparece como flotante.</p><p><b>Alimentación.</b> Modelo monofásico dividido de 120/240 V. C1 y C3 corresponden a L1, C2 y C4 a L2. C3 y C4 representan un ramal bipolar. N es neutro y T es tierra de equipos.</p><p><b>Modelo.</b> Cada luminaria usa una resistencia equivalente según los vatios seleccionados a 120 V. El ejercicio en serie permite estudiar la división de voltaje. Los receptáculos se miden sin carga. La protección simulada detecta conexiones incompatibles. El taller omite dimensionamiento, corriente de disparo y verificación normativa.</p>');
const inspector=createBoxInspector({
 rows,boxes,diagram,positions:pos,ownerOf,terminals:allTerminals,name,colorOptions,color:displayColor,
 state:()=>({wires,pick,meterPair,live,mode,selectedColor,tracedWire}),
 chooseWire,updateWireTools:()=>updateWireTools('inspect',tracedWire,wires.indexOf(tracedWire)),
 boxTitle:id=>id==='P'?'Sistema simulado 120/240 V · fase dividida':(()=>{
  const d=deviceList.find(dev=>dev.id===id);
  return d.empty?'Caja sin dispositivo':d.type==='lamp'?lampTypes[lamps[id].type].name:d.model||switchSpecs[d.type]?.label||titles[d.type]
 })(),
 label:k=>slotById.has(k)?'Empalme '+k:k.endsWith('.G')?'Tierra de la caja':labels[k]||k.split('.')[1]+' · '+terminalName(deviceList.find(d=>d.id===ownerOf(k)),k.split('.')[1]),
 isSplice:k=>slotById.has(k),spliceType:k=>spliceStyles[k]||'cap',
 setSplice:(k,style,size)=>{if(!live&&slotById.has(k)){$('spliceTarget').value=k;configureSplice(k,style,size)}},
 spliceSize:k=>spliceSizes[k]||3,portSummary,choosePhysicalPort,
 feedback:()=>feedback,
 terminal:k=>{if(slotById.has(k)){$('spliceTarget').value=k;$('spliceTarget').onchange()}terminal(k)},
 selectOrigin:k=>{if(freePort(k)===null){feedback=capacityMessage(k);render();return}pick=k;pickPort=null;feedback='Selecciona otro borne para completar el conductor.';render()},
 pair,activate,preview:previewPlacement,clearPreview,cancel:cancelPlacement,setMode,setColor,togglePower:()=> $('power').onclick()
});
refreshOptions();
render();
