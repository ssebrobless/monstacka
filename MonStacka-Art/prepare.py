"""One-time import. Starters are never overwritten. Requires psd-tools[composite], scipy and Pillow."""
from pathlib import Path
import sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from psd_tools import PSDImage
from psd_tools.api.layers import PixelLayer, Group

ROOT = Path(__file__).resolve().parent
SRC = Path(sys.argv[1]) if len(sys.argv)>1 else Path.home()/'Downloads'/'monstacka'
ART = SRC/'block sprites'
OUT = ROOT/'Starters'
PRE = ROOT/'Previews'
# Registration windows in the source sheet. The two lower corners of the red S
# and upper corners of the green Z are empty; use silhouettes, not box crops.
CAST = {
 'Blyndoolie': ((403,182,554,754),['#','#','#','#'],{34:'Mouth', **{n:f'Eye {n-8:02}' for n in range(9,21)},47:'Saliva'}),
 'Lysergicada': ((622,371,1054,662),['###','.#.'],{33:'Mouth and tongue', **{n:f'Eye {n-26:02}' for n in range(27,33)},45:'Tongue drip'}),
 'Muwerde': ((40,313,344,605),['##','##'],{40:'Eye and teeth',46:'Side threads'}),
 'Galiffambos': ((595,622,886,1052),['#.','#.','##'],{21:'Small eye',22:'Upper ear',23:'Blind eye',24:'Middle ear',25:'Lower ear',26:'Foot ear'}),
 'Dousema': ((47,625,343,1053),['.#','.#','##'],{35:'Sewn mouth',36:'Upper nose',37:'Lower nose',38:'Right eye',39:'Left eye'}),
 'Aggraso': ((583,19,1020,311),['##.','.##'],{5:'Eye',6:'Teeth',7:'Nose'}),
 'Sorrisol': ((38,5,468,294),['.##','##.'],{1:'Right eye',2:'Nose',3:'Left eye',4:'Long jaw'})}

def pixel(parent, name, img, xy=(0,0), visible=True):
    box=img.getbbox()
    if not box: raise ValueError(name)
    layer=PixelLayer.frompil(img.crop(box),parent,name,top=xy[1]+box[1],left=xy[0]+box[0])
    layer.visible=visible
    return layer

def clipped(img, mask):
    copy=img.copy()
    copy.putalpha(Image.fromarray(np.where(mask,np.asarray(img)[:,:,3],0).astype('uint8')))
    return copy

def split_eye(parent, image, pos, cyan):
    # Keep the original colors at rest. Replace only the hidden pixels; the artist
    # can inspect/edit this estimated underpainting independently of the moving gaze.
    a=np.array(image); r,g,b,alpha=a.astype(int).transpose(2,0,1)
    dark=(r<65)&(g<80)&(b<80) if cyan else (r<85)&(g<65)&(b<95)
    # Mint irises have more green than blue; cyan body pixels are the reverse.
    region=dark|((g>b+3)&(g>r+15) if cyan else (r>b+45)&(g<100))
    ids,_=nd.label(region & (alpha>210),np.ones((3,3)))
    counts=np.bincount(ids.ravel());counts[0]=0
    if not counts.max(): return False
    gaze=nd.binary_fill_holes(ids==counts.argmax())
    gaze=nd.binary_dilation(gaze)&(alpha==255)
    if not gaze.any(): return False
    samples=(alpha==255)&~gaze&~region&(r>155)
    if cyan: samples &= (r>g+45)&(r>b+45)
    if not samples.any(): return False
    coords=nd.distance_transform_edt(~samples,return_distances=False,return_indices=True)
    base=a.copy();base[gaze]=a[tuple(coords[:,gaze])]
    pixel(parent,'White - check beneath gaze' if not cyan else 'Pink - check beneath gaze',Image.fromarray(base),pos)
    pupil=gaze&dark
    if cyan and pupil.any() and (gaze&~pupil).any():
        iris=a.copy();iris[pupil,:3]=[0,255,203]
        pixel(parent,'Iris',clipped(Image.fromarray(iris),gaze),pos)
        pixel(parent,'Pupil',clipped(image,pupil),pos)
    else: pixel(parent,'Gaze',clipped(image,gaze),pos)
    return True

def sections(group, image, pos, origin, names, path):
    mask=Image.new('1',image.size)
    ImageDraw.Draw(mask).polygon([(x-origin[0],y-origin[1]) for x,y in path],fill=1)
    for title,part in zip(names,[~np.asarray(mask),np.asarray(mask)]):
        pixel(group,title,clipped(image,part),pos)

def finish(name, doc, reference=None):
    dest=OUT/(name+'.psd')
    if dest.exists():
        print('Preserving',dest)
        return
    doc.save(dest)
    saved=PSDImage.open(dest)
    preview=saved.composite(force=True).convert('RGBA')
    if reference is not None:
        # Compare visible pixels, not the arbitrary RGB values in transparent areas.
        diff=np.abs(np.asarray(preview.convert('RGBa'),int)-np.asarray(reference.convert('RGBa'),int))
        if diff.max()>6: raise ValueError(f'{name}: rest pose differs by {diff.max()}')
    preview.thumbnail((620,620));preview.save(PRE/(name+'.png'))
    print(name,len(list(saved.descendants())), 'layers/groups',flush=True)

def build():
    OUT.mkdir(exist_ok=True);PRE.mkdir(exist_ok=True)
    d=PSDImage.open(ART/'monstacka-blocks-layers')
    layers={l.name:l for l in d}; frames=[Image.open(ART/f'monstacka-blocks-frame{i}.png').convert('RGBA') for i in range(1,4)]
    owners=np.zeros((1080,1080),np.uint8)
    cells={}
    for index,(name,((x,y,X,Y),rows,_)) in enumerate(CAST.items(),1):
        cells[name]=[]
        for j,row in enumerate(rows):
            for i,c in enumerate(row):
                if c!='#':continue
                a,b=x+round(i*(X-x)/len(row)),y+round(j*(Y-y)/len(rows))
                u,v=x+round((i+1)*(X-x)/len(row)),y+round((j+1)*(Y-y)/len(rows))
                owners[b:v,a:u]=index;cells[name].append((a,b,u,v))
    owners=owners[tuple(nd.distance_transform_edt(owners==0,return_distances=False,return_indices=True))]
    def full(layer):
        im=Image.new('RGBA',d.size);im.paste(layer.topil(),(layer.left,layer.top));return im
    bodies=[full(d[0]),full(d[1])]
    for index,(name,((x,y,X,Y),rows,parts)) in enumerate(CAST.items(),1):
        crop=(x-32,y-32,X+32,Y+32);size=(X-x+64,Y-y+64)
        doc=PSDImage.new('RGBA',size,color=(0,0,0,0))
        def isolate(im): return clipped(im,owners==index).crop(crop)
        ref=Image.new('RGBA',size)
        skin=Group.new(doc,'Skin - keep both layers')
        for title,body in zip(['Underpainting','Original skin'],bodies):
            part=isolate(body);pixel(skin,title,part);ref.alpha_composite(part)
        features=Group.new(doc,'Moving parts')
        for l in d:
            if not l.name.startswith('Layer '):continue
            n=int(l.name[6:]);title=parts.get(n)
            if not title:continue
            pos=(l.left-crop[0],l.top-crop[1]);im=l.topil();ref.alpha_composite(im,pos)
            if 9<=n<=20 or n in (38,39):
                group=Group.new(features,title,open_folder=False)
                if split_eye(group,im,pos,n<=20):continue
            if n==33:
                sections(features,im,pos,l.bbox,['Mouth rim','Tongue - paint behind root if moved'],[(734,454),(780,451),(861,454),(938,454),(899,488),(874,660),(775,660),(785,497)])
            elif n==4:
                sections(features,im,pos,l.bbox,['Upper jaw','Lower jaw'],[(30,249),(83,246),(142,228),(211,195),(267,171),(332,123),(409,91),(449,65),(470,42),(470,280),(30,280)])
            elif n==46:
                sections(features,im,pos,l.bbox,['Left thread','Right thread'],[(180,400),(350,400),(350,490),(180,490)])
            else:pixel(features,title,im,pos)
        guides=Group.new(doc,'GUIDES - switch on one at a time',open_folder=False)
        for j,im in enumerate(frames,1):pixel(guides,f'Original frame {j}',isolate(im),visible=False)
        pixel(guides,'Before extra splits',ref,visible=False)
        grid=Image.new('RGBA',size);draw=ImageDraw.Draw(grid)
        for a,b,u,v in cells[name]:draw.rectangle((a-crop[0],b-crop[1],u-crop[0],v-crop[1]),outline=(255,255,255,170),width=1)
        pixel(guides,'Approximate cell guides - hide before export',grid,visible=False)
        finish(name,doc,ref)
    for code,n in [('FL01',47),('FL02',45),('MAT01',None)]:
        if n:
            img=layers[f'Layer {n}'].topil()
        else:img=frames[0].crop((188,318,213,378)).transpose(Image.Transpose.ROTATE_90)
        doc=PSDImage.new('RGBA',(img.width+96,img.height+96),color=(0,0,0,0))
        pixel(doc,'Source - duplicate to edit',img,(48,48));finish(code,doc)
    ui=SRC/'ui drawings'
    for title,file in [('Menu','home-menu'),('Backdrop','background'),('Icon','app-icon')]:
        img=Image.open(ui/f'monstacka-{file}.png').convert('RGBA');img.thumbnail((720,480));img.save(PRE/(title+'.png'))
    menu=Image.open(ui/'monstacka-home-menu.png').convert('RGBA')
    doc=PSDImage.new('RGBA',menu.size,color=(0,0,0,0))
    pixel(doc,'Original menu - reference',menu,visible=False)
    for name,box in [('Lettering',(256,106,1482,285)),('Crown',(1050,576,1214,702)),('Settings',(1740,19,1858,124)),('Magnifier',(1740,129,1858,242)),('Play',(1362,367,1862,570)),('Buttons',(1371,600,1812,1038))]:
        img=menu.crop(box);arr=np.array(img).astype(int);bg=menu.getpixel((0,0))
        pixel(doc,name,clipped(img,np.max(abs(arr[:,:,:3]-bg[:3]),axis=2)>12),box[:2])
    finish('UI01',doc)

if __name__=='__main__':build()
