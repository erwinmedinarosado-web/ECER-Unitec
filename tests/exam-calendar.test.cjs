const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const data=JSON.parse(read('fechas-examenes.json'));
const {calendarState}=require('../fechas-examenes.js'),{calendarFile}=require('../calendario-examenes.js');
test('exam publication, HTML and exports use the same official civil dates',()=>{
 const html=read('examenes.html');
 for(const value of [data.verifiedOn,data.applicationOpen,data.applicationDeadline,...data.exams.flatMap(e=>e.dates)])assert.ok(html.includes('datetime="'+value+'"'),value);
 assert.ok(html.includes('data-application-open="'+data.applicationOpen+'"'));
 assert.ok(html.includes('data-application-deadline="'+data.applicationDeadline+'"'));
 assert.equal(data.convocation,'Primavera 2027');
 assert.equal(data.exams[0].dates[0],'2027-04-06');
 assert.deepEqual(data.exams[2].dates,['2027-04-22','2027-04-23','2027-04-24','2027-04-25']);
 for(let i=0;i<data.exams.length;i++){
  const ics=calendarFile(data,i).replace(/\r\n /g,'');
  assert.ok(ics.includes('DTSTART;VALUE=DATE:'+data.exams[i].dates[0].replaceAll('-','')));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270301'));
  assert.ok(ics.includes('URL:'+data.source));
  if(i<2)assert.ok(ics.includes('comienzo del periodo'));
  else assert.ok(ics.includes('DTEND;VALUE=DATE:20270426'));
 }
});
test('application opens and closes on the official dates and freshness expires after seven days',()=>{
 const state=t=>calendarState(t,data.verifiedOn,data.applicationDeadline,'2027-04-25',data.applicationOpen);
 assert.equal(state('2026-12-31').notOpen,true);
 assert.equal(state('2027-01-14').notOpen,true);
 assert.equal(state('2027-01-15').notOpen,false);
 assert.equal(state('2027-03-01').closed,false);
 assert.equal(state('2027-03-02').closed,true);
 assert.equal(state('2027-01-07').stale,false);
 assert.equal(state('2027-01-08').stale,true);
 assert.equal(state('2027-04-25').past,false);
 assert.equal(state('2027-04-26').past,true);
});
