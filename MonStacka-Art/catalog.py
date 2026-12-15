"""Rebuild the offline shelf from artist-owned revisions, never editing the inputs."""
import json
from pathlib import Path
from PIL import Image, ImageOps
from psd_tools import PSDImage
from poses import POSES, export_pose
from rigs import export_rig, rig_filename

ROOT=Path(__file__).resolve().parent
# ID, image, title, family, existing material, optional next action
CARDS=[
 ('B01','Blyndoolie','Blyndoolie','Monsters','12 eye groups, mouth, saliva and skin. Each eye keeps its own original shape.','Motion test first: smooth independent tracking, then a shared glance. No new eyes to draw.'),
 ('MAT02','MAT02','Severed edge','Shared','A cartoon rim built over Dousema’s skin. The folds and highlights are separate layers.','Optional. If the rim feels too neat, change just a few notches on layer 02. No realistic anatomy needed.'),
 ('MAT03','MAT03','Contact strand · retired','Shared','Earlier separate bridge experiment. Replaced by direct skin blending.','Reference only. No drawing needed.'),
 ('FL01','FL01','Saliva trail','Shared','The actual cyan saliva layer, separated from all twelve eyes.','Use as-is first. If the trail needs a stronger glint, add one short white highlight on its own layer. No new droplet sequence.'),
 ('FL02','FL02','Tongue drip','Shared','Existing purple drip with original transparency.','Reuse as a hanging bead. Only draw a stretched tip if motion looks stiff. Leave the top fixed.'),
 ('MAT01','MAT01','Stitch sample','Shared','One small stitch strip sampled from the yellow skin.','Only if a cut looks bare: trace the thread alone on a new transparent layer. Keep both ends level. One strip can turn and repeat.'),
 ('UI01','UI01','Menu parts','Interface','Lettering, crown, two controls, Play and button stack cut from the menu. Original menu hidden underneath.','Reference cutouts, not vector art. For a new panel, borrow one border and leave its center clear. Wait for the layout before drawing more.'),
 ('LYS01','Lysergicada','Lysergicada','Monsters','Six eyes, drip, skin and a first-pass tongue cut.','Hide the tongue. If the root will move, paint just the missing dark cavity beneath it. No extra tongue poses yet.'),
 ('M01','Muwerde','Muwerde','Monsters','Skin, eye-mouth and two side threads. The closed expression is already in frame 3.','Use the existing closed pose. If a transition is needed, draw one half-closed pose over a duplicate, not individual teeth.'),
 ('G01','Galiffambos','Galiffambos','Monsters','Four separate ears and two eyes.','Test the existing ears first. If rotation looks rigid, draw one folded pose for the large middle ear. Keep its base in place.'),
 ('D01','Dousema','Dousema','Monsters','Both noses, sewn mouth and two eyes with editable gaze layers.','Try the existing layers. If a stitch needs tension, draw a single taut thread rather than another whole mouth.'),
 ('A01','Aggraso','Aggraso','Monsters','Eye, nose and teeth on separate layers.','Keep the teeth together. Only add a dark patch underneath the grin if opening it exposes green skin.'),
 ('S01','Sorrisol','Sorrisol','Monsters','Two eyes, nose and a first-pass upper/lower jaw split.','Test a small jaw opening. If necessary, add one dark strip behind the teeth. Do not redraw each tooth.'),
 ('REF1','Menu','Home menu','Interface','Original flat illustration.','Keep as the style reference. The editable cutouts are in UI01.'),
 ('REF2','Backdrop','Background','Interface','Original gameplay background.','Reuse the existing painting behind the board.'),
 ('REF3','Icon','App icon','Interface','Existing application icon.','No redraw planned.'),
 ('FX01',None,'Impact accent','Shared','No drawing required until the landing test.','If needed, draw just three uneven lines fanning out from one point, on transparency. We can rotate and mirror them.'),
 ('UI02',None,'Reusable window','Interface','Pending the layout test.','One empty frame for Hold and Next. Draw a border, separate glass and a back panel. No labels, numbers or monsters baked in.')]

def refresh(root=ROOT):
    previews=root/'Previews';previews.mkdir(exist_ok=True)
    cards=[];errors=[]
    for code,key,title,category,have,tip in CARDS:
        folder=root/'Finished'/code;folder.mkdir(parents=True,exist_ok=True)
        files=sorted((f for f in folder.iterdir() if f.is_file() and f.suffix.lower() in {'.psd','.png'}),key=lambda f:(f.stat().st_mtime_ns,f.name),reverse=True)
        current=None;motion=None;rig=None
        source=root/'Starters'/rig_filename(code)
        if code in POSES and source.is_file():
            rig=export_rig(root,code,PSDImage.open(source),'base')
            rig['filename']=source.name
        pose=root/'Starters'/(code+' - Motion.psd')
        if code in POSES and pose.is_file():
            motion=export_pose(root,code,PSDImage.open(pose),'base')
        for f in files:
            try:
                if f.suffix.lower()=='.psd':
                    doc=PSDImage.open(f);img=doc.composite(force=True).convert('RGBA')
                else:
                    with Image.open(f) as im:img=ImageOps.exif_transpose(im).convert('RGBA')
                if not img.getbbox():raise ValueError('no visible pixels')
                img.thumbnail((620,620));img.save(previews/(code+'-latest.png'))
                if rig and f.suffix.lower()=='.psd':
                    revision=export_rig(root,code,doc,'revision',rig)
                    if revision:
                        rig=dict(revision,filename=source.name,edited=f.name)
                if motion and f.suffix.lower()=='.psd' and tuple(doc.size)==tuple(motion['size']):
                    motion=export_pose(root,code,doc,'revision') or motion
                current=f.name;break
            except (OSError,ValueError,RuntimeError,AssertionError,NotImplementedError,TypeError,EOFError) as exc:
                errors.append(f'{code}/{f.name}: {exc}')
        cards.append(dict(id=code,key=key,title=title,category=category,have=have,tip=tip,file=current,motion=motion,rig=rig,starter=bool(key and (root/'Starters'/(key+'.psd')).is_file())))
    target=root/'shelf.js';temp=target.with_suffix('.tmp')
    temp.write_text('const shelf = '+json.dumps(dict(cards=cards,errors=errors),ensure_ascii=True)+';\n',encoding='utf-8');temp.replace(target)
    for error in errors:print('Skipped',error)
    print(len(cards),'assets;',sum(bool(c['file']) for c in cards),'with finished art')
    return cards,errors

if __name__=='__main__':refresh()
