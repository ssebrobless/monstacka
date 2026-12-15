"""Non-destructive cutouts in the resting drawing's coordinate system."""
from zipfile import ZipFile, ZIP_DEFLATED
from poses import ROOT, POSES, PSDImage, Group, place
from PIL import Image, ImageDraw, ImageChops
from contours import feature

def tongue_layers(src,doc):
    # Full-size coordinates from the original ink. The previous straight cut put
    # a crescent of moving tissue in the lip and a strip of skin on the tip.
    if src.size!=(496,355):
        raise ValueError('Tongue outline requires the registered Lysergicada drawing')
    def mask(points):
        m=Image.new('L',(src.width*4,src.height*4))
        ImageDraw.Draw(m).polygon([(round(x*4),round(y*4)) for x,y in points],255)
        return m.resize(src.size,Image.Resampling.BOX)
    def isolate(image,matte):
        result=image.copy()
        result.putalpha(ImageChops.multiply(matte,image.getchannel('A')))
        return result
    art=Image.new('RGBA',src.size)
    for g in src[2]:
        if g.name in ('Mouth rim','Tongue'):
            art.alpha_composite(g.composite(),g.bbox[:2])
    mouth=Group.new(doc,name='Mouth rim / Base')
    cavity=mask([(147,114),(215,102),(270,104),(347,117),(301,154),
                 (283,160),(250,164),(206,159),(179,146)])
    backing=Image.new('RGBA',src.size,'#310c30')
    place(mouth,'Estimated fill - behind root',isolate(backing,cavity))
    lip=mask([(142,107),(168,102),(208,87),(224,81),(244,78),(272,79),
              (293,82),(311,90),(327,98),(345,114),(352,117),(338,125),
              (313,149),(298,158),(282,163),(239,167),(202,160),(182,153),
              (164,139),(144,117)])
    tongue=mask([(162,122),(171,117),(198,114),(222,114),(268,115),
                 (304,118),(332,120),(316,132),(303,144),(297,154),
                 (294,164),(288,178),(285,190),(279,204),(273,218),
                 (268,232),(264,248),(257,270),(250,290),(246,301),
                 (242,306),(236,309),(226,310),(212,309),(201,304),
                 (193,297),(189,288),(186,278),(186,267),(188,257),
                 (193,242),(200,225),(205,208),(207,193),(206,174),
                 (203,158),(201,144),(194,139),(177,131)])
    static=ImageChops.subtract(lip,tongue)
    top=Image.new('L',src.size);ImageDraw.Draw(top).rectangle((0,0,src.width,114),255)
    place(mouth,'Upper lip',isolate(art,ImageChops.multiply(static,top)))
    place(mouth,'Corners and lower lip',isolate(art,ImageChops.subtract(static,top)))
    ink=isolate(art,tongue)
    # The original tongue also carries a second, fainter blue reflection beneath
    # the separate saliva layer. Lift it intact, then extend nearby dry pigment.
    import numpy as np
    from scipy.ndimage import distance_transform_edt
    pixels=np.array(ink)
    red,green,blue,alpha=pixels.astype(int).transpose(2,0,1)
    wet=(green>5)&(blue>red+54)&(alpha>0)
    reflection=Image.fromarray(np.where(wet[:,:,None],pixels,0).astype('uint8'))
    dry=(alpha==255)&(green<=5)&(blue>red+54)
    near=distance_transform_edt(~dry,return_distances=False,return_indices=True)
    pixels[wet,:3]=pixels[near[0,wet],near[1,wet],:3]
    ink=Image.fromarray(pixels)
    ends=[0,157,220,275,src.height]
    for label,y,end in zip(['Root','Upper bend','Lower bend','Tip'],ends,ends[1:]):
        group=Group.new(doc,name='Tongue / '+label)
        place(group,'Paint and outline',ink.crop((0,y,src.width,end)),(0,y))
    gloss=Group.new(doc,name='Tongue drip / Reflected light')
    place(gloss,'Original wet highlight',reflection)
def build_rig(code,name,path):
    src=PSDImage.open(ROOT/'Starters'/(name+' - Detail.psd'))
    doc=PSDImage.new('RGBA',src.size,color=(0,0,0,0))
    ref=Group.new(doc,name='Original - keep hidden');ref.visible=False
    place(ref,'Resting drawing',src.composite(force=True).convert('RGBA'))
    skin=Group.new(doc,name='Skin');place(skin,'Backing',src[0].composite(),src[0].bbox[:2])
    if code=='S01':
        # The jaw opens in the middle, where the resting skin is bright red.
        pose=PSDImage.open(ROOT/'Starters'/'S01 - Motion.psd')
        cavity=next(layer for layer in pose[1] if layer.name=='Edit - cavity backing')
        interior=cavity.topil()
        opaque=src[2].composite(viewport=cavity.bbox).getchannel('A').point(lambda a:255 if a==255 else 0)
        interior.putalpha(ImageChops.multiply(interior.getchannel('A'),opaque))
        place(skin,'Mouth interior',interior,cavity.bbox[:2])
    if code=='LYS01':tongue_layers(src,doc)
    for group in src[2]:
        if code=='LYS01' and group.name in ('Mouth rim','Tongue'):continue
        if code!='LYS01':
            feature(doc,group,code)
            continue
        previous=None
        for layer in group:
            if group.name=='Tongue drip':
                key={'Hanging strand':'Free saliva','Bead':'Tip bead'}.get(layer.name,'Wet streak')
            elif layer.name.startswith('Estimated fill'):key='Backing'
            elif layer.name in ('Pupil','Reflection','Iris'):key='Gaze'
            else:key='Socket'
            if key!=previous:
                dest=Group.new(doc,name=group.name+' / '+key);previous=key
            place(dest,layer.name,layer.topil(),layer.bbox[:2])
    doc.save(path)

def export_rig(root,code,doc,version,expected=None):
    layers=[g for g in doc if g.visible]
    if not layers or layers[0].name!='Skin' or any(not g.is_group() for g in layers):return None
    if expected and doc.size!=expected['size']:return None
    if expected:
        names=[p['name'] for p in expected['parts']]
        actual=[g.name for g in layers]
        if actual!=names and not (code=='LYS01' and actual==[n for n in names if n!='Tongue drip / Reflected light']):
            original=root/'Starters'/(code+' - Rig.psd')
            if not original.is_file():return None
            if actual!=[g.name for g in PSDImage.open(original) if g.visible]:return None
    folder=root/'Previews'/'Rigs';folder.mkdir(exist_ok=True)
    parts=[]
    for i,g in enumerate(layers):
        image=g.composite(force=True).convert('RGBA');box=image.getbbox()
        if not box:return None
        filename=f'{code}-{version}-{i}.png';image.crop(box).save(folder/filename)
        parts.append(dict(name=g.name,x=g.left+box[0],y=g.top+box[1],url='Previews/Rigs/'+filename))
    return dict(size=doc.size,parts=parts,version=version,rig=True)

def rig_filename(code):
    return code+' - Clean Rig.psd'
if __name__=='__main__':
    with ZipFile(ROOT/'MonStacka - Joint rigs.zip','w',ZIP_DEFLATED) as archive:
        for code,(name,_) in POSES.items():
            f=ROOT/'Starters'/rig_filename(code)
            if not f.exists():build_rig(code,name,f)
            archive.write(f,f.name)
