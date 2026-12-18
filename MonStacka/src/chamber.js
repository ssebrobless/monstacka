// A live room and a guided exercise should teach the same sounds and signals.
const mechanical=new Set(['charge','relief','released','stored','preserved','hold','attack','warning']);
export function signal(e,s,cues,equipment,sound,circuit){
 const denied=e.type==='warning'&&['Hold locked','Place before swapping'].includes(e.text);
 const cue=denied?{type:'denied',id:s.piece.id,text:e.text}:e;
 circuit?.event(e,s);
 cues.event(cue,s);
 equipment.event(e.type==='hold'&&e.retrieved?{type:'swapIn'}:cue,s);
 const replaced=mechanical.has(e.type)||(e.type==='assist'&&(e.id===1||e.id===6&&circuit));
 sound.event(e,!replaced);
}
export function ambience(s,readout,audio){
 audio.update(s);
 if(readout.ended)audio.event({type:'waveEnd'},s);
 if(readout.alarm!=null)audio.event({type:'alarm',id:readout.alarm},s);
}
