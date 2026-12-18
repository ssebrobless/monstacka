// S01's four original layers share one hinge at the high corner of the smile.
// The cavity runs *behind* both tooth rows. Each jaw is rigid, including its lip.
export function grin(c,level,parts,images){
 const gap=Math.min(1,Math.max(0,level));
 const upper=.068*gap,lower=-.29*gap;
 c.save();c.translate(454,81);
 if(gap){
  c.save();c.rotate(upper);c.beginPath();c.moveTo(1,-6);
  c.bezierCurveTo(-23,12,-74,13,-127,52);
  c.bezierCurveTo(-173,87,-186,120,-250,142);
  c.bezierCurveTo(-331,184,-351,167,-417,182);
  // Join the two painted corners with a rounded cheek while the jaw drops.
  c.rotate(lower-upper);
  const angle=upper-lower;
  const x=-417*Math.cos(angle)-182*Math.sin(angle);
  const y=182*Math.cos(angle)-417*Math.sin(angle);
  const cheek=new Path2D();
  cheek.moveTo(x,y);
  cheek.bezierCurveTo(x-10*gap,y+38*gap,-421-45*gap,202,-409,204);
  c.bezierCurveTo(x-10*gap,y+38*gap,-421-45*gap,202,-409,204);
  c.bezierCurveTo(-330,199,-311,203,-240,171);
  c.bezierCurveTo(-174,145,-169,119,-112,81);
  c.bezierCurveTo(-69,49,-13,40,1,12);
  c.closePath();
  const shade=c.createLinearGradient(-420,180,-130,48);
  shade.addColorStop(0,'#561219');shade.addColorStop(.52,'#260b13');shade.addColorStop(1,'#411119');
  c.fillStyle=shade;c.fill();
  c.strokeStyle='#571015';c.lineWidth=10;c.stroke(cheek);
  c.strokeStyle='#bd3022';c.lineWidth=5;c.stroke(cheek);c.restore();
 }
 for(let i=0;i<4;i++){
  const p=parts[i];c.save();c.rotate(i<2?upper:lower);
  c.drawImage(images[i],p.x-454,p.y-81);c.restore();
 }
 c.restore();
}
