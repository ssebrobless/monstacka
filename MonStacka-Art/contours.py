"""Masks registered to the original Detail drawings, never to artist revisions."""
import numpy as np
from scipy import ndimage as nd
from PIL import Image, ImageDraw
from poses import Group, place


def contour(size, points):
    img=Image.new('1',size)
    ImageDraw.Draw(img).polygon(points,1)
    return np.asarray(img)


def connected(mask,minimum):
    tags,_=nd.label(mask,np.ones((3,3)))
    return mask & (np.bincount(tags.ravel())[tags]>=minimum)


def paint(group,name,art,mask,offset):
    if not mask.any():return
    layer=art.copy()
    layer.putalpha(Image.fromarray(np.where(mask,np.asarray(art.getchannel('A')),0).astype('uint8')))
    place(group,name,layer,offset)


def feature(doc,src,code):
    name=src.name
    art=src.composite(force=True).convert('RGBA');pos=src.bbox[:2]
    r,g,b,a=np.array(art,dtype=int).transpose(2,0,1)
    y,x=np.indices(r.shape);solid=a>0
    def ellipse(cx,cy,rx,ry):return ((x-cx)/rx)**2+((y-cy)/ry)**2<=1
    def group(s):return Group.new(doc,name=name+' / '+s)
    def fill(mask,color,parent):
        patch=Image.new('RGBA',art.size,color)
        paint(parent,'Estimated fill',patch,mask&(a==255),pos)
    def split(parent,mask,details,rest):
        for label,area in details:
            paint(parent,label,art,mask&area,pos);mask=mask&~area
        paint(parent,rest,art,mask,pos)
    if name.endswith('ear'):
        # Trace the external folds; retain the rest of the paint on the fixed skin.
        borders={
          'Upper ear':[(2,5),(8,1),(24,2),(29,7),(29,27),(24,54),(21,68),(12,73),(4,71),(1,62),(5,42),(2,30)],
          'Middle ear':[(1,86),(1,60),(7,50),(28,20),(37,8),(51,2),(70,1),(80,8),(83,18),(81,33),(71,51),(51,70),(38,91),(29,98),(12,96)],
          'Lower ear':[(3,18),(10,6),(25,1),(38,3),(49,13),(53,30),(52,82),(47,94),(36,100),(18,100),(6,94),(0,83),(7,63),(2,38)],
          'Foot ear':[(6,3),(27,0),(40,6),(44,22),(45,76),(39,84),(24,86),(14,82),(7,68),(1,41),(0,21)]}
        cuts={'Upper ear':[37],'Middle ear':[28,64],'Lower ear':[27,62],'Foot ear':[39]}[name]
        mask=solid&contour(art.size,borders[name]);mask=connected(mask,12)
        paint(doc[1],name+' - fixed edge',art,solid&~mask,pos)
        fill(mask,'#ed852c',doc[1]);ends=[0,*cuts,art.height]
        for i,label in enumerate(['Root','Fold','Tip'] if len(cuts)==2 else ['Root','Tip']):
            split(group(label),mask&(y>=ends[i])&(y<ends[i+1]),[('Canal',g<83),('Fold shadow',g<133)],'Ear skin')
    elif name=='Eye and teeth':
        # The central white glint is part of the eye, not a third incisor.
        top=contour(art.size,[(24,55),(30,42),(48,31),(66,27),(77,30),(76,37),(51,46),(40,63),(27,61)]) | contour(art.size,[(101,26),(117,26),(139,41),(145,53),(139,68),(129,66),(121,53),(101,42),(98,38)])
        bottom=contour(art.size,[(25,103),(31,89),(42,90),(58,107),(76,111),(101,111),(120,104),(130,91),(137,90),(144,104),(133,118),(114,128),(89,132),(58,129),(34,118)])
        enamel=connected((r>155)&(b>130)&(g>135)&(r-g<44)&solid,6)
        teeth=nd.binary_dilation(enamel,iterations=2)&((r-g<47)|(r<80))&solid
        top=top&teeth;bottom=bottom&teeth
        glints=(ellipse(93,47,15,15)|ellipse(75,63,11,11))&(r>118)&(r-g<45)&solid&~(top|bottom)
        orb=ellipse(83,80,35,35)&solid&~(top|bottom|glints)
        tears=(b>g*.83)&(b>r+12)&solid&((x<31)|(x>139))
        lid=connected((r>b+55)&(g>b+50)&solid&~(orb|top|bottom|tears),18)
        base=group('Socket');fill(orb|top|bottom|glints,'#f2999f',base)
        paint(base,'Gums and socket',art,solid&~(orb|top|bottom|lid|tears|glints),pos)
        gaze=group('Gaze')
        fill(glints&ellipse(83,80,35,35),'#30211d',gaze)
        split(gaze,orb,[('Pupil',ellipse(84,78,6,6))],'Iris')
        paint(group('Reflections'),'Wet highlights',art,glints,pos)
        for side,mask,half in [('Upper',top,y<78),('Lower',bottom,y>=78)]:
            split(group(side+' teeth'),mask,[('Enamel',enamel)],'Contour')
            paint(group(side+' lid'),'Lid',art,lid&half,pos)
        paint(group('Corner fluid'),'Moisture',art,tears,pos)
    elif name.lower().endswith('eye') or name.startswith('Eye '):
        if name=='Blind eye':
            split(group('Socket'),solid,[('Upper lid',(r>b+32)&(y<43)),('Lower lid',r>b+32)],'Clouded eye');return
        if code=='B01':
            iris=next(l for l in src if l.name=='Iris');cx=(iris.left+iris.right-1)/2-pos[0];cy=(iris.top+iris.bottom-1)/2-pos[1]
            gaze=ellipse(cx,cy,iris.width/2,iris.height/2)&((r<115)|(g>210))
            if name=='Eye 07':gaze=ellipse(22,10,8,9)&(r<125)
        else:
            bounds={('S01','Left eye'):(10,14,3.8,3.8),('S01','Right eye'):(26,13,3.8,3.8),('A01','Eye'):(36,31,5.4,5.1),('G01','Small eye'):(33,21,12.7,10.8),('D01','Left eye'):(23,13,12,13),('D01','Right eye'):(35,14,12,13)}
            gaze=ellipse(*bounds[code,name])
            if code=='D01':gaze&=(g<85)&(y>=3)
            if code=='S01':gaze&=(g<142)&(b<135)
        gaze=connected(gaze&solid,4)
        socket=group('Socket');fill(gaze,'#f8b6bf' if code=='B01' else '#fff8f5',socket)
        rim=(g>r+20) if code=='B01' else ((g<150)|(r<125))
        if code=='A01':rim=g>r
        split(socket,solid&~gaze,[('Upper rim',rim&(y<art.height/2)),('Lower rim',rim)],'Eye surface')
        split(group('Gaze'),gaze,[('Pupil',(r<78)&(g<75)&(b<90)),('Glint',(r>140)&(g>150))],'Iris')
    elif name.endswith('jaw') or name=='Teeth':
        enamel=connected(solid&(g>108)&(b>46)&(r>=g-6),4)
        teeth=nd.binary_dilation(enamel,iterations=2)&solid&((r<78)|(g>84))
        teeth=connected(teeth,5)
        base=group('Lip and gum');fill(teeth,'#421320',base)
        split(base,solid&~teeth,[('Lip pigment',r>130 if code=='S01' else g>r),('Dark line',r<50)],'Gum')
        split(group('Bite' if code=='A01' else 'Tooth row'),teeth,[('Enamel',enamel)],'Ink')
    elif 'nose' in name.lower():
        dark=connected(solid&((g<86) if code=='A01' else (r<144))&(y>art.height*.42),6)
        base=group('Bridge');fill(dark,'#e97abe' if code=='D01' else '#6e8837' if code=='A01' else '#cb3a1f',base)
        split(base,solid&~dark,[('Bridge',y<art.height*.46)],'Tip')
        split(group('Nostrils'),dark,[('Left',x<art.width/2)],'Right')
    elif name=='Sewn mouth':
        seam=np.interp(x,[0,14,28,41,55,70,86,100,115],[22,19,14,10,10,13,19,27,32])
        thread=connected((r<149)&solid&(y>=seam-2),3)
        base=group('Lips');fill(thread,'#bd4c86',base)
        split(base,solid&~thread,[('Upper lip',y<seam)],'Lower lip')
        split(group('Stitches'),thread,[('Cross stitches',y>seam+3)],'Thread')
    elif name=='Saliva':
        # Separate hanging trails by their paths, not vertical slices through a curve.
        tags,count=nd.label(solid,np.ones((3,3)))
        for i in range(1,count+1):
            mask=tags==i
            if mask.sum()<4:paint(doc[1],'Moisture speck',art,mask,pos);continue
            paint(group('Trail %02d'%i),'Saliva',art,mask,pos)
    else:
        base=group('Base')
        for l in src:place(base,l.name,l.topil(),l.bbox[:2])
