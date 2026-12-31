const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const F=require('../circuito-lab/current-flow.js');
const code=fs.readFileSync(__dirname+'/../circuito-lab/model.js','utf8');
function measures(wires,switches={}){
 const ctx=vm.createContext({wires,switches});
 vm.runInContext(code+'\nresult=solve(wires,switches,["E1"],{}).wireMeasurements();',ctx);
 return ctx.result;
}
test('opposite split-phase legs and neutral use signed current in wire orientation',()=>{
 const wires=[['P.1','1.H'],['P.N','1.N'],['P.2','2.H'],['P.N','2.N']];
 const r=measures(wires);assert.equal(r[0].signedAmps,.5);assert.equal(r[1].signedAmps,-.5);assert.equal(r[2].signedAmps,-.5);assert.equal(r[3].signedAmps,.5);
 assert.ok(r.every(r=>r.amps===.5));
});
test('direction reverses when conductor endpoints are reversed; an open switch has zero current',()=>{
 let r=measures([['1.H','P.1'],['P.N','1.N']]);assert.equal(r[0].signedAmps,-.5);
 r=measures([['P.1','A.1'],['A.2','1.H'],['P.N','1.N']],{A:false});assert.ok(r.every(r=>Math.abs(r.signedAmps||0)<1e-6));
});
test('ideal parallel connections are indeterminate, not assigned fabricated flow',()=>{
 const r=measures([['P.1','E1'],['P.1','1.H'],['E1','1.H'],['P.N','1.N']]);
 assert.equal(r[0].signedAmps,null);assert.equal(r[1].signedAmps,null);assert.equal(r[2].signedAmps,null);assert.equal(r[3].amps,.5);
});
test('flow markers share period, reverse their phase, obey speed, and omit unknown/zero current',()=>{
 const a=F.markers(300,.5),b=F.markers(300,-.5);assert.equal(a.length,3);assert.equal(a[1].label,true);
 assert.equal(a[0].duration,b[0].duration);assert.equal(a[0].points[0],b[0].points[1]);assert.equal(a[0].points[1],b[0].points[0]);
 assert.equal(F.markers(45,1,{speed:2})[0].duration,3.5);
 assert.equal(F.markers(300,null).length,0);assert.equal(F.markers(300,0).length,0);
 assert.deepEqual(F.along([[0,0],[10,0],[10,10]],.75),[10,5]);
});
