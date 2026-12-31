const assert=require('node:assert/strict');
const {create}=require('../circuito-lab/wire-routing.js');
const Ports=require('../circuito-lab/connection-ports.js');
const rows=[['1','2','3','4'],['A','B','C','D'],['W','X','Y','Z']];
const boxes=new Map(),pos={};
rows.forEach((row,r)=>row.forEach((id,c)=>{
 const box={x:191+c*250,y:51+r*228,r,c};boxes.set(id,box);
 for(const [p,dx,dy] of [['H',110,70],['N',42,70],['T',76,120],['G',184,183]])pos[id+'.'+p]=[box.x+dx,box.y+dy];
}));
const slots={};rows.flat().forEach((id,i)=>{
 for(let n=0;n<3;n++){const e='E'+([1,13,27][n]+i);slots[e]=id;pos[e]=[boxes.get(id).x+187,boxes.get(id).y+58+n*48]}
});
['1','2','3','4','N','T'].forEach((id,i)=>pos['P.'+id]=[133,141+i*55]);
const owner=end=>slots[end]||end.split('.')[0];
const router=create(rows,boxes,owner,546);
const endpoints=Object.keys(pos);
let pairs=0;
for(const a of endpoints)for(const b of endpoints){
 if(a===b)continue;
 const w=[a,b,'auto'];router.prepare([w]);const s=router.sections(w,pos);
 assert(router.validRoute(a,b,w[4]));
 assert.deepEqual(s[0].points[0],pos[a]);
 assert.deepEqual(s.at(-1).points.at(-1),pos[b]);
 assert.equal(s.length,w[4].nodes.length+1);
 for(let i=0;i<s.length;i++){
  if(i)assert.deepEqual(s[i-1].points.at(-1),s[i].points[0],'continuity');
  const points=s[i].points;
  for(let j=1;j<points.length;j++){
   const [x,y]=points[j], [px,py]=points[j-1];
   assert(Number.isFinite(x)&&Number.isFinite(y));
   assert(x===px||y===py,'orthogonal routing');
  }
 }
 const offset=k=>Ports.splice(k)?[7,0]:Ports.bus(k)?[0,5]:[0,0];
 const shift=Ports.shift(s,offset(a),offset(b));
 assert.deepEqual(shift[0].points[0],pos[a].map((n,i)=>n+offset(a)[i]));
 assert.deepEqual(shift.at(-1).points.at(-1),pos[b].map((n,i)=>n+offset(b)[i]));
 for(let i=0;i<shift.length;i++){
  if(i)assert.deepEqual(shift[i-1].points.at(-1),shift[i].points[0]);
  const p=shift[i].points;for(let j=1;j<p.length;j++)assert(p[j][0]===p[j-1][0]||p[j][1]===p[j-1][1],'physical port offset is orthogonal');
 }
 const reverse=[b,a,'auto'];router.prepare([reverse]);assert.deepEqual(reverse[4].nodes,w[4].nodes.slice().reverse());
 pairs++;
}
const w=[['P.1','4.H','negro'],['P.N','4.N','blanco'],['P.T','4.G','verde']];
router.prepare(w);
const old=structuredClone(w),oldGeometry=w.map(x=>router.sections(x,pos));
for(let i=0;i<14;i++){w.push(['P.2','4.H','rojo']);router.prepare(w)}
assert.deepEqual(w.slice(0,3),old);
assert.deepEqual(w.slice(0,3).map(x=>router.sections(x,pos)),oldGeometry);
w.splice(0,1);router.prepare(w);assert.deepEqual(w.slice(0,2),old.slice(1));
const reload=JSON.parse(JSON.stringify(w));router.prepare(reload);assert.deepEqual(reload,w);
assert.equal(new Set(w.map(x=>x[4].lanes[0])).size,w.length);
const legacy=['P.1','4.H','negro',[2]];router.prepare([legacy]);assert.deepEqual(legacy[3],[2,3,4]);
const open=['1.H','Z.H','rojo',[1]];router.prepare([open]);assert.deepEqual(open[3],[1,2]);
const last=['W.N','Z.N','blanco',[2]];router.prepare([last]);assert.deepEqual(last[3],[4]);
const malformed=['1.H','1.N','auto',[999]];router.prepare([malformed]);assert(malformed[3].length>0);
const lower=['P.1','W.H','negro'];router.prepare([lower]);assert.deepEqual(lower[4].nodes,['P','W']);
const lowerSection=router.sections(lower,pos)[1];assert(lowerSection.points.some(([x,y])=>x>191&&x<221&&y===546));
console.log('PASS:',pairs,'endpoint pairs; contiguous, orthogonal, exact endpoints; stable add/delete/reload; legacy open-section migration; lower entry.');
