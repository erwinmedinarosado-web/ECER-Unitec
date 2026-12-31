/* A live enlarged view of the same board, not a second electrical model.
   The crop retains exact SVG geometry and the original terminal identifiers. */
function createBoxInspector(ctx){
 const el=id=>document.getElementById(id),dialog=el('box-inspector'),svg=el('box-detail-svg');
 const order=['P',...ctx.rows.flat()],options=el('inspect-box');
 let current='1',gesture=null,suppressUntil=0;
 const esc=s=>String(s).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const isHere=k=>ctx.ownerOf(k)===current;
 const byPin=k=>svg.querySelector('[data-pin="'+k+'"]');
 const terminalLabel=k=>ctx.label(k);
 options.innerHTML=order.map(id=>'<option value="'+id+'">'+(id==='P'?'Panel de alimentación':'Caja '+id)+'</option>').join('');
 el('inspect-color').innerHTML=ctx.colorOptions('auto');
 function state(){return ctx.state()}
 function syncPreview(){
  if(!dialog.open)return;
  const source=el('wire-preview-layer'),layer=el('inspect-wire-preview-layer');
  if(layer&&source)layer.innerHTML=source.innerHTML;
  svg.querySelectorAll('.snap-pin').forEach(n=>n.classList.remove('snap-pin'));
  const snap=ctx.diagram.querySelector('.snap-pin')?.dataset.pin;
  if(snap&&isHere(snap))byPin(snap)?.classList.add('snap-pin');
  el('inspect-preview').textContent=el('placement-preview').textContent;
 }
 function refresh(){
  if(!dialog.open)return;
  const {wires,pick,meterPair,live,mode,selectedColor}=state(),active=document.activeElement;
  const focusPort=active?.dataset.inspectPort,focusPortTerminal=active?.dataset.portTerminal,focusSize=active?.dataset.inspectSpliceSize,focusWire=active?.dataset.wireIndex,focusPin=active?.closest('[data-pin]')?.dataset.pin,focusList=active?.dataset.inspectTerminal,focusSplice=active?.dataset.inspectSplice,focusSwitch=active?.closest('[data-switch]')?.dataset.switch;
  const box=ctx.boxes.get(current);
  svg.dataset.panel=String(current==='P');
  svg.setAttribute('viewBox',box?[box.x-12,box.y-12,246,224].join(' '):'3 41 187 530');
  svg.setAttribute('aria-label',current==='P'?'Detalle del panel de alimentación':'Detalle interactivo de caja '+current);
  // Clone only visible interactions; crop all geometry to preserve the true
  // terminal and cable positions, without exposing offscreen controls.
  const clone=ctx.diagram.cloneNode(true);
  clone.querySelectorAll('[data-pin]').forEach(n=>{if(!isHere(n.dataset.pin))n.remove()});
  clone.querySelectorAll('[data-switch]').forEach(n=>{const k=n.dataset.switch.replace(/^gfci-/,'').split(':')[0];if(k!==current)n.remove()});
  clone.querySelectorAll('[data-box],[data-board-section]').forEach(n=>n.remove());
  clone.querySelectorAll('[data-wire-index]').forEach(n=>{const wire=wires[Number(n.dataset.wireIndex)];if(!wire?.[4]?.nodes.includes(current))n.remove()});

  clone.querySelectorAll('g[pointer-events="none"]').forEach(n=>{if(n.querySelector('animateMotion')||(!n.querySelector('path')&&n.id!=='wire-preview-layer'))n.remove()});
  // SVG resources are renamed so the cloned gradients never shadow the main board.
  const identifiers=new Map();
  clone.querySelectorAll('[id]').forEach(n=>{const old=n.id,next='inspect-'+old;identifiers.set(old,next);n.id=next});
  for(const n of clone.querySelectorAll('*'))for(const attr of [...n.attributes]){
   const value=attr.value.replace(/url\(#([^)]*)\)/g,(m,id)=>identifiers.has(id)?'url(#'+identifiers.get(id)+')':m)
    .replace(/^#(.+)$/,(m,id)=>identifiers.has(id)?'#'+identifiers.get(id):m);
   if(value!==attr.value)n.setAttribute(attr.name,value);
  }
  svg.replaceChildren(...clone.childNodes);
  svg.classList.toggle('choosing-destination',mode==='wire'&&!live&&!!pick);
  el('inspect-title').textContent=current==='P'?'Panel de alimentación':'Caja '+current;
  el('inspect-device').textContent=ctx.boxTitle(current);
  options.value=current;
  el('inspect-prev').disabled=current===order[0];el('inspect-next').disabled=current===order.at(-1);
  el('inspect-origin').hidden=!pick||isHere(pick);
  el('inspect-origin').textContent=pick?'Volver al origen · '+(ctx.ownerOf(pick)==='P'?'Panel':ctx.ownerOf(pick)):'Volver al origen';
  el('inspect-wire').setAttribute('aria-pressed',String(mode==='wire'));el('inspect-meter').setAttribute('aria-pressed',String(mode==='meter'));el('inspect-select-wire').setAttribute('aria-pressed',String(mode==='select'));ctx.updateWireTools();
  el('inspect-color').value=selectedColor;el('inspect-color').disabled=live||mode!=='wire';
  el('inspect-power-state').textContent=live?'Activa':'Apagada';el('inspect-power-state').classList.toggle('live',live);
  el('inspect-power').textContent=live?'Desenergizar':'Energizar';
  el('inspect-selection').textContent=el('selection').textContent;el('inspect-feedback').textContent=ctx.feedback();el('inspect-reading').textContent=el('meterValue').textContent;
  el('inspect-cancel').disabled=!pick&&!meterPair;
  const terminals=ctx.terminals().filter(isHere);
  el('inspect-terminals').innerHTML=terminals.map(k=>{
   const summary=ctx.portSummary(k);
   const dots=summary.slots.filter(s=>s.installed).slice(0,6).map(s=>'<i class="inspect-wire-dot" style="background:'+esc(s.color)+'"></i>').join('');
   const connected=summary.slots.filter(s=>s.installed).length,label=terminalLabel(k);
   const config=ctx.isSplice(k)?'<label class="inspect-splice">Conector <select data-inspect-splice="'+esc(k)+'" aria-label="Conector '+esc(k)+'" '+(live?'disabled':'')+'><option value="cap" '+(ctx.spliceType(k)==='cap'?'selected':'')+'>Capuchón</option><option value="lever" '+(ctx.spliceType(k)==='lever'?'selected':'')+'>Palanca (WAGO)</option></select></label>':'';
   const size=ctx.isSplice(k)&&ctx.spliceType(k)==='lever'?'<label class="inspect-splice">Entradas <select data-inspect-splice-size="'+esc(k)+'" aria-label="Entradas de '+esc(k)+'" '+(live?'disabled':'')+'>'+[2,3,5].map(n=>'<option value="'+n+'" '+(ctx.spliceSize(k)===n?'selected':'')+'>'+n+'</option>').join('')+'</select></label>':'';
   const portLabel=ctx.isSplice(k)&&ctx.spliceType(k)==='cap'?'Hilos del haz':'Entradas individuales';
   const ports=summary.cap>1||summary.overflow?'<div class="inspect-ports"><span>'+portLabel+'</span><div class="port-grid">'+summary.slots.map(s=>{
    const desc=s.overflow?'Exceso didáctico':s.installed?'Conectado':s.occupied?'Reservado':'Libre';
    const disabled=mode==='wire'&&(live||s.occupied||s.overflow)||mode==='select'&&!s.occupied;
    return '<button type="button" class="port-chip '+(s.installed?'occupied':s.occupied?'pending':'free')+(s.overflow?' overflow':'')+'" data-port-terminal="'+esc(k)+'" data-inspect-port="'+s.slot+'" aria-label="'+esc(k)+' · Entrada '+(s.slot+1)+' · '+desc+(s.occupied?' · C'+(s.index+1):'')+'" title="'+desc+(s.occupied?' · C'+(s.index+1):'')+'" aria-pressed="'+s.selected+'" '+(disabled?'disabled':'')+' style="--port-color:'+esc(s.color||'#5e788b')+'"><i></i>'+String(s.slot+1)+'</button>'
   }).join('')+'</div></div>':'';
   const count=connected+'/'+summary.cap;
   return '<div class="inspect-terminal-row'+(summary.overflow?' terminal-overflow':'')+'"><button type="button" data-inspect-terminal="'+esc(k)+'" aria-pressed="'+(pick===k)+'" aria-label="'+esc(ctx.name(k))+' · '+connected+' conductores conectados"><span>'+esc(label)+'</span><span class="wire-count">'+dots+count+'</span></button>'+config+size+ports+(summary.overflow?'<p class="port-warning">Conexiones fuera del límite didáctico; se conservan para que puedas corregirlas.</p>':'')+'</div>';
  }).join('');
  syncPreview();
  if(focusPort!==undefined&&focusPortTerminal)el('inspect-terminals').querySelector('[data-port-terminal="'+focusPortTerminal+'"][data-inspect-port="'+focusPort+'"]')?.focus({preventScroll:true});
  else if(focusSize)el('inspect-terminals').querySelector('[data-inspect-splice-size="'+focusSize+'"]')?.focus({preventScroll:true});
  else if(focusList)el('inspect-terminals').querySelector('[data-inspect-terminal="'+focusList+'"]')?.focus({preventScroll:true});
  else if(focusSplice)el('inspect-terminals').querySelector('[data-inspect-splice="'+focusSplice+'"]')?.focus({preventScroll:true});
  else if(focusWire!==undefined)svg.querySelector('[data-wire-index="'+focusWire+'"]')?.focus({preventScroll:true});
  else if(focusPin&&isHere(focusPin))byPin(focusPin)?.focus({preventScroll:true});
  else if(focusSwitch)svg.querySelector('[data-switch="'+focusSwitch+'"]')?.focus({preventScroll:true});
 }
 function open(id=current){
  if(!order.includes(id))return;
  current=id;ctx.clearPreview();
  if(!dialog.open)dialog.showModal();
  refresh();options.focus({preventScroll:true});
 }
 function point(e){
  const matrix=svg.getScreenCTM();if(!matrix)return null;
  const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;return p.matrixTransform(matrix.inverse());
 }
 function nearest(e){
  const p=point(e),m=svg.getScreenCTM();if(!p||!m)return null;
  const scale=Math.max(.001,Math.min(Math.hypot(m.a,m.b),Math.hypot(m.c,m.d)));
  let distance=Math.max(10,Math.min(24,24/scale)),best=null;
  for(const k of ctx.terminals().filter(isHere)){
   const xy=ctx.positions[k];if(!xy)continue;
   const d=Math.hypot(p.x-xy[0],p.y-xy[1]);if(d<distance){distance=d;best=k}
  }
  return best;
 }
 function preview(a,b,p){ctx.preview(a,b,p);syncPreview()}
 function choose(k){if(!isHere(k))return;ctx.terminal(k)}
 el('inspect-open').onclick=()=>open();
 el('inspect-close').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{gesture=null;ctx.clearPreview()});
 dialog.addEventListener('cancel',()=>{gesture=null;ctx.clearPreview()});
 options.onchange=()=>open(options.value);
 el('inspect-prev').onclick=()=>open(order[order.indexOf(current)-1]);
 el('inspect-next').onclick=()=>open(order[order.indexOf(current)+1]);
 el('inspect-origin').onclick=()=>{if(state().pick)open(ctx.ownerOf(state().pick))};
 el('inspect-wire').onclick=()=>ctx.setMode('wire');el('inspect-meter').onclick=()=>ctx.setMode('meter');el('inspect-select-wire').onclick=()=>ctx.setMode('select');
 el('inspect-color').onchange=e=>ctx.setColor(e.target.value);
 el('inspect-power').onclick=ctx.togglePower;
 el('inspect-cancel').onclick=ctx.cancel;
 el('inspect-terminals').onclick=e=>{const port=e.target.closest('[data-inspect-port]');if(port){ctx.choosePhysicalPort(port.dataset.portTerminal,Number(port.dataset.inspectPort));return}const b=e.target.closest('[data-inspect-terminal]');if(b)choose(b.dataset.inspectTerminal)};
 el('inspect-terminals').onchange=e=>{if(e.target.dataset.inspectSplice)ctx.setSplice(e.target.dataset.inspectSplice,e.target.value);else if(e.target.dataset.inspectSpliceSize)ctx.setSplice(e.target.dataset.inspectSpliceSize,'lever',Number(e.target.value))};
 el('inspect-terminals').addEventListener('focusin',e=>{
  const k=e.target.dataset.inspectTerminal,{pick,mode,live}=state();if(k&&pick&&k!==pick&&mode==='wire'&&!live)preview(pick,k,null)
 });
 svg.addEventListener('pointerdown',e=>{
  const {live,mode,pick}=state();if(live||mode!=='wire'||!e.isPrimary||(e.pointerType==='mouse'&&e.button!==0))return;
  if(e.target.closest('[data-switch]')&&!e.target.closest('[data-pin]'))return;
  const start=nearest(e);if(!start)return;
  gesture={id:e.pointerId,start,x:e.clientX,y:e.clientY,dragging:false};try{svg.setPointerCapture(e.pointerId)}catch{}
  if(pick&&pick!==start)preview(pick,start,point(e));
 });
 svg.addEventListener('pointermove',e=>{
  const {live,mode,pick}=state();if(live||mode!=='wire')return;
  if(gesture?.id===e.pointerId){if(Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>8)gesture.dragging=true;if(gesture.dragging)preview(gesture.start,nearest(e),point(e))}
  else if(!gesture&&pick&&e.pointerType==='mouse')preview(pick,nearest(e),point(e))
 });
 svg.addEventListener('pointerup',e=>{
  const g=gesture;if(!g||g.id!==e.pointerId)return;gesture=null;suppressUntil=performance.now()+450;try{if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId)}catch{}
  if(g.dragging){const end=nearest(e);if(end&&end!==g.start)ctx.pair(g.start,end);else ctx.selectOrigin(g.start)}
  else choose(g.start)
 });
 svg.addEventListener('pointercancel',()=>{gesture=null;ctx.clearPreview();syncPreview()});
 svg.addEventListener('pointerleave',()=>{if(!gesture){ctx.clearPreview();syncPreview()}});
 svg.addEventListener('click',e=>{
  const hit=e.target.closest('[data-wire-index]');if(hit&&state().mode==='select'){ctx.chooseWire(Number(hit.dataset.wireIndex));return}
  const k=e.target.closest('[data-pin]')?.dataset.pin;
  if(k){if(performance.now()>=suppressUntil)choose(k)}
  else if(e.target.closest('[data-switch]'))ctx.activate(e)
 });
 svg.addEventListener('keydown',e=>{
  if(e.key!=='Enter'&&e.key!==' ')return;
  const hit=e.target.closest('[data-wire-index]');if(hit&&state().mode==='select'){e.preventDefault();ctx.chooseWire(Number(hit.dataset.wireIndex));return}
  const k=e.target.closest('[data-pin]')?.dataset.pin;if(k){e.preventDefault();choose(k)}
  else if(e.target.closest('[data-switch]')){e.preventDefault();ctx.activate(e)}
 });
 svg.addEventListener('focusin',e=>{const k=e.target.closest('[data-pin]')?.dataset.pin,{pick,mode,live}=state();if(k&&pick&&k!==pick&&mode==='wire'&&!live)preview(pick,k,null)});
 return {open,refresh,syncPreview,dialog};
}
