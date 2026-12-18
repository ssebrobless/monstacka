import './menu.css';
import {missions,names,shapes,sizes} from './content.js';
import {roomRules,reserveSlots} from './engine.js';

// Parent supplies settings, progress, records, runs, config and stats as getters,
// and start, resume, play, retry, home, hall, settingsChanged, audition, practice,
// confirmStart, cancelStart, exportReplay, importReplay, fullscreen and exit as actions.

const PAGES=['home','campaign','brief','pause','results','settings','records','collection','credits','help','modes','replace'];
const TITLES={home:'MonStacka',campaign:'Rooms',brief:'Briefing',pause:'Paused',results:'Results',settings:'Settings',records:'Records',collection:'Collection',credits:'Credits',help:'How to play',modes:'Other modes',replace:'Replace saved run'};
const ACTIONS=[['left','Move left'],['right','Move right'],['soft','Soft drop'],['drop','Hard drop'],['cw','Rotate clockwise'],['ccw','Rotate counter-clockwise'],['flip','Flip 180°'],['hold','Hold'],['reserve1','Reserve 1'],['reserve2','Reserve 2'],['pause','Pause'],['retry','Retry']];
const DEFAULT_KEYS={left:'ArrowLeft',right:'ArrowRight',soft:'ArrowDown',drop:'Space',cw:'ArrowUp',ccw:'KeyZ',flip:'KeyA',hold:'KeyC',reserve1:'Digit1',reserve2:'Digit2',pause:'Escape',retry:'KeyR'};
const DEFAULT_PAD={left:14,right:15,soft:13,drop:12,cw:0,ccw:1,flip:3,hold:4,reserve1:5,reserve2:2,pause:9,retry:8};
const CAMPAIGN_SIZE=3;
const reservesFor=room=>reserveSlots({config:{mode:'campaign',circulation:true,room}});
const PAD_NAMES=['A','B','X','Y','LB','RB','LT','RT','Back','Start','L-Stick','R-Stick','D-Pad Up','D-Pad Down','D-Pad Left','D-Pad Right','Home'];
const MODES=[
 {id:'campaign',name:'Campaign',text:'Clear every room in order on a 12×22 board. Each room has a score target, its own enemies and no clock.'},
 {id:'endless',name:'Endless',text:'One board that never ends. Pressure climbs while you chase the highest score.'},
 {id:'sprint',name:'Sprint',text:'Clear 40 lines as fast as you can. Your time is your score.'},
 {id:'training',name:'Training',text:'Practice efficient placements. Each piece is removed after it locks.'}
];
const MONSTERS=names;
const ATTACKS=['Adrenaline Rush','Sedating Spit','Calculated Prediction','Insatiable Hunger','Vision Loss','Resilient Cells','Guard Pressure'];
const ASSISTS=[
 ['Alert','Scores clears made in danger at 1.5×.'],
 ['Sedate','Slows the fall and extends lock time.'],
 ['Calculation','Previews two more monsters. Rotations do not count toward a new mark for eight seconds.'],
 ['Digest','Eats up to eight waste cells.'],
 ['Echo Guide','Highlights the landing and restores vision for eight seconds.'],
 ['Stitch','Seals a covered hole.'],
 ['Guard Break','Vents one pressure row and intercepts the next eligible hit.']
];
const FEEDBACK=[['off','Off','No review after a mistake.'],['show','Show','Shows your inputs and the optimal count.'],['redo','Redo','Retry a placement when you use too many inputs.']];

const el=(tag,props,...kids)=>{
 const n=document.createElement(tag);
 if(props)for(const k in props){
  const v=props[k];
  if(v==null||v===false)continue;
  if(k==='class')n.className=v;
  else if(k==='text')n.textContent=v;
  else if(k.startsWith('on'))n.addEventListener(k.slice(2),v);
  else if(k in n&&k!=='list'&&!k.includes('-')&&k!=='role')n[k]=v;
  else n.setAttribute(k,v===true?'':v);
 }
 for(const c of kids.flat())if(c!=null&&c!==false)n.append(c.nodeType?c:document.createTextNode(c));
 return n;
};
const fmt=s=>{s=Math.max(0,Math.round(s||0));return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`};
const fmtPrec=s=>{s=Math.max(0,s||0);const m=Math.floor(s/60);return `${m}:${(s-m*60).toFixed(2).padStart(5,'0')}`};
const num=n=>Math.round(n||0).toLocaleString('en-US');
const keyName=c=>{
 if(!c)return 'Unbound';
 if(c.startsWith('Key'))return c.slice(3);
 if(c.startsWith('Digit'))return c.slice(5);
 if(c.startsWith('Numpad'))return 'Num '+c.slice(6);
 if(c.startsWith('Arrow'))return {Up:'↑',Down:'↓',Left:'←',Right:'→'}[c.slice(5)];
 return {Space:'Space',Escape:'Esc',ShiftLeft:'L-Shift',ShiftRight:'R-Shift',ControlLeft:'L-Ctrl',ControlRight:'R-Ctrl',AltLeft:'L-Alt',AltRight:'R-Alt',Backquote:'`',Minus:'-',Equal:'=',BracketLeft:'[',BracketRight:']',Semicolon:';',Quote:"'",Comma:',',Period:'.',Slash:'/',Backslash:'\\',Backspace:'Backspace',Enter:'Enter',Tab:'Tab'}[c]||c;
};
const padName=b=>b==null||b<0?'Unbound':PAD_NAMES[b]||`Button ${b}`;
const floorOf=m=>+m.id.split('.')[0];
const lamp=state=>el('span',{class:'mm-lamp '+state,'aria-hidden':'true'});

function piece(id,size=14){
 const rows=shapes[id],w=Math.max(...rows.map(r=>r.length));
 const g=el('span',{class:'mm-piece','aria-hidden':'true',style:`grid-template-columns:repeat(${w},${size}px);--c:var(--m${id})`});
 for(const r of rows)for(let x=0;x<w;x++)g.append(el('i',{class:r[x]==='#'?'on':'',style:`width:${size}px;height:${size}px`}));
 return g;
}

function threatNotes(id,spec){
 const tier=spec.tier;
 const guard=Math.max(4,18-tier*1.4),meal=Math.max(1,3-Math.floor(tier/5));
 switch(id){
  case 0:return ['Rush raises the threat level for 11 seconds. It calls in pressure rows even when Blyndoolie is alone.','Leave space above the pile. Clear a line to remove the oldest row.'];
  case 1:return ['Spit drains your charge and stops assists, but you can still move.','Clear a line to restore assists sooner.'];
  case 2:return ['A fifth rotation weakens the piece, so its lines score less.','Use at most four turns. Holding a piece won’t reset the count.'];
  case 3:return [`Sorrisol eats a monster at the top ${meal===1?'every time you clear a line':'every '+meal+' lines'}.`,'Keep the top of your stack expendable.'];
  case 4:return ['Your stack fades in and out. The falling piece stays visible.','Check the landing spot before you drop.'];
  case 5:return ['Pink tissue claims nearby monsters. Their lines can’t clear.','Clear a different line to free the oldest claim.'];
  case 6:return [`A green row pushes your stack up ${Number.isInteger(guard)?'':'about '}every ${Math.round(guard)} seconds.`,'Clear a line to vent the oldest green row, or wait six seconds for it to sink.'];
 }
 return ['',''];
}

export function createMenu(root,api={}){
 const call=(n,...a)=>typeof api[n]==='function'?api[n](...a):undefined;
 const sfx=n=>call('sfx',n);
 const rootEl=el('div',{class:'mm',hidden:true,role:'presentation'});
 root.append(rootEl);

 let page=null,data={},stack=[],capture=null,padRaf=0,settings=null,opts=null,recTab='campaign',recSize='all',recAssists='all',ui={};

 const loadSettings=()=>{
  const s=api.settings||{};
  settings={das:110,arr:0,lock:250,master:80,music:70,effects:80,voices:80,ambient:60,dither:50,reduce:false,contrast:false,fullscreen:false,nickname:'',...s};
  settings.controls={...DEFAULT_KEYS,...(s.controls||{})};
  settings.pad={...DEFAULT_PAD,...(s.pad||{})};
  return settings;
 };
 const progress=()=>{
  const p=api.progress||{},completed=p.completed||[],rooms={};
  for(const i of completed)rooms[i]={clears:1,score:p.best?.[i]||0};
  let unlocked=0;
  while(unlocked<missions.length&&completed.includes(unlocked))unlocked++;
  const runs=api.runs||{},mode=Object.keys(runs).find(k=>runs[k]);
  return {unlocked:Math.min(missions.length,unlocked+1),rooms,resume:mode?{...runs[mode],mode}:null,collection:null};
 };
 const options=()=>opts||(opts={mode:'campaign',size:0,assists:true,feedback:'show',...(api.settings?.options||{})});
 const saveSettings=()=>call('settingsChanged',settings);
 const saveOptions=()=>call('settingsChanged',{options:{...options()}});
 const importControl=()=>{const input=el('input',{type:'file',accept:'.json,application/json',hidden:true,tabIndex:-1,onchange:()=>{if(input.files[0])call('importReplay',input.files[0]);input.value=''}});return el('span',{},btn('Import replay',()=>input.click()),input)};

 const btn=(text,fn,cls='',extra)=>el('button',{type:'button',class:'mm-btn '+cls,text,onclick:e=>{sfx(cls.includes('quiet')?'back':'select');fn(e)},...extra});
 const panel=(cls,...k)=>el('section',{class:'mm-panel '+cls},...k);
 const head=(title,sub,tag)=>el('header',{class:'mm-head'},tag&&el('p',{class:'mm-kicker',text:tag}),el('h1',{text:title}),sub&&el('p',{text:sub}));
 const backBtn=(label='Back')=>btn(label,back,'quiet',{'data-back':''});
 const clearedCount=pr=>Object.values(pr.rooms).filter(x=>x&&x.clears>0).length;
 const configName=c=>{
  if(c.mode==='campaign'&&missions[c.room]){const [w,h]=sizes[c.size]||sizes[0];return `Room ${missions[c.room].id} · ${missions[c.room].title} · ${w}×${h}`}
  const [w,h]=sizes[c.size]||sizes[0];return `${(MODES.find(x=>x.id===c.mode)||{name:c.mode||'Run'}).name} · ${w}×${h}`;
 };
 const runName=r=>r.mode==='campaign'?`room ${missions[r.config?.room]?.id||''}`.trim():(MODES.find(x=>x.id===r.mode)?.name||r.mode).toLowerCase();
 const startRoom=room=>{options().mode='campaign';call('start',{room,mode:'campaign',size:CAMPAIGN_SIZE,assists:true,feedback:options().feedback,circulation:true})};

 // ---------- navigation ----------
 function notify(){call('onNavigate',page,data)}
 function go(p,d={},push=true){
  if(push&&page&&page!==p)stack.push({page,data,focus:focusables().indexOf(document.activeElement)});
  show(p,d,true);
 }
 function back(){
  if(capture){stopCapture();return true}
  if(!page)return false;
  if(page==='home')return false;
  if(page==='replace'){sfx('back');call('cancelStart');return true}
  const prev=stack.pop();
  sfx('back');
  if(prev){
   show(prev.page,prev.data,true);
   focusables()[prev.focus]?.focus();
  }
  else if(page==='pause')call('play');
  else show('home',{},true);
  return true;
 }

 const pages={
  home(){
   const pr=progress(),done=clearedCount(pr),next=Math.min(pr.unlocked,missions.length)-1,nm=missions[next];
   const camp=api.runs?.campaign?{...api.runs.campaign,mode:'campaign'}:null,resume=camp||pr.resume;
   const col=[];
   if(resume)col.push(btn(`Resume ${runName(resume)} · ${num(resume.score)} pts · ${fmt(resume.time)}`,()=>call('resume',resume.mode),'primary mm-lead',{'data-autofocus':''}));
   const label=done>=missions.length?`Replay room ${nm.id}`:resume?`Start room ${nm.id}`:done?`Continue · room ${nm.id}`:'Begin campaign';
   col.push(btn(label,()=>startRoom(next),resume?'mm-lead':'primary mm-lead',!resume&&{'data-autofocus':''}));
   if(done===missions.length)col.push(btn('Watch ending',()=>call('startFilm'),'mm-lead'));
   col.push(btn('Rooms',()=>go('campaign')),btn('Enter hall',()=>call('hall')),btn('Other modes',()=>go('modes')),btn('Records',()=>go('records')),btn('Collection',()=>go('collection')),btn('Settings',()=>go('settings')),btn('How to play',()=>go('help')),btn('Credits',()=>go('credits')),importControl(),btn('Playtest feedback',()=>call('feedback'),'mm-feedback'),btn('Exit',()=>call('exit'),'quiet'));
   return el('div',{class:'mm-home'},
    el('div',{class:'mm-logo'},el('img',{src:'./assets/logo.png',alt:'MonStacka'}),el('p',{text:'Stack the monsters before they stack you.'})),
    panel('mm-menu',el('p',{class:'mm-kicker mm-wide-row'},lamp(done>=missions.length?'on':'next'),'Main terminal'),...col),
    el('p',{class:'mm-foot',text:done>=missions.length?`All ${missions.length} rooms cleared`:`${done} of ${missions.length} rooms cleared · Next: ${nm.id} ${nm.title}`}));
  },
  campaign(){
   const pr=progress(),floors=[...new Set(missions.map(floorOf))],done=clearedCount(pr);
   const grid=el('div',{class:'mm-floors'});
   floors.forEach(f=>{
    const slots=reservesFor(missions.findIndex(m=>floorOf(m)===f));
    const inFloor=missions.filter(m=>floorOf(m)===f),open=inFloor.filter(m=>missions.indexOf(m)<pr.unlocked).length,all=inFloor.every(m=>pr.rooms[missions.indexOf(m)]?.clears>0);
    const row=el('div',{class:'mm-floor'},el('h2',{},lamp(all?'on':open?'next':'off'),`Floor ${f}`,el('small',{text:slots?`${slots} reserve ${slots>1?'slots':'slot'}`:'No reserves yet'})));
    const cells=el('div',{class:'mm-rooms'});
    missions.forEach((m,i)=>{
     if(floorOf(m)!==f)return;
     const rec=pr.rooms[i],locked=i>=pr.unlocked,cleared=rec&&rec.clears>0,isNext=i===pr.unlocked-1;
     const b=el('button',{type:'button',disabled:locked,class:'mm-room'+(locked?' locked':'')+(cleared?' cleared':'')+(isNext?' next':''),'aria-disabled':locked?'true':'false',
      'aria-label':`Room ${m.id}, ${m.title}. ${locked?'Locked':cleared?'Cleared, best '+num(rec.score):'Open'}`,
      onclick:()=>{sfx('select');startRoom(i)}},
      lamp(locked?'off':cleared?'on':'next'),el('b',{text:m.id}),el('span',{text:m.title}),
      el('small',{text:locked?'Clear the previous room':cleared?`Best ${num(rec.score)} · target ${num(m.hp)}`:`Target ${num(m.hp)}`}),
      el('span',{class:'mm-tag',text:locked?'Locked':cleared?'Replay':isNext?'Next':''}));
     if(isNext)b.setAttribute('data-autofocus','');
     cells.append(b);
    });
    row.append(cells);grid.append(row);
   });
   return panel('mm-wide mm-directory',head('Floor directory',`${done} of ${missions.length} cleared · ${Math.min(pr.unlocked,missions.length)} open · 12×22 board, no clock, Hold always on`,'Building index'),
    grid,el('footer',{class:'mm-actions'},backBtn()));
  },
  brief(){
   const config=data.config||api.config||data,mode=config.mode||'campaign',campaign=mode==='campaign';
   const m=campaign?(roomRules(config)||missions[config.room??0]||missions[0]):null,circ=campaign&&!!config.circulation;
   const size=config.size??options().size,[c,r]=sizes[size]||sizes[0];
   const info=MODES.find(x=>x.id===mode)||MODES[0];
   const threats=el('div',{class:'mm-threats'});
   if(campaign)for(const id of m.enemies){
    const [risk,resp]=threatNotes(id,m);
    threats.append(el('article',{class:'mm-threat',style:`--c:var(--m${id})`},el('span',{class:'mm-photo'},el('img',{class:'mm-monster-art',src:`./assets/monster${id}.png`,alt:''})),el('div',{},el('h3',{},MONSTERS[id],el('em',{text:' · '+ATTACKS[id]})),el('p',{text:risk}),el('p',{class:'dim',text:'Response: '+resp}),circ&&el('p',{class:'mm-ally',text:`Learn: ${ASSISTS[id][0]}`}))));
   }
   const rules=[`Board ${c}×${r}.`];
   if(campaign){
    if(!m.hold)rules.push('Hold is locked.');else if(circ)rules.push('Hold is always available.');
    rules.push(m.preview===1?'Only one piece is shown ahead.':`${m.preview} pieces shown ahead.`);
    if(m.mute)rules.push('Assist hints are hidden.');
    if(circ){
     rules.push('Land a held monster three times to fire its assist.');
     const n=reservesFor(config.room??0),s=loadSettings();
     rules.push(n?`${n} reserve ${n>1?'slots':'slot'}: ${keyName(s.controls.reserve1)}${n>1?' / '+keyName(s.controls.reserve2):''} stores or withdraws a dose.`:'Reserves unlock in chapter 2.');
    }
   }
   if(circ&&config.room===19){
    threats.replaceChildren(el('p',{class:'mm-goal',text:'Resistance → Rejection → Collapse'}),
     el('p',{text:'Watch the strike counter. The floor rises first. Below 70% integrity, the building can claim tissue. Below 30%, it can bite. Six drops without a clear increase pressure.'}));
   }
   const goal=campaign?circ?`Score ${num(m.hp)} points to break the building’s integrity. Keep your stack below the ceiling.`:`Score ${num(m.hp)} points${m.time?' in '+fmt(m.time):''}.`:info.text;
   return el('div',{class:'mm-brief'},panel('mm-side',
     el('p',{class:'mm-kicker'},lamp('next'),campaign?`Specimen report · room ${m.id}`:`Run file · ${info.name}`),
     el('h1',{text:campaign?m.title:info.name}),
     el('p',{class:'mm-goal',text:goal}),
     el('ul',{class:'mm-rules'},rules.map(x=>el('li',{text:x}))),
     threats,
     el('footer',{class:'mm-actions'},
      btn(campaign?'Begin room':'Begin',()=>call('play'),'primary',{'data-autofocus':''}),
      btn(campaign?'Hall':'Menu',()=>campaign?call('hall'):call('home'),'quiet'))));
  },
  pause(){
   const config=data.state?.config||api.config||{},m=config.mode==='campaign'?missions[config.room]:null;
   return el('div',{class:'mm-center'},panel('mm-narrow mm-pause',head(data.replay?'Replay paused':'Paused',m?`Room ${m.id} · ${m.title}`:(MODES.find(x=>x.id===config.mode)||{}).name,'Feed held'),
    el('div',{class:'mm-stack'},
     btn('Resume',()=>call('play'),'primary',{'data-autofocus':''}),
     !data.replay&&btn(m?'Restart room':'Restart',()=>call('retry')),
     btn('Settings',()=>go('settings',{},true)),
     btn('How to play',()=>go('help',{},true)),
     btn('Export replay',()=>call('exportReplay')),
     btn('Playtest feedback',()=>call('feedback'),'mm-feedback'),
     btn(m?'Back to hall':'Quit to menu',()=>m?call('hall'):call('home'),'quiet')),
    !data.replay&&el('p',{class:'dim mm-note',text:'Your run is saved while paused.'})));
  },
  results(){
   const state=data.state||{},config=state.config||api.config||{},won=state.status==='won',mode=config.mode||'campaign',m=mode==='campaign'?(roomRules(config)||missions[config.room]):null;
   const stats=[['Score',num(state.score)],m&&['Target',num(m.hp)],['Lines',num(state.lines)],['Pieces',num(state.drops)],['Time',fmtPrec(state.time)],mode==='training'&&['Faults',num(state.faults)],mode==='training'&&['Streak',num(state.streak)]].filter(Boolean);
   const retryKey=keyName(loadSettings().controls.retry);
   const advice=m&&!won&&!data.replay?m.enemies.slice(0,2).map(id=>threatNotes(id,m)[1]):[];
   if(advice.length&&!state.lines)advice.unshift(`Spread your drops across the chamber. Fill all ${state.cols} spaces in a row to clear it.`);
   return el('div',{class:'mm-center'},panel('mm-narrow mm-results '+(won?'won':'lost'),
    el('p',{class:'mm-kicker'},lamp(won?'on':'bad'),data.replay?'Replay complete':won?(mode==='sprint'?'Finished':'Room cleared'):m?`Containment failure · ${m.id}`:'Run over'),
    el('h1',{text:data.replay?state.reason:won?(m?m.title:'Well stacked'):'Overwhelmed'}),
    state.reason&&!won&&!data.replay&&el('p',{class:'mm-goal',text:state.reason}),
    data.record&&el('p',{class:'mm-badge',text:'New personal best'}),
    data.replay&&el('p',{class:'mm-badge',text:'Replay'}),
    el('dl',{class:'mm-stats'},stats.map(([k,v])=>el('div',{},el('dt',{text:k}),el('dd',{text:v})))),
    m&&state.score!=null&&el('div',{class:'mm-meter','aria-hidden':'true'},el('i',{style:`width:${Math.min(100,state.score/m.hp*100)}%`})),
    m&&!won&&state.score!=null&&el('p',{class:'dim',text:`${Math.min(100,Math.floor(state.score/m.hp*100))}% of the target reached.`}),
    advice.length?el('div',{class:'mm-advice'},el('h3',{text:'Next attempt'}),el('ul',{},advice.map(x=>el('li',{text:x})))):null,
    el('footer',{class:'mm-actions'},
     !data.replay&&btn(`Retry (${retryKey})`,()=>call('retry'),'primary',{'data-autofocus':''}),
     btn('Export replay',()=>call('exportReplay')),
     btn(m?'Hall':'Menu',()=>m?call('hall'):call('home'),'quiet'))));
  },
  modes(){
   const o=options(),list=MODES.filter(x=>x.id!=='campaign'),cur=list.find(x=>x.id===o.mode)||list[0];
   const modeBtns=list.map(md=>el('button',{type:'button',class:'mm-card'+(cur===md?' on':''),'aria-pressed':cur===md,'data-autofocus':cur===md||null,
     onclick:()=>{sfx('select');o.mode=md.id;saveOptions();render()}},el('b',{text:md.name}),el('span',{text:md.text}),api.runs?.[md.id]&&el('em',{text:'Saved run'})));
   const sizeBtns=sizes.map(([w,h],i)=>btn(`${w}×${h}`,()=>{o.size=i;saveOptions();render()},o.size===i?'on':'',{'aria-pressed':o.size===i}));
   const training=cur.id==='training';
   return panel('mm-wide',head('Other modes','The campaign has its own fixed 12×22 board. Practice modes use these settings.','Practice bay'),
    el('div',{class:'mm-cards',role:'group','aria-label':'Mode'},modeBtns),
    el('div',{class:'mm-opts'},
     el('div',{class:'mm-opt'},el('h3',{text:'Board size'}),el('div',{class:'mm-seg',role:'group'},sizeBtns)),
     el('div',{class:'mm-opt'},el('h3',{text:'Assists'}),el('div',{class:'mm-seg',role:'group'},
      btn('On',()=>{o.assists=true;saveOptions();render()},o.assists?'on':'',{'aria-pressed':o.assists}),
      btn('Off',()=>{o.assists=false;saveOptions();render()},!o.assists?'on':'',{'aria-pressed':!o.assists})),el('p',{class:'dim',text:o.assists?'Held monsters can charge and trigger assists.':'Held monsters do not trigger assists.'})),
     training&&el('div',{class:'mm-opt'},el('h3',{text:'Training feedback'}),el('div',{class:'mm-seg',role:'group'},FEEDBACK.map(([id,n])=>btn(n,()=>{o.feedback=id;saveOptions();render()},o.feedback===id?'on':'',{'aria-pressed':o.feedback===id}))),el('p',{class:'dim',text:FEEDBACK.find(f=>f[0]===o.feedback)[2]}))),
    el('footer',{class:'mm-actions'},
     btn(`Start ${cur.name}`,()=>{o.mode=cur.id;call('start',{mode:cur.id,room:0,size:o.size,assists:o.assists,feedback:o.feedback})},'primary'),
     api.runs?.[cur.id]&&btn(`Resume ${cur.name}`,()=>call('resume',cur.id)),
     backBtn()));
  },
  replace(){
   const next=data.config||{},prev=data.previous||{};
   const saved=api.runs[next.mode];
   return el('div',{class:'mm-center'},panel('mm-narrow mm-replace',
    el('p',{class:'mm-kicker'},lamp('next'),'Saved run found'),
    el('h1',{text:'Replace your saved run?'}),
    el('dl',{class:'mm-stats'},el('div',{},el('dt',{text:'Saved'}),el('dd',{text:configName(prev)})),el('div',{},el('dt',{text:'New'}),el('dd',{text:configName(next)}))),
    saved&&el('p',{class:'mm-goal',text:`Saved: ${num(saved.score)} points · ${saved.lines} lines · ${fmt(saved.time)} played`}),
    el('p',{class:'dim',text:'Starting the new run discards the saved one for this mode.'}),
    el('footer',{class:'mm-actions'},
     btn('Resume saved run',()=>call('resume',next.mode),'primary',{'data-autofocus':''}),
     btn('Replace with new run',()=>call('confirmStart',next)),
     btn('Cancel',()=>call('cancelStart'),'quiet'))));
  },
  settings(){
   const s=loadSettings();
   const slider=(key,label,min,max,step,unit='',hint)=>{
    const out=el('output',{text:s[key]+unit});
    const inp=el('input',{type:'range',min,max,step,value:s[key],id:'mm-s-'+key,'aria-label':label,
     oninput:()=>{s[key]=+inp.value;out.textContent=s[key]+unit;saveSettings()}});
    return el('label',{class:'mm-row',for:'mm-s-'+key},el('span',{class:'mm-lbl'},label,hint&&el('small',{text:hint})),inp,out);
   };
   const check=(key,label,hint)=>{
    const inp=el('input',{type:'checkbox',id:'mm-s-'+key,checked:!!s[key],onchange:()=>{if(key==='fullscreen')call('fullscreen');else{s[key]=inp.checked;saveSettings()}}});
    return el('label',{class:'mm-row mm-check',for:'mm-s-'+key},el('span',{class:'mm-lbl'},label,hint&&el('small',{text:hint})),inp);
   };
   const nick=el('input',{type:'text',id:'mm-s-nick',maxLength:16,value:s.nickname||'',placeholder:'Player',autocomplete:'off',spellcheck:false,'aria-label':'Nickname',
    oninput:()=>{s.nickname=nick.value;saveSettings()},onkeydown:e=>{if(e.key==='Escape')nick.blur()}});
   ui.bindList=el('div',{class:'mm-binds'});
   renderBinds();
   return panel('mm-wide mm-settings',head('Settings',null,'Control desk'),
    el('div',{class:'mm-cols'},
     el('div',{},el('h2',{text:'Controls feel'}),
      slider('das','Auto-shift delay',40,300,5,' ms','How long before a held direction repeats.'),
      slider('arr','Auto-shift speed',0,80,1,' ms','Time between repeats. 0 is instant.'),
      slider('lock','Lock delay',100,600,10,' ms','Time on the floor before a piece locks.'),
      el('h2',{text:'Sound'}),
      slider('master','Master',0,100,1,'%'),slider('music','Music',0,100,1,'%'),slider('effects','Effects',0,100,1,'%'),slider('voices','Monster voices',0,100,1,'%'),slider('ambient','Ambience',0,100,1,'%'),
      el('h2',{text:'Display'}),
      slider('dither','Dither',0,100,1,'%','Film grain and pixel texture.'),
      check('reduce','Reduce motion','Calmer camera and fewer flashes.'),check('contrast','High contrast','Stronger outlines on the board.'),check('fullscreen','Fullscreen'),
      el('h2',{text:'Player'}),
      el('label',{class:'mm-row',for:'mm-s-nick'},el('span',{class:'mm-lbl'},'Nickname'),nick)),
     el('div',{},el('h2',{text:'Controls'}),el('p',{class:'dim',text:'Select a key or pad button, then press the new input. Esc cancels.'}),ui.bindList)),
    el('footer',{class:'mm-actions'},backBtn('Done')));
  },
  records(){
    const rec=api.records||[];
   const tabs=['campaign','endless','sprint'];
    const list=rec.filter(r=>r.mode===recTab&&(recSize==='all'||r.size===+recSize)&&(recAssists==='all'||!!r.assists===(recAssists==='on'))).slice().sort((a,b)=>recTab==='sprint'?a.time-b.time:b.score-a.score);
   const sprint=recTab==='sprint';
   return panel('mm-wide',head('Records',null,'Archive'),
    el('div',{class:'mm-seg mm-tabs',role:'tablist'},tabs.map(t=>el('button',{type:'button',role:'tab',class:'mm-btn'+(t===recTab?' on':''),'aria-selected':t===recTab,text:t[0].toUpperCase()+t.slice(1),
     onclick:()=>{sfx('select');recTab=t;render()},'data-autofocus':t===recTab||null}))),
    el('div',{class:'mm-record-filters'},
     el('label',{},'Board size ',el('select',{'aria-label':'Filter records by board size',value:recSize,onchange:e=>{recSize=e.target.value;render()}},el('option',{value:'all',selected:recSize==='all'},'All sizes'),sizes.map(([w,h],i)=>el('option',{value:String(i),selected:recSize===String(i)},`${w}×${h}`)))),
     el('label',{},'Assists ',el('select',{'aria-label':'Filter records by assists',value:recAssists,onchange:e=>{recAssists=e.target.value;render()}},...['all','on','off'].map(v=>el('option',{value:v,selected:recAssists===v},v==='all'?'All':v==='on'?'On':'Off'))))),
    list.length?el('ol',{class:'mm-table'},el('li',{class:'mm-th'},el('span',{text:'#'}),el('span',{text:'Player'}),el('span',{text:sprint?'Time':'Score'}),el('span',{text:recTab==='campaign'?'Room':'Lines'}),el('span',{text:sprint?'Pieces':'Time'})),
      list.slice(0,10).map((e,i)=>el('li',{},el('span',{text:i+1}),el('span',{text:e.nickname||'Player'}),el('span',{text:sprint?fmtPrec(e.time):num(e.score)}),el('span',{text:recTab==='campaign'?(missions[e.room]?.id||'—'):num(e.lines)}),el('span',{text:sprint?num(e.drops??e.lines):fmt(e.time)})))):
     el('p',{class:'mm-empty',text:'No records yet. Finish a run and it will appear here.'}),
    el('footer',{class:'mm-actions'},btn('Export replay',()=>call('exportReplay')),importControl(),backBtn()));
  },
  collection(){
   const pr=progress();
   const seen=new Set(pr.collection||[]);
   if(!pr.collection)missions.forEach((m,i)=>{if(pr.rooms[i]?.clears>0||i<pr.unlocked)m.enemies.forEach(e=>seen.add(e))});
   const order=MONSTERS.map((_,id)=>id).sort((a,b)=>Number(seen.has(b))-Number(seen.has(a)));
   const cards=order.map(id=>{
    const n=MONSTERS[id];
    const ok=seen.has(id),spec=missions.find(m=>m.enemies.includes(id));
    const [risk,resp]=ok?threatNotes(id,spec):['',''];
    return el('article',{class:'mm-mon'+(ok?'':' unknown'),style:`--c:var(--m${id})`,'aria-label':ok?`${n}. Ally: ${ASSISTS[id][0]}. Enemy: ${ATTACKS[id]}`:'Undiscovered monster'},
     el('div',{class:'mm-mon-top'},el('span',{class:'mm-photo'},ok?el('img',{class:'mm-collection-art',src:`./assets/monster${id}.png`,alt:''}):piece(id,14)),el('div',{},el('h3',{text:ok?n:'???'}),el('small',{text:ok?`Specimen ${String(id+1).padStart(2,'0')} · first met in ${spec.id}`:'Undiscovered'}))),
     ok?el('div',{class:'mm-info'},
      el('section',{class:'mm-ally'},el('h4',{text:'Ally ability'}),el('p',{class:'mm-atk'},el('b',{text:ASSISTS[id][0]}),' · ',ASSISTS[id][1]),el('p',{class:'dim',text:'Retrieve and land monsters to charge. Use this one on the third landing.'})),
      el('section',{class:'mm-foe'},el('h4',{text:'As an enemy'}),el('p',{class:'mm-atk'},el('b',{text:ATTACKS[id]})),el('p',{text:risk}),el('p',{class:'dim',text:'Response: '+resp}))):
      el('p',{class:'dim',text:`Reach room ${spec.id} to meet it.`}),
     ok&&el('div',{class:'mm-actions'},
      btn('Practice',()=>call('practice',id),'primary'),
      ...['neutral','impact'].map(kind=>{
      let take=0;
      return btn(kind==='neutral'?'Voice':'Impact',()=>call('audition',id,kind,take++%(kind==='neutral'||id===4?2:3)));
     })));
   });
   return panel('mm-wide mm-collection',head('Collection',`${[...seen].length} of ${MONSTERS.length} monsters met`,'Specimen cabinet'),el('div',{class:'mm-mons'},cards),el('footer',{class:'mm-actions'},backBtn()));
  },
  credits(){
   return el('div',{class:'mm-center'},panel('mm-narrow mm-credits',head('Credits',null,'End of tape'),el('p',{},'MonStacka is made possible by the people and resources listed in the ',el('a',{href:'./credits.html',target:'_blank',rel:'noopener',text:'full credits'}),'.'),el('footer',{class:'mm-actions'},backBtn())));
  },
  help(){
   const s=loadSettings();
   const rows=ACTIONS.map(([id,n])=>el('div',{},el('dt',{text:n}),el('dd',{},el('kbd',{text:keyName(s.controls[id])}),' ',el('kbd',{class:'pad',text:padName(s.pad[id])}))));
   return panel('mm-wide',head('How to play',null,'Field manual'),el('div',{class:'mm-cols'},
    el('div',{},el('h2',{text:'Goal'}),
     el('p',{text:'Each piece is a monster. Drop them into the board and complete rows to clear lines and score points.'}),
     el('p',{text:'Points reduce chamber integrity. Reach zero before the stack fills the 12×22 chamber. Attacks and assists have timers, but rooms have no deadline.'}),
     el('h2',{text:'Rooms and enemies'}),
     el('p',{text:'Every room is guarded by one or more monsters. Read the briefing to see what each one does to you and how to answer it. Blyndoolie’s Adrenaline Rush makes other enemies attack at higher difficulty for 11 seconds.'}),
     el('h2',{text:'Hold, charge and assists'}),
     el('p',{text:'Store a monster, land its replacement, then swap back. Each retrieved landing lights a lamp. The third fires that monster’s assist. Meet a monster as an enemy to unlock its power. A dose with no target stays charged.'}),
     el('p',{text:'Trigger again within six placements to build a combo. The activation bonus grows from 75 to 150 points. Timed assists last eight seconds and add 60 points per line. A successful reserve pays 200 points before target bonuses.'}),
     el('h2',{text:'Reserves'}),
     el('p',{text:`Reserve slots arrive with the chapters: none in chapter 1, one from chapter 2, two from chapter 3. With a ready dose, ${keyName(s.controls.reserve1)} or ${keyName(s.controls.reserve2)} stores it. With nothing ready, the key withdraws what the slot holds for your next landing.`}),
     ...ASSISTS.map(([n,text],i)=>el('p',{},el('b',{},MONSTERS[i]+' — '),`${n}: ${text}`)),
     el('h2',{text:'Other modes'}),
     el('p',{text:'Training measures the inputs used to reach a placement against the optimum. Pieces disappear after locking. Choose Show for feedback, Redo to retry a fault, or Off to hide feedback.'}),
     el('h2',{text:'Danger'}),
     el('p',{text:'When the stack climbs near the top the board warns you. A piece locked above the ceiling ends the run; retry from the results screen to restart the room.'})),
    el('div',{},el('h2',{text:'Controls'}),el('dl',{class:'mm-keys'},rows),el('p',{class:'dim',text:'Change these in Settings.'}))),
    el('footer',{class:'mm-actions'},btn('Settings',()=>go('settings')),backBtn()));
  }
 };

 // ---------- rebinding ----------
 function renderBinds(){
  if(!ui.bindList)return;
  const s=settings;
  ui.bindList.replaceChildren(...ACTIONS.map(([id,name])=>{
   const kcap=capture&&capture.id===id&&capture.kind==='key',pcap=capture&&capture.id===id&&capture.kind==='pad';
   return el('div',{class:'mm-bind'},el('span',{class:'mm-lbl',text:name}),
    el('button',{type:'button',class:'mm-btn mm-key'+(kcap?' waiting':''),'aria-label':`${name} keyboard key: ${keyName(s.controls[id])}. Activate to rebind.`,'data-bind':`key:${id}`,
     text:kcap?'Press a key…':keyName(s.controls[id]),onclick:()=>startCapture(id,'key')}),
    el('button',{type:'button',class:'mm-btn mm-key'+(pcap?' waiting':''),'aria-label':`${name} pad button: ${padName(s.pad[id])}. Activate to rebind.`,'data-bind':`pad:${id}`,
     text:pcap?'Press a button…':padName(s.pad[id]),onclick:()=>startCapture(id,'pad')}));
  }));
 }
 function startCapture(id,kind){
  stopCapture(true);
  sfx('select');
  capture={id,kind};
  renderBinds();
  ui.bindList.querySelector(`[data-bind="${kind}:${id}"]`)?.focus();
  window.addEventListener('keydown',onCaptureKey,true);
  if(kind==='pad'){
   const pad=readPad();
   capture.held=new Set(pad.pressed);
   const poll=()=>{
    if(!capture||capture.kind!=='pad')return;
    const {pressed}=readPad();
    for(const b of capture.held)if(!pressed.has(b))capture.held.delete(b);
    for(const b of pressed)if(!capture.held.has(b)){
     settings.pad[id]=b;
     // a button can bind one action: swap with whoever had it
     for(const k in settings.pad)if(k!==id&&settings.pad[k]===b)settings.pad[k]=capture.prev??-1;
     saveSettings();stopCapture();sfx('select');return;
    }
    padRaf=requestAnimationFrame(poll);
   };
   capture.prev=settings.pad[id];
   padRaf=requestAnimationFrame(poll);
  }
 }
 function onCaptureKey(e){
  if(!capture)return;
  if(capture.kind==='pad'&&e.code!=='Escape')return;
  e.preventDefault();e.stopImmediatePropagation();
  if(e.repeat)return;
  if(e.code==='Escape'){stopCapture();sfx('back');return}
  if(capture.kind!=='key')return;
  const id=capture.id,old=settings.controls[id];
  for(const k in settings.controls)if(k!==id&&settings.controls[k]===e.code)settings.controls[k]=old;
  settings.controls[id]=e.code;
  saveSettings();stopCapture();sfx('select');
 }
 function readPad(){
  const pressed=new Set();
  const list=navigator.getGamepads?navigator.getGamepads():[];
  for(const p of list){
   if(!p||!p.connected)continue;
   p.buttons.forEach((b,i)=>{if(b.pressed||b.value>.6)pressed.add(i)});
  }
  return {pressed};
 }
 function stopCapture(silent){
  if(!capture)return;
  const c=capture;capture=null;
  window.removeEventListener('keydown',onCaptureKey,true);
  cancelAnimationFrame(padRaf);
  if(!silent){renderBinds();ui.bindList?.querySelector(`[data-bind="${c.kind}:${c.id}"]`)?.focus()}
 }

 // ---------- rendering ----------
 function render(){
  const keepIdx=Array.from(rootEl.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]')).indexOf(document.activeElement);
  const scroll=ctxKeep?rootEl.querySelector('.mm-panel')?.scrollTop||0:0;
  rootEl.dataset.page=page;
  rootEl.replaceChildren(pages[page]());
  const p=rootEl.querySelector('.mm-panel');if(p)p.scrollTop=scroll;
  rootEl.classList.toggle('mm-pausebg',page==='pause'||page==='results');
  // restore focus on re-render of the same page, else autofocus
  const f=rootEl.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]');
  const target=(ctxKeep&&keepIdx>=0&&f[keepIdx])||rootEl.querySelector('[data-autofocus]')||f[0];
  ctxKeep=true;
  target?.focus({preventScroll:false});
 }
 let ctxKeep=false;

 function show(p,d={},internal){
  if(!PAGES.includes(p))throw new Error('Unknown menu page '+p);
  if(!internal){stack=[];}
  if(page!==p||!internal)stopCapture(true);
  const same=page===p;
  page=p;data=d||{};
  if(!same||!internal)ctxKeep=false;
  rootEl.hidden=false;
  loadSettings();
  render();
  notify();
 }
 function hide(){
  stopCapture(true);
  page=null;data={};stack=[];
  rootEl.hidden=true;rootEl.replaceChildren();
  notify();
 }

 // ---------- external navigation helpers ----------
 const focusables=()=>Array.from(rootEl.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]')).filter(n=>n.offsetParent!==null);
 function move(dir){
  if(!page)return false;
  if(capture)return false;
  const cur=document.activeElement;
  if(cur?.tagName==='SELECT'&&(dir==='left'||dir==='right')){
   cur.selectedIndex=Math.max(0,Math.min(cur.options.length-1,cur.selectedIndex+(dir==='right'?1:-1)));
   cur.dispatchEvent(new Event('change',{bubbles:true}));sfx('move');return true;
  }
  if(cur&&cur.type==='range'&&(dir==='left'||dir==='right')){
   const st=+cur.step||1;
   cur.value=+cur.value+(dir==='right'?st:-st);
   cur.dispatchEvent(new Event('input',{bubbles:true}));sfx('move');return true;
  }
  const list=focusables();
  if(!list.length)return false;
  if(!rootEl.contains(cur)){list[0].focus();return true}
  const r=cur.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;
  const vx=dir==='left'?-1:dir==='right'?1:0,vy=dir==='up'?-1:dir==='down'?1:0;
  let best=null,bs=1e9;
  for(const n of list){
   if(n===cur)continue;
   const q=n.getBoundingClientRect(),dx=q.left+q.width/2-cx,dy=q.top+q.height/2-cy;
   const along=dx*vx+dy*vy,across=Math.abs(vx?dy:dx);
   if(along<=2)continue;
   // Full-width controls overlap both columns. Measure the actual gap, not
   // the distance between centers, so Down doesn't jump straight to Exit.
   const gap=vx?Math.max(0,r.top-q.bottom,q.top-r.bottom):Math.max(0,r.left-q.right,q.left-r.right);
   const sc=along+gap*2.2+across*.05;
   if(sc<bs){bs=sc;best=n}
  }
  if(!best&&(dir==='up'||dir==='down')){
   best=dir==='down'?list[0]:list[list.length-1];
   if(best===cur)best=null;
  }
  if(best){best.focus();best.scrollIntoView?.({block:'nearest'});sfx('move');return true}
  return false;
 }
 function activate(){
  const c=document.activeElement;
  if(!page||capture||!c||!rootEl.contains(c))return false;
  if(c.type==='checkbox'){c.checked=!c.checked;c.dispatchEvent(new Event('change',{bubbles:true}));return true}
  if(c.click){c.click();return true}
  return false;
 }

 return {
  show,hide,move,activate,back,
  refresh(){if(page)render()},
  focus(){(rootEl.querySelector('[data-autofocus]')||focusables()[0])?.focus()},
  get page(){return page},
   get capturing(){return !!capture},
 };
}
