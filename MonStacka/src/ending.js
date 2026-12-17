// Keep the original film effects and the non-looping score independently mixable.
export function scoreEnding(film, settings){
 const music=document.createElement('audio');
 music.preload='none';
 music.src='./audio/last-breath.ogg';
 film.after(music);
 function mix(){
  music.muted=film.muted;
  music.volume=settings.master*settings.music/10000;
 }
 function sync(){
  if(!music.ended&&Math.abs(music.currentTime-film.currentTime)>.09)music.currentTime=film.currentTime;
 }
 function play(){
  mix();
  music.playbackRate=film.playbackRate;
  music.currentTime=film.currentTime;
  music.play().catch(error=>{
   if(error.name!=='AbortError')console.warn('Ending score unavailable:',error);
  });
 }
 film.addEventListener('playing',play);
 for(const event of ['pause','waiting','ended'])film.addEventListener(event,()=>music.pause());
 film.addEventListener('ratechange',()=>{music.playbackRate=film.playbackRate});
 film.addEventListener('volumechange',mix);
 film.addEventListener('timeupdate',sync);
 return mix;
}
