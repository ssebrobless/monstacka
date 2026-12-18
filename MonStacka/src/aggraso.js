// In A01 Bite coordinates (143 × 48). Follow the ink between individual
// interlocking teeth, including the hooked upper fang at the left corner.
const seam=[[0,35],[6,36],[8,35],[8,43],[10,47],[15,41],[22,33],[29,26],[35,19],[39,10],[41,10],[41,33],[43,37],[46,39],[48,35],[54,29],[58,23],[58,13],[60,14],[63,20],[70,30],[71,34],[70,39],[72,40],[76,32],[82,22],[84,15],[86,18],[91,29],[96,37],[99,39],[100,32],[105,24],[105,12],[107,10],[112,19],[119,31],[121,33],[122,27],[122,8],[124,7],[129,14],[135,19],[141,20],[145,20]];
const rows=new WeakMap();
function split(enamel,gum){
 const plate=document.createElement('canvas');plate.width=145;plate.height=64;
 const ctx=plate.getContext('2d');
 if(gum){ctx.drawImage(gum,0,0);ctx.drawImage(enamel,0,9)}
 else ctx.drawImage(enamel,6*144+2,41,140,62,0,0,145,64);
 const jaws=[true,false].map(upper=>{
  const jaw=plate.cloneNode();const c=jaw.getContext('2d');
  c.beginPath();c.moveTo(0,upper?0:64);
  for(const [x,y] of seam)c.lineTo(x,y+9);
  c.lineTo(145,upper?0:64);c.closePath();c.clip();c.drawImage(plate,0,0);
  return jaw;
 });
 rows.set(enamel,jaws);return jaws;
}

// Pivot both rigid rows at the back molar. The lower jaw does most of the
// travelling. Only the dark tissue behind the bite stretches, never the teeth.
export function bite(c,enamel,gum,open){
 const jaws=rows.get(enamel)??split(enamel,gum);
 const top=.115*open,bottom=-.325*open;
 c.save();c.translate(138,26);
 c.fillStyle='#340c19';c.beginPath();c.moveTo(1,0);
 c.bezierCurveTo(-34,-1,-93,5-14*open,-128,11-15*open);
 c.quadraticCurveTo(-138,19+12*open,-126,18+39*open);
 c.bezierCurveTo(-96,18+32*open,-30,10+7*open,1,0);c.fill();
 c.rotate(top);c.drawImage(jaws[0],-138,-26);
 c.rotate(bottom-top);c.drawImage(jaws[1],-138,-26);c.restore();
}
