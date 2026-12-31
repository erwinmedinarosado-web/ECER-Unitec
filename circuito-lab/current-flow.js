// The current is RMS. Animation is slowed and not electron velocity.
// A common oscillation period preserves opposite phases and conductor orientation.
(function(root){
 function markers(length,signedAmps,{speed=1}={}){
  if(!Number.isFinite(signedAmps)||Math.abs(signedAmps)<1e-6||length<=0)return [];
  const count=length<100?1:length<240?2:3,positive=signedAmps>0;
  const duration=7/(Number.isFinite(speed)&&speed>0?speed:1);
  return Array.from({length:count},(_,i)=>{
   const lo=(i+.07)/count,hi=(i+.93)/count;
   return {points:positive?[lo,hi,lo]:[hi,lo,hi],duration,label:i===Math.floor(count/2)};
  });
 }
 function along(points,fraction){
  if(!points.length)return [0,0];
  const lengths=points.slice(1).map(([x,y],i)=>Math.hypot(x-points[i][0],y-points[i][1]));
  let d=lengths.reduce((a,b)=>a+b,0)*Math.max(0,Math.min(1,fraction));
  for(let i=0;i<lengths.length;i++){
   if(lengths[i]&&d<=lengths[i]){const t=d/lengths[i];return points[i].map((n,k)=>n+(points[i+1][k]-n)*t)}
   d-=lengths[i];
  }
  return points.at(-1);
 }
 const api={markers,along};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CurrentFlow=api;
})(typeof globalThis!=='undefined'?globalThis:this);
