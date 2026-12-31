/* Visual/physical terminal allocations. Logical endpoint identifiers and solver
   connectivity are unchanged. Port numbers are zero-based and saved in route. */
const ConnectionPorts=(()=>{
 const splice=k=>/^E\d+$/.test(k);
 const bus=k=>k==='P.N'||k==='P.T';
 const valid=n=>Number.isInteger(n)&&n>=0&&n<10000;
 const capacity=(k,styles={},sizes={})=>splice(k)?(styles[k]==='lever'&&[2,3,5].includes(sizes[k])?sizes[k]:styles[k]==='lever'?3:5):bus(k)?12:1;
 const installed=(wire,side)=>!(wire[3]||[]).includes(side===0?0:wire[4]?.nodes.length??1);
 function index(wires){
  const map=new Map();
  for(const [i,w] of wires.entries())for(let side=0;side<2;side++){
   const k=w[side],slot=w[4]?.ports?.[side];
   if(!valid(slot))continue;
   if(!map.has(k))map.set(k,new Map());
   map.get(k).set(slot,{index:i,wire:w,side,installed:installed(w,side)});
  }
  return map;
 }
 function allocate(wires){
  // First reserve every valid unique existing slot. New slots use the first
  // available number, without shifting unrelated conductors on delete/reload.
  const occupied=new Map(),pending=[];
  function slots(k){if(!occupied.has(k))occupied.set(k,new Set());return occupied.get(k)}
  for(const w of wires){
   if(!w[4])throw Error('Prepare a route before allocating connector ports');
   const previous=Array.isArray(w[4].ports)?w[4].ports:[];
   w[4].ports=[null,null];
   for(let side=0;side<2;side++){
    const value=previous[side],used=slots(w[side]);
    if(valid(value)&&!used.has(value)){used.add(value);w[4].ports[side]=value}
    else pending.push([w,side,used]);
   }
  }
  for(const [w,side,used] of pending){let n=0;while(used.has(n))n++;used.add(n);w[4].ports[side]=n}
  return index(wires);
 }
 function next(map,k,limit=Infinity,requested=null){
  const used=map.get(k)||new Map();
  if(valid(requested))return requested<limit&&!used.has(requested)?requested:null;
  let n=0;while(used.has(n))n++;
  return n<limit?n:null;
 }
 function issues(map,styles,sizes){
  return [...map].flatMap(([k,entries])=>{
   const limit=capacity(k,styles,sizes),over=[...entries.keys()].filter(n=>n>=limit);
   return over.length?[{terminal:k,count:entries.size,limit,overflow:over.length}]:[];
  });
 }
 // Move a lead to an individual visual inlet; preserve all orthogonal turns
 // and the shared inter-box route. For a screw, the displacement is zero.
 function shift(sections,origin,destination){
  const result=sections.map(s=>({...s,points:s.points.map(p=>p.slice())}));
  function lead(pts,offset,reverse){
   const [dx,dy]=offset;
   if(!dx&&!dy)return;
   const first=reverse?pts.length-1:0,next=first+(reverse?-1:1);
   if(!pts[next])return;
   const vertical=pts[first][0]===pts[next][0],horizontal=pts[first][1]===pts[next][1];
   if(vertical&&dx){pts[first][0]+=dx;pts[next][0]+=dx}
   else if(horizontal&&dy){pts[first][1]+=dy;pts[next][1]+=dy}
  }
  if(result.length){lead(result[0].points,origin,false);lead(result.at(-1).points,destination,true)}
  return result;
 }
 return {splice,bus,capacity,installed,index,allocate,next,issues,shift};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ConnectionPorts;
