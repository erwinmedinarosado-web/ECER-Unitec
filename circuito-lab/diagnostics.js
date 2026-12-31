// Locate faults on the simulated topology, including internal closed switch contacts.
// This is a training model, not a safety or code compliance inspection.
(function(root){
 const guidance={
  'short':'Examina los conductores destacados que unen distintas tensiones/voltajes.',
  'joined-feeds':'Comprueba por qué dos salidas del panel quedaron unidas.',
  'box-ground':'Revisa la conexión del tornillo verde y su ruta hasta el panel.',
  'ground-source':'Comprueba la ruta que une tierra con otro borne de alimentación.',
  'equipment-ground':'Revisa la identificación del borne T y los conductores destacados.',
  'active-ground':'Comprueba si el borne de la carga se conectó a tierra en vez de a su alimentación.',
  'ground-open':'Comprueba la continuidad hacia P.T en el recorrido de los cables.',
  'missing-pin':'Abre la caja y revisa qué borne falta por conectar.',
  'gfci-open':'Comprueba el estado de TEST/RESET en el ejercicio.',
  'neutral-open':'Revisa la ruta del borne N y la referencia del neutro.',
  'polarity':'Compara las etiquetas H/N y los potenciales de sus terminales.',
  'overvoltage':'Mide entre los dos bornes de alimentación de la carga.',
  'voltage-240':'Mide entre X e Y y compara con el valor nominal.',
  'open-wire':'Usa Editar tramos para localizar las secciones pendientes.',
  'capacity':'Revisa el número de entradas y conductores reservados en el conector.'
 };
 function path(contacts,start,end,wireCount){
  const adjacency=new Map();const add=(a,b,i)=>{if(!adjacency.has(a))adjacency.set(a,[]);adjacency.get(a).push([b,i])};
  contacts.forEach(([a,b],i)=>{add(a,b,i);add(b,a,i)});
  const visited=new Map([[start,null]]),queue=[start];
  for(const node of queue){if(node===end)break;for(const [next,index] of adjacency.get(node)||[])if(!visited.has(next)){visited.set(next,[node,index]);queue.push(next)}}
  if(!visited.has(end))return null;
  const pins=[end],indices=[];let next=end;
  while(next!==start){const [prev,index]=visited.get(next);pins.push(prev);if(index<wireCount)indices.push(index);next=prev}
  return {pins:pins.reverse(),indices:indices.reverse()};
 }
 function collect(result,wires,capacity=[]){
  const complete=wires.map((w,i)=>w[3]?.length?null:i).filter(i=>i!==null);
  const issues=(result.diagnostics||[]).map(issue=>{
   const route=issue.path&&path(result.contacts,...issue.path,complete.length);
   const pins=[...new Set([...issue.pins,...(route?.pins||[])])].filter(Boolean);
   const indices=route?route.indices.map(i=>complete[i]):wires.flatMap((w,i)=>w.slice(0,2).some(p=>pins.includes(p)&&p!=='P.T'&&p!=='P.N')?[i]:[]);
   return {...issue,pins,indices,guidance:guidance[issue.code]};
  });
  wires.forEach((w,i)=>{if(w[3]?.length)issues.push({severity:'warning',code:'open-wire',message:'C'+(i+1)+' · '+w[3].length+' tramo(s) pendiente(s). El conductor no tiene continuidad.',pins:w.slice(0,2),indices:[i],guidance:guidance['open-wire']})});
  for(const issue of capacity)issues.push({severity:'warning',code:'capacity',message:issue.terminal+' · '+issue.count+' conexiones reservadas; límite didáctico '+issue.limit+'.',pins:[issue.terminal],indices:wires.flatMap((w,i)=>w.slice(0,2).includes(issue.terminal)?[i]:[]),guidance:guidance.capacity});
  return issues;
 }
 const api={path,collect};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CircuitDiagnostics=api;
})(typeof globalThis!=='undefined'?globalThis:this);
