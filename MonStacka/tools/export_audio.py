"""Export monster recordings and chip music (FFmpeg, NumPy and SciPy)."""
import json, shutil, pathlib
from chiptune import render
root = pathlib.Path(__file__).resolve().parents[1]
src = root.parent / 'enhanced' / 'src' / 'assets' / 'audio'
out = root / 'public' / 'audio'
(out / 'monstos').mkdir(parents=True, exist_ok=True)
n = 0
for f in sorted((src / 'monstos').glob('*.mp3')):
    shutil.copyfile(f, out / 'monstos' / f.name); n += 1
masters = root.parent / 'MonStacka-Art' / 'Sound study'
render(masters / 'Specimen Parade.mp3', out / 'monstacka-bgm.ogg', '0.041', 64, 95, bake_loop=True)
render(masters / 'Last Breath.mp3', out / 'last-breath.ogg')
for track in json.loads((root / 'src' / 'tracks.json').read_text(encoding='utf-8')):
    render(masters / (track['name'] + '.mp3'), out / (track['file'] + '.ogg'),
           str(track['start']), track['beats'], track['bpm'])
print(n, 'recordings + menu, chapter and ending music exported')
