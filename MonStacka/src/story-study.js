// Location sketches on the 1600 × 900 hall photograph. These are review ink,
// not in-game hot spots or evidence that the proposed props already exist.
const clues=[
 [
  ['Left door · discarded coat',580,457,'M-46 -76h92M0 -76v12l-38 15 -20 65 17 5 12 -34 -4 85h66l-4 -85 12 34 17 -5 -20 -65 -38 -15M-15 -53L0 -25 15 -53M0 -25v94'],
  ['Below the same hook · fallen coat',611,803,'M-92 23l36 -22 22 -30 45 10 25 -12 54 45 -33 9 -35 -20 12 24 -84 6 -4 -16zM-20 -24l20 35 12 -30M-71 12l29 -5'],
  ['Door frame · external bolt',600,360,'M-62 -17h38v36h-38zm84 0h38v36h-38zM-44 -6h84v13h-84zM-12 6v22h14'],
  ['Far end · the only open path',806,353,'M-48 73V-79h96V73M-39 73V-68h78V73M0 177V-20m-22 26L0 -20 22 6']
 ],[
  ['Service panel · recorder',471,362,'M-42 -25h84v50h-84zM-20 0a8 8 0 1 0 .1 0M0 -8h30M0 7h20'],
  ['Beside the hatch · printout',463,464,'M-37 -52h74v104h-74zM-24 -38h48M-21 -10h42V6H6v16H-9V6h-12zM-20 35h40'],
  ['Over the exit · watching lens',842,209,'M-15 -54v30h29L54 3 32 32 -30 -9 -10 -35M47 10l24 4 -22 28 -10 -18'],
  ['Left wall · overflowing tray',463,480,'M-50 -40h100v51h-100zM-36 0h72l12 53h-90zM-21 14h45M-18 24h44M-12 34h40']
 ],[
  ['Ceiling run · service tag',646,122,'M-88 -69L68 58M-10 -6l25 -9 48 45 -23 22 -49 -41zM6 0h4'],
  ['Left jamb · transparent feed',533,512,'M-20 -180C34 -80 -40 50 8 180M-9 -180C45 -80 -29 50 19 180'],
  ['Junction · moisture',538,424,'M0 -47C-50 16 -20 30 0 30S44 6 0 -47ZM-10 2l4 9M28 55l7 -12 8 12Z'],
  ['Wall switch · power cut',455,360,'M-27 -40h54v80h-54zM-9 -22h18v44h-18zM-7 12H7M40 0h14l8 -23 14 41 8 -18h36']
 ],[
  ['Exit notice · arrow reversed',471,363,'M-50 -25h100v50h-100zM33 0h-65l16 -14M-32 0l16 14'],
  ['Door handle · empty screw holes',616,445,'M-12 -34h24v68h-24zM-3 -22h6M-3 22h6'],
  ['Threshold · collection tray',1007,807,'M-86 -12h165l-12 34H-74zM-70 1h134M0 -80q-19 37 0 35t0 -35Z'],
  ['Wall plan · scratched out',457,363,'M-42 -32h84v64h-84zM-25 -12h29v24h21M-48 44L39 -39M-14 48L51 -23M-39 -38L33 42'],
  ['Lift lamp · last circuit',802,271,'M-34 -11h68v22h-68zM0 -32v-14M32 -21l16 -17M-32 -21l-16 -17']
 ],[
  ['Rear wall · shared intake',805,362,'M-130 -92Q-27 -90 0 0Q20 -98 130 -119M-90 123Q-10 94 0 0Q28 89 103 118M-21 0a21 21 0 1 0 42 0a21 21 0 1 0 -42 0'],
  ['Ceiling · pulse path',840,166,'M-139 0h80l13 -31 20 70 18 -92 28 53h104'],
  ['Final threshold · daylight',805,371,'M0 -78V69M-9 -76L-23 72M9 -76L23 72M-23 72l-91 71h227L23 72']
 ]
];
const meaning=['Someone left in a hurry. The locks are on your side of the doors, suggesting someone shut the occupants in. The lift is the only way forward.','The facility records what you do, even though the staff are gone.','The replacement cable is alive. Switching off the power no longer stops it.','The emergency systems now keep you inside rather than helping you leave.','All the equipment belongs to one organism. Beyond it is daylight.'];
export function storyBoard(row,i,rooms,story,missions){
 const panel=document.createElement('div'),steps=document.createElement('div');row.append(panel,steps);
 panel.innerHTML=`<div class="markup"><canvas id="hall${i}" width="800" height="450"></canvas><svg viewBox="0 0 1600 900" aria-hidden="true"><g fill="#1017188c" stroke="#ffdc83" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><path/></g></svg></div><p class="site"></p><button>Hide sketch</button>`;
 const svg=panel.querySelector('svg'),g=svg.querySelector('g'),toggle=panel.querySelector('button');
 function show(visible){svg.style.visibility=visible?'visible':'hidden';toggle.textContent=visible?'Hide sketch':'Show sketch'}
 toggle.onclick=()=>show(svg.style.visibility==='hidden');
 const title=document.createElement('small');title.textContent='Choose a moment · gold ink marks a proposed prop';steps.append(title);
 story[4].forEach((line,j)=>{
  const b=document.createElement('button');b.textContent=`${missions[rooms[j]].id} · ${line}`;steps.append(b);
  b.onclick=()=>{
   const [label,x,y,path]=clues[i][j];g.setAttribute('transform',`translate(${x} ${y})`);g.firstElementChild.setAttribute('d',path);
   panel.querySelector('.site').textContent=label;show(true);
   for(const button of steps.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button===b));
  };
 });
 steps.querySelector('button').click();const note=document.createElement('p');note.textContent='What you might infer: '+meaning[i];steps.append(note);
}
