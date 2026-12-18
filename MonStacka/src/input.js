export function input({settings,menu,unlock,submit,back,navigate,accept,suspend,fullscreen,lessonAction,lessonAlternate,retry}){
 const held=new Map(),pads=new Set();let attached=null;
 const keyName=code=>Object.keys(settings.controls).find(k=>settings.controls[k]===code)??({KeyX:'cw',KeyP:'pause',Escape:'pause'})[code];
 function press(code,action){
  if(!action||held.has(code))return;
  if(![...held.values()].includes(action))submit(action);
  held.set(code,action);
 }
 function release(code){
  const a=held.get(code);if(!a)return;
  held.delete(code);if(![...held.values()].includes(a)&&['left','right','soft'].includes(a))submit('-'+a);
 }
 function reset(){held.clear()}
 window.addEventListener('pointerdown',unlock);
 window.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||menu.capturing||e.target.closest?.('dialog'))return;
  unlock();const code=e.code;
  if(e.target.matches?.('input[type=text],textarea'))return;
  if(code==='KeyF'&&!keyName(code)){e.preventDefault();if(!e.repeat)fullscreen();return}
  if(menu.page){
   if(code==='Escape'||menu.page==='pause'&&keyName(code)==='pause'){e.preventDefault();if(!e.repeat)back();return}
   if(code==='End'||code==='Home'){
    const controls=document.querySelectorAll('.mm button:not(:disabled)');
    if(controls.length){e.preventDefault();controls[code==='Home'?0:controls.length-1].focus()}
    return;
   }
   if(menu.page==='results'){
    // A last hard drop must not also activate the focused retry button.
    if(keyName(code)==='drop'){e.preventDefault();return}
    if(keyName(code)==='retry'){e.preventDefault();if(!e.repeat)retry();return}
   }
   if(code.startsWith('Arrow')&&!e.target.matches?.('select')){e.preventDefault();menu.move(code.slice(5).toLowerCase());return}
   if(menu.page==='brief'&&!e.repeat&&keyName(code)&&!['pause','retry'].includes(keyName(code))&&code!=='Space'){e.preventDefault();accept()}
   return;
  }
  if(e.repeat){e.preventDefault();return}
  const action=keyName(code);
  if(action&&action===lessonAction?.()){e.preventDefault();press(code,action);return}
  if(navigate(code)){e.preventDefault();return}
  if(action){e.preventDefault();press(code,action)}
 });
 window.addEventListener('keyup',e=>release(e.code));
 window.addEventListener('blur',suspend);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend()});
 function poll(){
  const pad=navigator.getGamepads?.()?.find(p=>p?.connected);
  if(pad&&document.querySelector('dialog[open]'))return;
  if(!pad){if(attached!==null){attached=null;pads.clear();suspend()}return}
  if(attached!==null&&attached!==pad.index){suspend();pads.clear()}
  attached=pad.index;
  for(let i=0;i<Math.max(16,pad.buttons.length);i++){
   const on=pad.buttons[i]?.pressed||i===14&&pad.axes[0]<-.58||i===15&&pad.axes[0]>.58||i===12&&pad.axes[1]<-.72||i===13&&pad.axes[1]>.58;
   const code='pad'+i;
   if(!on){if(pads.delete(i))release(code);continue}
   if(pads.has(i))continue;pads.add(i);
   if(menu.capturing)continue;
   unlock();const dir=['Up','Down','Left','Right'][i-12];
   if(menu.page){
    if(dir)menu.move(dir.toLowerCase());else if(i===0||i===9)menu.activate();else if(i===1)back();
   }else{
    const action=Object.keys(settings.pad).find(k=>settings.pad[k]===i);
    const expected=lessonAction?.();
    if(expected){
     if(i===0&&expected==='next')submit('next');
     else if(action===expected||action==='pause'||(action&&action===lessonAlternate?.()))press(code,action);
    }else if(!navigate(dir?'Arrow'+dir:i===0?'Enter':i===1?'Escape':''))press(code,action);
   }
  }
 }
 return {poll,reset};
}
