const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const D=require('../circuito-lab/diagnostics.js');
const code=fs.readFileSync(__dirname+'/../circuito-lab/model.js','utf8');
function solve(wires,switches={},extra=''){
 const ctx=vm.createContext({wires,switches});
 vm.runInContext(code+'\n'+extra+'\nresult=solve(wires.filter(w=>!w[3]?.length),switches,["E1","E2"],{});',ctx);
 return ctx.result;
}
const w=(a,b,missing=[])=>[a,b,'auto',missing];
test('short identifies exact external wires through a closed switch, not unrelated or incomplete wires',()=>{
 const wires=[w('P.1','A.1'),w('P.1','1.H',[1]),w('A.2','E1'),w('E1','P.N'),w('P.2','W.H')];
 const open=solve(wires,{A:false});assert.equal(open.faults.length,0);
 const closed=solve(wires,{A:true});assert.equal(closed.faults.length,1);
 const issues=D.collect(closed,wires);
 const short=issues.find(i=>i.code==='short');assert.deepEqual(short.indices,[0,2,3]);assert.ok(short.pins.includes('A.1'));assert.ok(short.pins.includes('A.2'));
 const pending=issues.find(i=>i.code==='open-wire');assert.deepEqual(pending.indices,[1]);
});
test('ground faults, neutral polarity and connector overflow distinguish severity',()=>{
 const wires=[w('P.N','1.H'),w('P.1','1.N'),w('P.T','1.T'),w('P.2','2.G')];
 const issues=D.collect(solve(wires),wires,[{terminal:'1.N',count:2,limit:1}]);
 assert.ok(issues.some(i=>i.code==='polarity'&&i.severity==='warning'));const ground=issues.find(i=>i.code==='box-ground');
 assert.equal(ground.severity,'fault');assert.deepEqual(ground.indices,[3]);assert.ok(issues.some(i=>i.code==='capacity'));
});
test('correctly wired series lamps do not acquire reverse polarity fault',()=>{
 const wires=[w('P.1','1.H'),w('1.N','2.H'),w('2.N','P.N'),w('P.T','1.T'),w('P.T','2.T')];
 const result=solve(wires);assert.equal(result.readings['1'],60);assert.equal(result.readings['2'],60);assert.equal(D.collect(result,wires).length,0);
});
test('GFCI TEST and RESET distinguish warning from protection faults',()=>{
 const wires=[w('P.1','W.H'),w('P.N','W.N'),w('P.T','W.T')];
 let r=solve(wires,{},'configureOutlet(deviceList.find(d=>d.id==="W"),"GFCI 5-15R");');
 assert.ok(D.collect(r,wires).some(i=>i.code==='gfci-open'));assert.equal(r.faults.length,0);
 r=solve(wires,{},'configureOutlet(deviceList.find(d=>d.id==="W"),"GFCI 5-15R");deviceList.find(d=>d.id==="W").trip=false;');
 assert.equal(D.collect(r,wires).length,0);
});
