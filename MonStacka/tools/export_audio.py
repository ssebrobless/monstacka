"""Exports the original 34 monster recordings and BGM into public/audio (needs ffmpeg for BGM)."""
import shutil, subprocess, pathlib
root = pathlib.Path(__file__).resolve().parents[1]
src = root.parent / 'repo_review' / 'enhanced' / 'src' / 'assets' / 'audio'
out = root / 'public' / 'audio'
(out / 'monstos').mkdir(parents=True, exist_ok=True)
n = 0
for f in sorted((src / 'monstos').glob('*.mp3')):
    shutil.copyfile(f, out / 'monstos' / f.name); n += 1
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(src / 'monstacka-bgm.wav'),
                '-c:a', 'libvorbis', '-q:a', '4', str(out / 'monstacka-bgm.ogg')], check=True)
print(n, 'recordings + bgm exported')
