"""Build optional Photopea poses from the existing Detail files. Never overwrite artwork."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import math
from PIL import Image, ImageDraw
from psd_tools import PSDImage
from psd_tools.api.layers import Group, PixelLayer

ROOT=Path(__file__).resolve().parent
# Each part starts in its edited pose. The shelf interpolates back to the original transform.
# dx, dy, horizontal scale, vertical scale, shear, anchor x/y, phase offset
POSES={
 'LYS01':('Lysergicada',{'Tongue':(0,0,1,.83,.16,245,114,0),'Tongue drip':(0,0,1,.83,.16,245,114,0)}),
 'S01':('Sorrisol',{'Upper jaw':(0,-7,1,1,0,0,0,0),'Lower jaw':(0,12,1,1,0,0,0,0)}),
 'G01':('Galiffambos',{'Middle ear':(0,0,.91,.71,-.22,89,201,0)}),
 'D01':('Dousema',{'Sewn mouth':(0,-2,1.10,.72,0,253,86,0),'Upper nose':(-2,-4,1.06,.97,0,243,236,.04),'Lower nose':(2,-3,1.05,.96,0,260,380,.1)}),
 'M01':('Muwerde',{'Eye and teeth':(0,0,1.02,.64,0,184,172,0)}),
 'A01':('Aggraso',{'Teeth':(0,1,1.01,.79,.03,104,125,0),'Nose':(-2,-3,1,.94,0,68,61,.04),'Eye':(0,3,1,.74,0,130,77,.08)}),
 'B01':('Blyndoolie',{})}

def place(group,name,im,offset=(0,0)):
    box=im.getbbox()
    if box:PixelLayer.frompil(im.crop(box),group,name,top=offset[1]+box[1],left=offset[0]+box[0])

def plan(code):
    name,motion=POSES[code]
    if code!='B01':return motion
    return {f'Gaze {i:02}':(round(5*math.cos(i*2.4)),round(4*math.sin(i*2.4)),1,1,0,0,0,i*.058) for i in range(1,13)}

def build(code,name,dest):
    source=PSDImage.open(ROOT/'Starters'/(name+' - Detail.psd'))
    size=source.size;face=source[2];motion=plan(code)
    result=PSDImage.new('RGBA',size,color=(0,0,0,0))
    reference=Group.new(result,name='Reference - original pose');reference.visible=False
    place(reference,'Original drawing',source.composite(force=True).convert('RGBA'))
    base=Group.new(result,name='Still');place(base,'Original skin',source[0].composite(),source[0].bbox[:2])
    for part in face:
        target='Gaze '+part.name[-2:] if code=='B01' and part.name.startswith('Eye ') else part.name
        if target not in motion:
            place(base,part.name,part.composite(),part.bbox[:2]);continue
        moving=Group.new(result,name=target)
        dx,dy,sx,sy,shear,cx,cy,_=motion[target]
        for layer in part:
            im=layer.topil();x,y=layer.bbox[:2]
            if layer.name.startswith('Estimated fill') or (code=='B01' and layer.name not in ('Iris','Reflection','Pupil')):
                place(base,part.name+' / '+layer.name,im,(x,y));continue
            inv=(1/sx,-shear/(sx*sy),cx-(cx+dx)/sx+shear*(cy+dy)/(sx*sy)-x,0,1/sy,cy-(cy+dy)/sy-y)
            warped=im.transform(size,Image.Transform.AFFINE,inv,Image.Resampling.BICUBIC)
            place(moving,layer.name,warped)
    backing=Image.new('RGBA',size);pen=ImageDraw.Draw(backing)
    if code=='LYS01':
        pen.polygon([(151,111),(209,104),(288,105),(340,115),(284,150),(205,149)],'#31092e')
        pen.arc((187,109,301,145),15,174,fill='#721642',width=5)
    if code=='S01':
        jaws=Image.new('L',size)
        for g in list(face)[:2]:jaws.paste(g.composite().getchannel('A'),g.bbox[:2],g.composite().getchannel('A'))
        for x in range(38,455):
            box=jaws.crop((x,0,x+1,size[1])).getbbox()
            if box:pen.line((x,box[1],x,box[3]-1),'#431022')
    if code=='A01':pen.ellipse((42,108,164,148),'#451027')
    if backing.getbbox():place(base,'Edit - cavity backing',backing)
    result.save(dest)

def export_pose(root,code,doc,version):
    groups={g.name:g for g in doc if g.is_group()}
    motion=plan(code)
    if not all(k in groups for k in ['Still',*motion]):return None
    folder=root/'Previews'/'Motion';folder.mkdir(exist_ok=True)
    parts=[]
    for i,key in enumerate(k for k in groups if k=='Still' or k in motion):
        g=groups[key];image=g.composite(force=True).convert('RGBA');x,y=g.bbox[:2]
        if not g.visible or not image.getbbox():return None
        filename=f'{code}-{version}-{i}.png';image.save(folder/filename)
        parts.append(dict(name=key,x=x,y=y,url='Previews/Motion/'+filename,transform=motion.get(key)))
    return dict(size=doc.size,parts=parts,version=version)

if __name__=='__main__':
    with ZipFile(ROOT/'MonStacka - Motion poses.zip','w',ZIP_DEFLATED) as z:
        for code,(name,_) in POSES.items():
            target=ROOT/'Starters'/(code+' - Motion.psd')
            if not target.exists():build(code,name,target)
            z.write(target,target.name)
