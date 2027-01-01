const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const R=require('../examen-repaso.js');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const bank=vm.runInNewContext(read('programa-1.js')+';BANK');
test('confidence survives reloading and older attempts start unrated',()=>{
 const record=JSON.parse(JSON.stringify({confidence:['sure','unsure','guess','oops','constructor',[]]}));
 assert.deepEqual(R.ratings(record,6),['sure','unsure','guess','','','']);
 assert.deepEqual(R.ratings({},2),['','']);
});
test('confidence filters distinguish skipped, flagged, uncertain and confidently missed questions',()=>{
 const selected=[1,0,null,1,0],items=selected.map(()=>({answer:1}));
 assert.deepEqual(R.summary(items,selected,['guess','sure','','unsure','']),{rated:3,skipped:1,lucky:1,surprise:1,uncertain:2});
 assert.equal(R.matches('flagged',true,1,'',true),true);
 assert.equal(R.matches('wrong',false,null,'',false),true);
 assert.equal(R.matches('surprise',false,null,'sure',false),false);
});
test('formula substitution and invalid numbers',()=>{
 for(const [mode,x,y,expected] of [['VIR',2,60,120],['IVR',120,60,2],['RVI',120,2,60],['PVI',120,2,240]])assert.equal(R.solve(mode,x,y),expected);
 for(const n of [0,NaN,-1,Infinity])assert.throws(()=>R.solve('IVR',120,n));
});
test('all bank entries carry searchable source and reference metadata',()=>{
 assert.equal(bank.length,320);
 for(const q of bank){
  assert.ok(R.searchable(q).includes(q.source));for(const r of q.references||[])assert.ok(R.searchable(q).includes(r.label));
  if(q.originalEvidence)assert.equal(R.source(q),'adapted');
 }
 assert.ok(bank.some(q=>R.searchable(q).includes('NEC')));
});
test('50-question exam retains quotas, unique IDs and shuffled explanation alignment',()=>{
 const context=vm.createContext({});
 vm.runInContext(read('programa-1.js')+'\n'+read('aprendizaje.js')+'\n'+read('motor-estudio.js').split("$('start').onclick")[0],context);
 for(let i=0;i<10;i++){
  const exam=context.balancedQuestions();
  assert.equal(new Set(exam.map(q=>q.id)).size,50);
  for(const [group,n] of [['calculos',10],['circuitos',8],['aplicaciones',32]])assert.equal(exam.filter(q=>q.examGroup===group).length,n);
 }
 for(const q of bank.filter(q=>q.optionExplanations)){
  const ordered=context.orderedQuestion(q,[2,3,1,0]);
  assert.equal(ordered.options[ordered.answer],q.options[q.answer]);
  assert.equal(ordered.optionExplanations[0],q.optionExplanations[2]);
 }
});
