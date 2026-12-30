"""Cuts the recorded shots to the theme: python tools/reel/edit.py <folder of frames> <output.mp4>"""
import os, subprocess, sys
import numpy as np
from titles import TITLES
D, OUT = sys.argv[1], os.path.abspath(sys.argv[2])
FPS, RATE, BEAT = 30, 48000, 60 / 130
LAND, BEATS = 44, 130   # the beat he lands on; the whole reel
DROP = 48.66            # seconds into the theme, at the landing
REPEAT = (100, 16)      # from this beat of the reel the theme goes back this many beats, where it is the same bar for bar
# shot, second in the shot, first beat, beat after the last
CUT = [('black', 0, 0, 16), ('suit', 0, 16, 48), ('takeoff', 0.05, 48, 52), ('street', 0, 52, 56), ('metro', 0, 56, 60), ('river', 0, 60, 64), ('temple', 0, 64, 68), ('rings', 0, 68, 72), ('spire', 0, 72, 76), ('night', 0, 76, 80),
       ('bolts', 0.05, 80, 84), ('disc', 0, 84, 88), ('bow', 0, 88, 92), ('sweep', 0, 92, 95), ('beam', 0.05, 95, 99), ('mace', 0, 99, 102), ('slam', 0.12, 102, 105), ('carrier', 0, 105, 114), ('end', 0, 114, 130)]
# card, beat it comes in, beat it goes (None: stays)
CARDS = [('logo', 121, None), ('soon', 123, None)]
at = lambda beat: round(beat * BEAT * FPS)

lines = []
for shot, start, a, b in CUT:
    have = sorted(f for f in os.listdir(f'{D}/f-{shot}') if f.endswith('.jpg')); skip = round(start * FPS)
    for i in range(at(b) - at(a)):
        n = skip + i
        assert f'{n:04d}.jpg' in have, (shot, n, len(have))
        lines += [f"file 'f-{shot}/{n:04d}.jpg'", f'duration {1 / FPS:.6f}']
open(f'{D}/cut.txt', 'w').write('\n'.join(lines))
frames = len(lines) // 2

# sound: the theme alone, with one stretch of it played twice
n, back, whole = round(frames / FPS * RATE), round(REPEAT[1] * BEAT * RATE), round(REPEAT[0] * BEAT * RATE)
raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{DROP - LAND * BEAT:.4f}', '-i', 'public/sounds/theme.mp3', '-t', f'{BEATS * BEAT:.3f}', '-ar', str(RATE), '-ac', '2', '-f', 's16le', '-'], capture_output=True, check=True).stdout
theme = np.frombuffer(raw, dtype='<i2').astype(np.float64).reshape(-1, 2); f = 960; up = np.linspace(0, 1, f)[:, None]
music = np.concatenate([theme[:whole - f], theme[whole - f:whole] * (1 - up) + theme[whole - f - back:whole - back] * up, theme[whole - back:]])[:n]
music[:240] *= up[::4]; k = int(.45 * RATE); music[-k:] *= np.linspace(1, 0, k)[:, None]
(music * .9).astype('<i2').tofile(f'{D}/mix.s16')

args, graph, last = [], f'[0:v]fps=30,fade=in:st={16 * BEAT:.3f}:d=1.1:enable=\'gte(t,{16 * BEAT - .02:.3f})\',format=yuv420p[v0]', 'v0'
for i, (name, a, b) in enumerate(CARDS):
    long, args = ((b or BEATS) - a) * BEAT, [*args, '-i', f'card-{name}.png'] # read once, then held for as long as it shows
    out = f',fade=out:st={long - .12:.3f}:d=0.12:alpha=1' if b else ''
    graph += (f';[{i + 2}:v]format=yuva420p,loop=-1:1,setpts=N/30/TB,trim=duration={long:.3f},fade=in:st=0:d=0.14:alpha=1{out},setpts=PTS+{a * BEAT:.3f}/TB[c{i}]'
              f";[{last}][c{i}]overlay=0:0:eof_action={'pass' if b else 'repeat'}[v{i + 1}]")
    last = f'v{i + 1}'
for i, (name, _, _, a, b, y) in enumerate(TITLES, len(CARDS)): # the drifting ones, from titles.py
    args += ['-framerate', '30', '-i', f'title-{name}/%03d.png']
    graph += f";[{i + 2}:v]format=yuva420p,setpts=PTS+{at(a)}/30/TB[c{i}];[{last}][c{i}]overlay=0:{y}:eof_action=pass[v{i + 1}]"
    last = f'v{i + 1}'
graph += f';[{last}]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v];[1:a]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]'
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', 'cut.txt', '-f', 's16le', '-ar', str(RATE), '-ac', '2', '-i', 'mix.s16', *args,
                '-filter_complex', graph, '-map', '[v]', '-map', '[a]', '-frames:v', str(frames), '-r', '30', '-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-maxrate', '20M', '-bufsize', '30M',
                '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '256k', '-t', f'{frames / FPS:.3f}', '-movflags', '+faststart', OUT], cwd=D, check=True)
