(()=>{
 const button=document.getElementById('panel-screen');
 const panel=button&&document.getElementById(button.getAttribute('aria-controls'));
 if(!panel)return;
 const launcher=document.getElementById('open-panel-screen');
 let restoreFocus=null;
 let fallback=false;
 const outside=[];
 function update(){
  const active=fallback||document.fullscreenElement===panel;
  panel.classList.toggle('expanded-panel',active);
  panel.classList.toggle('viewport-panel',fallback);
  document.documentElement.classList.toggle('panel-open',fallback);
  button.setAttribute('aria-pressed',String(active));
  if(active&&restoreFocus)button.focus({preventScroll:true});
  if(!active&&restoreFocus){restoreFocus.focus({preventScroll:true});restoreFocus=null}
  button.textContent=active?'Salir de pantalla completa':'Pantalla completa';
 }
 function viewport(active){
  fallback=active;
  if(active){
   for(let node=panel;node.parentElement&&node!==document.body;node=node.parentElement){
    for(const sibling of node.parentElement.children){
     if(sibling!==node&&!sibling.inert){sibling.inert=true;outside.push(sibling)}
    }
   }
  }else{
   for(const sibling of outside.splice(0))sibling.inert=false;
  }
  update();
  if(active)button.focus({preventScroll:true});
 }
 async function toggle(event){
  if(fallback){viewport(false);return}
  if(document.fullscreenElement===panel){await document.exitFullscreen();return}
  restoreFocus=event.currentTarget;
  if(!button.hasAttribute('data-viewport-only')&&panel.requestFullscreen&&document.fullscreenEnabled!==false){
   try{await panel.requestFullscreen();update();return}catch{/* Use the viewport when native fullscreen is unavailable. */}
  }
  viewport(true);
 }
 button.addEventListener('click',toggle);
 launcher?.addEventListener('click',toggle);
 document.addEventListener('fullscreenchange',update);
 document.addEventListener('keydown',event=>{
  if(fallback&&event.key==='Escape'){event.preventDefault();viewport(false)}
 });
})();
