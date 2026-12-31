const {test}=require('node:test'),assert=require('node:assert/strict'),P=require('../circuito-lab/connection-ports.js');
function w(a,b,ports=[],missing=[]){return [a,b,'rojo',missing,{nodes:['1','2'],ports}]}
test('stable independent physical ports, reload, open ends, legacy overflow and capacity',()=>{
 const a=w('E1','1.H',[2,0]),b=w('E1','P.N',[0,1]),c=w('E1','2.H');
 let map=P.allocate([a,b,c]);assert.deepEqual(c[4].ports,[1,0]);assert.equal(P.next(map,'E1',3),null);
 map=P.allocate([a,c]);assert.deepEqual(a[4].ports,[2,0]);assert.deepEqual(c[4].ports,[1,0]);assert.equal(P.next(map,'E1',3),0);
 assert.equal(P.next(map,'E1',3,2),null);assert.equal(P.next(map,'E1',3,0),0);
 const d=w('E1','2.H',[0,0],[0]);map=P.allocate([a,c,d]);assert.equal(map.get('E1').get(0).installed,false);
 assert.equal(P.issues(map,{E1:'lever'},{E1:2}).length,2);
 assert.deepEqual(P.allocate(JSON.parse(JSON.stringify([a,c,d]))).get('E1').size,3);
 assert.equal(P.capacity('P.N'),12);assert.equal(P.capacity('E1',{},{}),5);assert.equal(P.capacity('E1',{E1:'lever'},{E1:2}),2);assert.equal(P.capacity('1.H'),1);
});
test('port offsets preserve orthogonal leads and route endpoints',()=>{
 const sections=[{label:'origin',points:[[10,10],[10,15],[30,15],[30,30]]},{label:'edge',points:[[30,30],[42,30]]},{label:'end',points:[[42,30],[42,20],[50,20],[50,10]]}];
 const a=P.shift(sections,[4,0],[-4,0]);assert.deepEqual(a[0].points[0],[14,10]);assert.deepEqual(a[2].points.at(-1),[46,10]);
 for(const section of a)for(let i=1;i<section.points.length;i++)assert(section.points[i][0]===section.points[i-1][0]||section.points[i][1]===section.points[i-1][1]);
 assert.deepEqual(sections[0].points[0],[10,10]);
});
