"""Cuts the recorded shots to the theme: python tools/reel/edit.py <folder of frames> <output.mp4>"""
import os, subprocess, sys
import numpy as np
D, OUT = sys.argv[1], os.path.abspath(sys.argv[2])
FPS, RATE, BEAT = 30, 48000, 60 / 130
DROP = 48.66            # seconds into the theme; he lands on it, at beat 20
LENGTH = 56 * BEAT
# shot, second in the shot, first beat, beat after the last
CUT = [('suit', 2.25, 0, 12), ('suit', 8.01, 12, 24), ('takeoff', 0.05, 24, 28), ('metro', 0, 28, 32), ('temple', 0, 32, 36),
       ('bolts', 0.05, 36, 40), ('beam', 0.05, 40, 44), ('slam', 0.12, 44, 47), ('end', 0, 47, 56)]
# card, beat it comes in, beat it goes (None: stays)
CARDS = [('bolts', 36.5, 40), ('beam', 40.5, 44), ('slam', 44.5, 47), ('logo', 48, None), ('soon', 50, None)]
at = lambda beat: round(beat * BEAT * FPS)

lines = []
for shot, start, a, b in CUT:
    have = sorted(f for f in os.listdir(f'{D}/f-{shot}') if f.endswith('.jpg')); first = int(have[0][:4])
    skip = round(start * FPS) - (1 if shot == 'suit' else 0)
    for i in range(at(b) - at(a)):
        n = min(skip + i, int(have[-1][:4]))
        assert n >= first, (shot, n, first)
        lines += [f"file 'f-{shot}/{n:04d}.jpg'", f'duration {1 / FPS:.6f}']
open(f'{D}/cut.txt', 'w').write('\n'.join(lines))
frames = len(lines) // 2

# sound: the theme, and what the game itself played
pcm = lambda b: np.frombuffer(b, dtype='<i2').astype(np.float64).reshape(-1, 2) / 32768
n = int(LENGTH * RATE)
raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{DROP - 20 * BEAT:.4f}', '-i', 'public/sounds/theme.mp3', '-t', f'{LENGTH + .1:.3f}', '-ar', str(RATE), '-ac', '2', '-f', 's16le', '-'], capture_output=True, check=True).stdout
music = pcm(raw)[:n].copy()
music[:240] *= np.linspace(0, 1, 240)[:, None]; k = int(.45 * RATE); music[-k:] *= np.linspace(1, 0, k)[:, None]
game = np.zeros((n, 2))
for shot, start, a, b in CUT:
    s = pcm(open(f'{D}/f-{shot}/sound.s16', 'rb').read()); i, j = int(start * RATE), int(a * BEAT * RATE)
    ring = 0.25 if b < 56 else 0; m = min(int((b - a) * BEAT * RATE + ring * RATE), len(s) - i, n - j); piece = s[i:i + m].copy()
    piece[:480] *= np.linspace(0, 1, 480)[:, None]; r = max(480, int(ring * RATE)); piece[-r:] *= np.linspace(1, 0, r)[:, None]
    game[j:j + m] += piece
print('rms: music %.3f, game %.3f' % (np.sqrt((music ** 2).mean()), np.sqrt((game ** 2).mean())))
mixed = music * .62 + game * .8
mixed /= max(1, np.abs(mixed).max())
(mixed * 32767).astype('<i2').tofile(f'{D}/mix.s16')

args, graph, last = [], '[0:v]fps=30,format=yuv420p[v0]', 'v0'
for i, (name, a, b) in enumerate(CARDS):
    long, args = ((b or 56) - a) * BEAT, [*args, '-i', f'card-{name}.png'] # read once, then held for as long as it shows
    out = f',fade=out:st={long - .12:.3f}:d=0.12:alpha=1' if b else ''
    graph += (f';[{i + 2}:v]format=yuva420p,loop=-1:1,setpts=N/30/TB,trim=duration={long:.3f},fade=in:st=0:d=0.14:alpha=1{out},setpts=PTS+{a * BEAT:.3f}/TB[c{i}]'
              f";[{last}][c{i}]overlay=0:0:eof_action={'pass' if b else 'repeat'}[v{i + 1}]")
    last = f'v{i + 1}'
graph += f';[{last}]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v];[1:a]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]'
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', 'cut.txt', '-f', 's16le', '-ar', str(RATE), '-ac', '2', '-i', 'mix.s16', *args,
                '-filter_complex', graph, '-map', '[v]', '-map', '[a]', '-frames:v', str(frames), '-r', '30', '-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-maxrate', '20M', '-bufsize', '30M',
                '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', OUT], cwd=D, check=True)
