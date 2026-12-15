"""Export the current art shelf and its referenced clean-rig parts to the game.

Refresh the art catalog after editing PSDs, then run this script. An alternate
art checkout can be supplied as the first argument.
"""
import base64
import json
import shutil
import sys
from pathlib import Path

project = Path(__file__).resolve().parents[1]
art = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else project.parent / 'MonStacka-Art'
out = project / 'public' / 'rigs'
out.mkdir(parents=True, exist_ok=True)
text = (art / 'shelf.js').read_text(encoding='utf-8')
shelf = json.loads(text[text.index('{'):text.rindex('}') + 1])
codes = ['B01', 'LYS01', 'M01', 'S01', 'G01', 'D01', 'A01']
cards = {card['id']: card for card in shelf['cards']}
rigs = []
for code in codes:
    rig = cards[code]['rig']
    if not rig or not rig.get('parts'):
        raise ValueError(f'Missing clean rig for {code}')
    parts = []
    for part in rig['parts']:
        src = art / part['url']
        name = src.name
        shutil.copyfile(src, out / name)
        parts.append({**part, 'url': name})
    rigs.append({'id': code, 'size': rig['size'], 'parts': parts})

# The lab's tissue atlas is the approved painted pressure, claim, repair and
# waste artwork. The game does not ship the lab page or its other media.
lab = (art / 'Pressure Seal Lab.html').read_text(encoding='utf-8')
start = lab.index('id="pack">') + len('id="pack">')
pack = json.loads(lab[start:lab.index('</script>', start)])
(out / 'tissue.png').write_bytes(base64.b64decode(pack['art']['tissueForms'].split(',', 1)[1]))
(out / 'rigs.json').write_text(json.dumps(rigs, separators=(',', ':')), encoding='utf-8')
