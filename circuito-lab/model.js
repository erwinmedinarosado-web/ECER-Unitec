// Signed RMS potentials represent the opposite legs of the ideal split-phase supply.
const switchSpecs={
 rocker:{label:'Balancín sencillo',pins:['1','2','T'],base:'single'},
 rocker3:{label:'Balancín de 3 vías',pins:['C','V1','V2','T'],base:'three'},
 single:{label:'Sencillo',pins:['1','2','T']},
 three:{label:'3 vías',pins:['C','V1','V2','T']},
 four:{label:'4 vías',pins:['A1','A2','B1','B2','T']},
 dual:{label:'Doble',pins:['L','S1','S2','T'],keys:2},
 triple:{label:'Triple',pins:['L','S1','S2','S3','T'],keys:3},
 pilot:{label:'Con luz piloto',pins:['1','2','N','T']},
 bipolar:{label:'Bipolar',pins:['L1','L2','S1','S2','T']}
};
const outletSpecs={
 '5-15R TR':{rating:'15 A · 125 V · obturadores',pins:['H','N','H2','N2','T']},
 '5-20R WR':{rating:'20 A · 125 V · intemperie',pins:['H','N','H2','N2','T']},
 'GFCI 5-15R':{rating:'15 A · 125 V',pins:['H','N','HS','NS','T'],gfci:true},
 'GFCI 5-20R':{rating:'20 A · 125 V',pins:['H','N','HS','NS','T'],gfci:true},
 'L5-30R':{rating:'30 A · 125 V',pins:['H','N','T'],locking:true},
 'L14-30R':{rating:'30 A · 125/250 V',pins:['X','Y','N','T'],locking:true},
 '5-15R':{rating:'15 A · 125 V',pins:['H','N','H2','N2','T']},
 '5-20R':{rating:'20 A · 125 V',pins:['H','N','H2','N2','T']},
 '6-15R':{rating:'15 A · 250 V',pins:['X','Y','T']},
 '6-20R':{rating:'20 A · 250 V',pins:['X','Y','T']},
 '14-30R':{rating:'30 A · 125/250 V',pins:['X','Y','N','T']},
 '14-50R':{rating:'50 A · 125/250 V',pins:['X','Y','N','T']}
};
const defaultOutlets={W:'5-15R',X:'5-15R',Y:'6-15R',Z:'5-15R'};
function configureOutlet(d,model){
 if(d.model!==model)d.trip=true;
 d.model=model;d.pins=outletSpecs[model].pins;d.type=d.pins[0]==='H'?'outlet':'240';
}
const defaultSwitchTypes={A:'single',B:'three',C:'three',D:'single'};
const deviceList=[
 ...['1','2','3','4'].map(id=>({id,type:'lamp',pins:['H','N','T']})),
 ...Object.entries(defaultSwitchTypes).map(([id,type])=>({id,type,pins:switchSpecs[type].pins})),
 ...Object.entries(defaultOutlets).map(([id,model])=>{const d={id};configureOutlet(d,model);return d})
];
const sources={'P.1':120,'P.2':-120,'P.3':120,'P.4':-120,'P.N':0};
function terminals(){return [...Object.keys(sources),'P.T',...deviceList.map(d=>d.id+'.G'),...deviceList.filter(d=>!d.empty).flatMap(d=>d.pins.map(p=>d.id+'.'+p))]}
function solve(wires,switches,junctions=[],lamps={}){
 const parent=new Map(terminals().concat(junctions).map(k=>[k,k]));
 function root(k){while(parent.get(k)!==k){parent.set(k,parent.get(parent.get(k)));k=parent.get(k)}return k}
 const contacts=wires.map(([a,b])=>[a,b]);
 function join(a,b,internal=true){if(internal)contacts.push([a,b]);parent.set(root(a),root(b))}
 for(const d of deviceList.filter(d=>!d.empty&&d.pins.includes('H2'))){
  join(d.id+'.H',d.id+'.H2');join(d.id+'.N',d.id+'.N2');
 }
 for(const [a,b] of wires)join(a,b,false);
 for(const d of deviceList.filter(d=>!d.empty&&outletSpecs[d.model]?.gfci&&!d.trip)){
  join(d.id+'.H',d.id+'.HS');join(d.id+'.N',d.id+'.NS');
 }
 for(const d of deviceList.filter(d=>!d.empty&&switchSpecs[d.type])){
  const id=d.id,active=switches[id];
  const contact=(a,b)=>join(id+'.'+a,id+'.'+b);
  switch(switchSpecs[d.type].base||d.type){
   case 'single':case 'pilot':if(active)contact('1','2');break;
   case 'three':contact('C',active?'V2':'V1');break;
   case 'four':contact('A1',active?'B2':'B1');contact('A2',active?'B1':'B2');break;
   case 'bipolar':if(active){contact('L1','S1');contact('L2','S2')}break;
   default:for(let n=1;n<=switchSpecs[d.type].keys;n++)if(switches[id+':'+n])contact('L','S'+n);
  }
 }
 const byRoot=new Map(),fixed=new Map(),faults=[],warnings=[],diagnostics=[];
 function report(severity,code,message,pins=[],path=null){
  (severity==='fault'?faults:warnings).push(message);
  if(!diagnostics.some(issue=>issue.message===message))diagnostics.push({severity,code,message,pins,path});
 }
 for(const [p,v] of Object.entries(sources)){
 const r=root(p);if(byRoot.has(r)){report('fault',fixed.get(r)===v?'joined-feeds':'short',(fixed.get(r)===v?'Alimentadores distintos unidos':'Cortocircuito entre alimentaciones')+' ('+byRoot.get(r)+' y '+p+').',[byRoot.get(r),p],[byRoot.get(r),p])}byRoot.set(r,p);fixed.set(r,v)}
 const earth=root('P.T');
 for(const d of deviceList){
  const g=root(d.id+'.G');
  if(fixed.has(g))report('fault','box-ground',d.id+' · El tornillo verde de la caja está unido a '+(fixed.get(g)===0?'neutro':'línea')+'.',[d.id+'.G',byRoot.get(g)],[d.id+'.G',byRoot.get(g)]);
  else if(g!==earth&&wires.some(w=>w.slice(0,2).includes(d.id+'.G')))report('warning','ground-open',d.id+' · El tornillo verde de la caja carece de continuidad con la tierra del panel.',[d.id+'.G','P.T']);
 }
 if(fixed.has(earth))report('fault','ground-source',fixed.get(earth)===0?'Unión de neutro y tierra en el tablero de práctica.':'Contacto de línea con tierra de equipos.',['P.T',byRoot.get(earth)],['P.T',byRoot.get(earth)]);
 const loads=deviceList.filter(d=>!d.empty&&d.type==='lamp').map(d=>[root(d.id+'.H'),root(d.id+'.N'),(lamps[d.id]?.watts??60)/14400]);
 const adj=new Map();function neighbor(a,b,g){if(!adj.has(a))adj.set(a,[]);adj.get(a).push([b,g])}
 for(const [a,b,g] of loads){if(a!==b){neighbor(a,b,g);neighbor(b,a,g)}}
 if(adj.has(earth))for(const d of deviceList.filter(d=>!d.empty&&d.type==='lamp'))for(const p of ['H','N'])if(root(d.id+'.'+p)===earth)report('fault','active-ground',d.id+' · Conductor de tierra utilizado como conexión de luminaria.',[d.id+'.'+p,'P.T'],[d.id+'.'+p,'P.T']);
 // Equivalent conductance at rated voltage is P / (120 V)². Floating islands have no reference.
 let reached=new Set(fixed.keys()),queue=[...reached];for(const a of queue)for(const [b] of adj.get(a)||[])if(!reached.has(b)){reached.add(b);queue.push(b)}
 let unknown=[...reached].filter(r=>!fixed.has(r)),n=unknown.length;
 let matrix=unknown.map((r,i)=>{let row=Array(n+1).fill(0);for(const [t,g] of adj.get(r)||[]){row[i]+=g;if(fixed.has(t))row[n]+=g*fixed.get(t);else row[unknown.indexOf(t)]-=g}return row});
 for(let i=0;i<n;i++){let f=matrix[i][i];for(let k=i;k<=n;k++)matrix[i][k]/=f;for(let j=0;j<n;j++)if(j!==i){let m=matrix[j][i];for(let k=i;k<=n;k++)matrix[j][k]-=m*matrix[i][k]}}
 const volts=new Map(fixed);unknown.forEach((r,i)=>volts.set(r,matrix[i][n]));
 function read(a,b){a=root(a);b=root(b);if(a===b)return 0;const first=a===earth?0:volts.get(a),second=b===earth?0:volts.get(b);if(first===undefined||second===undefined)return null;return Math.abs(first-second)}
 const readings={},wired=new Set(wires.flatMap(w=>w.slice(0,2)));
 for(const d of deviceList){if(d.empty){readings[d.id]=null;continue}const [a,b]=d.pins;const v=read(d.id+'.'+a,d.id+'.'+b);readings[d.id]=outletSpecs[d.model]?.gfci&&d.trip?0:v;
 if((d.model||d.type==='lamp')&&d.pins.some(p=>wired.has(d.id+'.'+p))){
  const powerPins=d.pins.slice(0,2);
  for(const p of powerPins){
   const equivalent=d.pins.includes(p+'2')&&wired.has(d.id+'.'+p+'2');
   if(!wired.has(d.id+'.'+p)&&!equivalent)report('warning','missing-pin',d.id+' · El borne '+p+' está sin conductor; el circuito de este dispositivo está incompleto.',[d.id+'.'+p]);
  }
  if(outletSpecs[d.model]?.gfci&&d.trip&&v>1)report('warning','gfci-open',d.id+' · GFCI abierto. En la simulación, comprueba la entrada y prueba RESET.',[d.id+'.H',d.id+'.N',d.id+'.HS',d.id+'.NS']);
 }
 const t=root(d.id+'.T');if(fixed.has(t)&&fixed.get(t)!==0)report('fault','equipment-ground','Línea conectada al borne de tierra de '+d.id+'.',[d.id+'.T',byRoot.get(t)],[d.id+'.T',byRoot.get(t)]);
 if(t===root('P.N')&&t!==earth)report('fault','equipment-ground','Neutro conectado al borne de tierra de '+d.id+'.',[d.id+'.T','P.N'],[d.id+'.T','P.N']);
 if(d.model&&d.pins.length===4&&v!==null&&v>1&&root(d.id+'.N')!==root('P.N'))report('warning','neutral-open',d.id+' · El borne N carece de continuidad con el neutro del panel.',[d.id+'.N','P.N']);
 if(d.type==='lamp'&&root(d.id+'.H')===root('P.N')&&fixed.has(root(d.id+'.N'))&&fixed.get(root(d.id+'.N'))!==0)report('warning','polarity',d.id+' · Fase y neutro invertidos respecto a los bornes H y N.',[d.id+'.H',d.id+'.N']);
 if(['outlet','240','lamp'].includes(d.type)){
 let active=d.pins.slice(0,2).map(p=>root(d.id+'.'+p));
 if(active.includes(earth))for(const p of d.pins.slice(0,2))if(root(d.id+'.'+p)===earth)report('fault','active-ground','Tierra usada como conductor de circuito en '+d.id+'.',[d.id+'.'+p,'P.T'],[d.id+'.'+p,'P.T']);
 if(v!==null&&v>1){if(t!==earth)report('warning','ground-open',d.id+' · Falta continuidad entre T y la tierra del panel.',[d.id+'.T','P.T']);const electronic=d.type==='lamp'&&lamps[d.id]?.type&&!['inc','halogen'].includes(lamps[d.id].type);
 if(d.type!=='240'&&v>(electronic?132:121))report('warning','overvoltage',d.id+(electronic?' · Tensión/voltaje fuera del rango modelado (132 V máximo).':' supera su valor nominal de 120 V.'),d.pins.slice(0,2).map(p=>d.id+'.'+p));if(d.type==='outlet'&&fixed.get(active[1])!==0)report('warning','polarity',d.id+' · El borne N no está al potencial del neutro; revisa la polaridad.',[d.id+'.H',d.id+'.N']);if(d.type==='240'&&Math.abs(v-240)>1)report('warning','voltage-240',d.id+' requiere 240 V en el ejercicio.',d.pins.slice(0,2).map(p=>d.id+'.'+p));}
 }}
 // A wire's current is fixed by Kirchhoff's law when removing it splits its ideal node.
 // Parallel ideal paths have no specified resistances for a unique current division.
 function wireMeasurements(){
  const graph=new Map(),loadCurrent=new Map();
  function edge(a,b,index){if(!graph.has(a))graph.set(a,[]);graph.get(a).push([b,index])}
  contacts.forEach(([a,b],index)=>{edge(a,b,index);edge(b,a,index)});
  for(const d of deviceList.filter(d=>!d.empty&&d.type==='lamp')){
   const h=d.id+'.H',n=d.id+'.N',vh=volts.get(root(h)),vn=volts.get(root(n));
   if(vh===undefined||vn===undefined)continue;
   const amps=(vh-vn)*(lamps[d.id]?.watts??60)/14400;
   loadCurrent.set(h,amps);loadCurrent.set(n,-amps);
  }
  function side(start,skip){
   const visited=new Set([start]),queue=[start];let current=0,source=false;
   for(const pin of queue){
    current+=loadCurrent.get(pin)||0;source||=Object.hasOwn(sources,pin);
    for(const [to,id] of graph.get(pin)||[])if(id!==skip&&!visited.has(to)){visited.add(to);queue.push(to)}
   }
   return {visited,current,source};
  }
  return wires.map(([a,b],i)=>{
   const voltage=read(a,'P.N'),left=side(a,i);
   let amps=null,signedAmps=null;
   if(!left.visited.has(b)){
    const isolated=left.source?side(b,i):left;
    if(!isolated.source){signedAmps=(left.source?1:-1)*isolated.current;amps=Math.abs(signedAmps)}
   }
   return {amps,signedAmps,voltage,watts:amps===null||voltage===null?null:amps*voltage};
  });
 }
 return {readings,read,wireMeasurements,faults:[...new Set(faults)],warnings,diagnostics,contacts};
}
const modelExamples={
 blank:[],
 four:[['P.1','B.C'],['B.V1','A.A1'],['B.V2','A.A2'],['A.B1','C.V1'],['A.B2','C.V2'],['C.C','1.H'],['P.N','1.N']],
 parallel:[['P.1','A.1'],['A.2','1.H'],['1.H','2.H'],['P.N','1.N'],['1.N','2.N']],
 series:[['P.1','A.1'],['A.2','1.H'],['1.N','2.H'],['2.N','P.N']],
 three:[['P.1','B.C'],['B.V1','C.V1'],['B.V2','C.V2'],['C.C','3.H'],['3.N','P.N']],
 outlets:[['P.1','W.H'],['P.N','W.N'],['P.2','X.H'],['P.N','X.N'],['P.3','Y.X'],['P.4','Y.Y']]
};
for(const [name,devices] of Object.entries({four:['A','B','C','1'],parallel:['A','1','2'],series:['A','1','2'],three:['B','C','3'],outlets:['W','X','Y']}))for(const id of devices)modelExamples[name].push(['P.T',id+'.T']);
