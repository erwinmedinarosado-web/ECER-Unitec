/* Stable, schematic conductor routing. The electrical solver still uses endpoints
   and the installed/open flags; route slots affect drawing only, not ampacity. */
const WiringRouter=(()=>{
 const OFFSETS=[0,-3.4,3.4,-6.8,6.8,-8.1,8.1,-1.7,1.7,-5.1,5.1];
 const offset=slot=>OFFSETS[slot%OFFSETS.length];
 const edgeKey=(a,b)=>[a,b].sort().join('|');
 const validSlot=n=>Number.isSafeInteger(n)&&n>=0&&n<100000;
 const point=(x,y)=>[x,y];
 function create(rows,boxes,ownerOf,lowerEntryY){
  function adjacent(a,b){
   if(a==='P'||b==='P')return a!==b&&['1','W'].includes(a==='P'?b:a);
   const x=boxes.get(a),y=boxes.get(b);
   return !!(x&&y&&Math.abs(x.r-y.r)+Math.abs(x.c-y.c)===1);
  }
  // Preserve the original top/bottom panel entrance and corner preference.
  // Each old long section expands to one section for every neighboring box.
  function plan(a,b){
   const start=ownerOf(a),finish=ownerOf(b),nodes=[start],groups=[[0]];
   if(start===finish)return {nodes,groups:[...groups,[1]]};
   const other=start==='P'?finish:start,entry=(start==='P'||finish==='P')&&boxes.get(other)?.r===2?'W':'1';
   const from=start==='P'?entry:start,to=finish==='P'?entry:finish;
   function leg(next){
    const current=nodes.at(-1);
    if(current===next)return;
    const indices=[];
    function step(id){indices.push(nodes.length);nodes.push(id)}
    if(current==='P'||next==='P')step(next);
    else{
     let {r,c}=boxes.get(current);const target=boxes.get(next);
     while(r!==target.r){r+=Math.sign(target.r-r);step(rows[r][c])}
     while(c!==target.c){c+=Math.sign(target.c-c);step(rows[r][c])}
    }
    groups.push(indices);
   }
   if(start==='P')leg(entry);
   const f=boxes.get(from),t=boxes.get(to);
   const corner=f.r<=t.r?rows[t.r][f.c]:rows[f.r][t.c];
   leg(corner);leg(to);
   if(finish==='P')leg('P');
   groups.push([nodes.length]);
   return {nodes,groups};
  }
  function validRoute(a,b,route){
   if(!route||route.v!==1||!Array.isArray(route.nodes)||!Array.isArray(route.lanes)||!Array.isArray(route.hubs))return false;
   const n=route.nodes;
   return n.length>=1&&n.length<=boxes.size+1&&n[0]===ownerOf(a)&&n.at(-1)===ownerOf(b)&&
    n.every(id=>id==='P'||boxes.has(id))&&new Set(n).size===n.length&&
    n.slice(1).every((id,i)=>adjacent(n[i],id))&&route.lanes.length===n.length-1&&route.hubs.length===n.length&&
    route.lanes.every(validSlot)&&route.hubs.every(validSlot);
  }
  function prepare(wires){
   const usedEdges=new Map(),usedHubs=new Map();
   const get=(m,k)=>{if(!m.has(k))m.set(k,new Set());return m.get(k)};
   const reserve=(m,key,slot)=>get(m,key).add(slot);
   const take=(m,key)=>{const set=get(m,key);let i=0;while(set.has(i))i++;set.add(i);return i};
   const missingFor=(missing,max)=>Array.isArray(missing)?[...new Set(missing.filter(i=>Number.isInteger(i)&&i>=0&&i<=max))]:[];
   // Reserve valid existing assignments first, regardless of insertion/deletion order.
   const pending=[];
   for(const w of wires){
    const [a,b,,missing,route]=w;
    if(validRoute(a,b,route)){
     route.nodes.forEach((id,i)=>reserve(usedHubs,id,route.hubs[i]));
     route.nodes.slice(1).forEach((id,i)=>reserve(usedEdges,edgeKey(route.nodes[i],id),route.lanes[i]));
     w[3]=missingFor(missing,route.nodes.length);
    }else pending.push(w);
   }
   for(const w of pending){
    const [a,b,,missing,oldRoute]=w,{nodes,groups}=plan(a,b);
    w[4]={v:1,nodes,hubs:nodes.map(id=>take(usedHubs,id)),lanes:nodes.slice(1).map((id,i)=>take(usedEdges,edgeKey(nodes[i],id)))};
    // Never silently close a legacy open conductor when expanding its route.
    if(oldRoute?.v===1){
     w[3]=missingFor(missing,nodes.length);
     if(Array.isArray(missing)&&missing.length&&!w[3].length)w[3]=[0];
    }else{
     w[3]=[...new Set((Array.isArray(missing)?missing:[]).flatMap(i=>groups[i]||[]))];
     if(Array.isArray(missing)&&missing.length&&!w[3].length)w[3]=[0];
    }
   }
  }
  function sections(w,pos){
   const [a,b,,,route]=w,{nodes,hubs,lanes}=route;
   const panelLower=nodes.includes('P')&&(nodes[0]==='P'?nodes[1]:nodes.at(-2))==='W';
   const hub=(id,slot)=>{
    const d=offset(slot),box=boxes.get(id);
    return id==='P'?point(147+d/2,(panelLower?lowerEntryY:185)+d):
     point(box.x+145+d/2,box.y+134+d/2);
   };
   const anchors=nodes.map((id,i)=>hub(id,hubs[i]));
   function lead(end,anchor,slot){
    const id=ownerOf(end),[x,y]=pos[end],box=boxes.get(id),[hx,hy]=anchor,d=offset(slot);
    if(id==='P')return [[x,y],[hx,y],anchor];
    const localX=x-box.x;
    if(/^E\d+$/.test(end)){
     // The connector dot is below its body: exit downward before turning.
     const aisle=box.x+164+d/2,tail=y+5;
     return [[x,y],[x,tail],[aisle,tail],[aisle,hy],anchor];
    }
    if(end.endsWith('.G')){
     const aisle=box.x+162+d/2;
     return [[x,y],[aisle,y],[aisle,hy],anchor];
    }
    // Device screws and pigtails leave outwards, around the housing rather
    // than through its face; the bottom corridor stays below the device.
    if(localX<65){
     const aisle=box.x+18+d/3,bottom=box.y+140+d/4;
     return [[x,y],[aisle,y],[aisle,bottom],[hx,bottom],anchor];
    }
    if(localX>90){
     const aisle=box.x+129+d/3;
     return [[x,y],[aisle,y],[aisle,hy],anchor];
    }
    const bottom=box.y+140+d/4;
    return [[x,y],[x,bottom],[hx,bottom],anchor];
   }
   function edge(i){
    const from=nodes[i],to=nodes[i+1],p=anchors[i],q=anchors[i+1],d=offset(lanes[i]);
    if(from==='P'||to==='P'){
     const other=from==='P'?to:from,box=boxes.get(other),panel=from==='P'?p:q,inside=from==='P'?q:p;
     const y=(other==='W'?lowerEntryY:185)+d;
     const turnX=other==='W'?box.x+18+d/3:inside[0];
     const bottom=box.y+140+d/4;
     const pts=other==='W'?[panel,[panel[0],y],[turnX,y],[turnX,bottom],[inside[0],bottom],inside]:
      [panel,[panel[0],y],[inside[0],y],inside];
     return from==='P'?pts:pts.reverse();
    }
    const f=boxes.get(from),t=boxes.get(to);
    if(f.r===t.r){
     const forward=f.c<t.c,left=forward?f:t,right=forward?t:f,begin=forward?p:q,end=forward?q:p;
     const y=left.y+134+d,leftAisle=left.x+159+d/3,out=left.x+211+d/3,below=left.y+165+d/4;
     const rightAisle=right.x+18+d/3,bottom=right.y+140+d/4;
     // E3 sits near the right-hand conduit. Pass below the connector, and
     // travel through the adjacent box's bottom aisle instead of its device.
     const pts=[begin,[leftAisle,begin[1]],[leftAisle,below],[out,below],[out,y],[rightAisle,y],
      [rightAisle,bottom],[end[0],bottom],end];
     return forward?pts:pts.reverse();
    }
    const forward=f.r<t.r,upper=forward?f:t,begin=forward?p:q,end=forward?q:p;
    const x=upper.x+145+d,aisle=upper.x+160+d/3,bottom=upper.y+190;
    // Clear the switch controls before joining the exact vertical bore.
    const pts=[begin,[aisle,begin[1]],[aisle,bottom],[x,bottom],[x,end[1]],end];
    return forward?pts:pts.reverse();
   }
   const clean=pts=>pts.filter((p,i)=>!i||p[0]!==pts[i-1][0]||p[1]!==pts[i-1][1]);
   const result=[{label:'Desde '+a,points:clean(lead(a,anchors[0],hubs[0]))}];
   for(let i=0;i<nodes.length-1;i++)result.push({label:nodes[i]+' a '+nodes[i+1],points:clean(edge(i))});
   result.push({label:'Hasta '+b,points:clean(lead(b,anchors.at(-1),hubs.at(-1)).reverse())});
   return result;
  }
  return {plan,prepare,sections,validRoute,adjacent};
 }
 return {create};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=WiringRouter;
