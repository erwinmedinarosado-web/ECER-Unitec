const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const {dateInfo,insight,prioritize}=require('../estudio-hoy.js');
const bank=vm.runInNewContext(read('programa-1.js')+';BANK'),t=Date.parse('2027-01-01T04:05:00Z');
const blank=()=>({history:[],topics:{},mistakes:[],srs:{}});
test('personal date takes precedence, handles past and missing dates',()=>{
 const cal={exams:[{dates:['2027-04-06']}]};
 assert.equal(dateInfo('2027-01-01',null,cal).days,95);
 assert.equal(dateInfo('2027-01-01',{date:'2027-01-01'},cal).days,0);
 assert.equal(dateInfo('2027-01-01',{date:'2026-12-31'},cal).days,-1);
 assert.equal(dateInfo('2027-01-01',null,null),null);
});
test('counts distinct answered questions across Puerto Rico midnight, skips unanswered items',()=>{
 const p=blank(),ctx=vm.createContext({});vm.runInContext(read('aprendizaje.js'),ctx);
 ctx.updateReviewCard(p,bank[0],true,t-360000,0);
 ctx.updateReviewCard(p,bank[1],false,t,null);
 ctx.updateReviewCard(p,bank[2],false,t,1);
 ctx.updateReviewCard(p,bank[2],false,t,null);
 assert.equal(insight(bank,p,t).completed,1);
 assert.equal(insight(bank,p,t).due,0);
 assert.equal(insight(bank,p,t+86400000).due,2);
});
test('practice ranks errors, due reviews, new items and then recent successes',()=>{
 const pool=Array.from({length:14},(_,id)=>({id})),p=blank();
 p.mistakes=['13'];p.srs[0]={due:t+1000};p.srs[10]={due:t};
 const picked=prioritize(pool,p,t);
 assert.equal(picked.length,10);assert.deepEqual(picked.slice(0,3).map(q=>q.id),[13,10,1]);
 assert.equal(pool[0].id,0);assert.ok(!picked.some(q=>q.id===0));
});
test('topic minimum and six-exam trend exclude practices',()=>{
 const p=blank();p.topics={'Ley de Ohm':{total:5,good:2},Potencia:{total:8,good:7},Fundamentos:{total:1,good:0}};
 p.history=[{kind:'topic',pct:0},...[90,80,70,60,70,50].map(pct=>({kind:'exam',pct}))];
 const d=insight(bank,p,t);assert.equal(d.change,20);assert.equal(d.next.topic,'Ley de Ohm');assert.equal(d.strong.topic,'Potencia');
 assert.equal(insight(bank,blank(),t).change,null);
});
test('dashboard dependencies, review anchors and IDs resolve',()=>{
 const html=read('index.html'),js=read('estudio-hoy.js'),review=read('repaso.html');
 for(const [,id] of js.matchAll(/(?:put|\$)\('(today\w+)'/g))assert.ok(html.includes('id="'+id+'"'),id);
 const ctx=vm.createContext({});vm.runInContext(read('aprendizaje.js'),ctx);
 for(const topic of new Set(bank.map(q=>q.topic)))assert.ok(review.includes('id="'+ctx.topicGuide(topic)+'"'));
 assert.ok(html.indexOf('premium-study.js')<html.indexOf('estudio-hoy.js'));
});
