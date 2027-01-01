"""Cuts the battle to the theme, from its first drop to its end: python tools/reel/battle.py <folder of frames> <output.mp4> [half]
Film the shots of battle.js into b-<shot> first, and play their sound logs (director.js, sound())."""
import os, subprocess, sys
import cv2, numpy as np, imageio_ffmpeg
D, OUT = sys.argv[1], os.path.abspath(sys.argv[2]); SMALL = len(sys.argv) > 3
FF, W, H, FPS, RATE, BEAT = imageio_ffmpeg.get_ffmpeg_exe(), 1080, 1920, 30, 48000, 60 / 130
BEATS, DROP = 130, 48.66 - 64 * BEAT   # where in the theme the reel starts, so that its second drop is on beat 64
# shot, second in the shot, beat after the last
CUT = [('fall', .75, 2), ('chase', 0, 9), ('bolts', 0, 15), ('disc', 0, 20), ('bow', 0, 27), ('ram', 0, 34), ('arrive', 0, 41), ('face', 0, 45), ('ward', 0, 52), ('dive', 0, 58), ('slam', 0, 67),
       ('mace', 0, 71), ('car', .3, 76), ('beams', 0, 80), ('fists', 0, 85), ('sweep', 0, 90), ('climb', 0, 95), ('core', 0, 101), ('hull', 0, 105), ('fall', 0, 113), ('land', .3, 120), (None, 0, 130)]
DUSK, LOGO, SOON = (2, 34), 121, 124
at = lambda beat: round(beat * BEAT * FPS)
ease = lambda x: 1 - (1 - min(1, max(0, x))) ** 3

# ---- the end card, drawn by Chrome in the site's own lettering
LOGO_SVG = '<svg viewBox="0 0 120 100"><defs><linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0b8"/><stop offset=".45" stop-color="#ffc940"/><stop offset="1" stop-color="#ee9212"/></linearGradient></defs><path d="M0 4 34 4 60 62 86 4 120 4 60 100Z" fill="url(#gold)"/><path d="M16 13 30 13 60 78 90 13 104 13 60 86Z" fill="#0b1430"/><path d="M34 4 46 4 60 38 74 4 86 4 60 62Z" fill="url(#gold)" opacity=".75"/></svg>'
STYLE = """*{margin:0}body{width:1080px;height:420px;background:#000;overflow:hidden;font-family:'Exo 2';display:flex;align-items:center;justify-content:center}
.logo{display:flex;align-items:flex-end;font-style:italic;font-weight:900;line-height:1;font-size:172px}.logo svg{width:1.63em;height:1.36em;margin-right:-.1em}
.logo span{background:linear-gradient(180deg,#fff0b8 4%,#ffd155 38%,#f59f18 72%,#ffd98a 100%);-webkit-background-clip:text;color:transparent;padding-right:.1em}
.soon{font-weight:700;font-size:88px;letter-spacing:.2em;padding-left:.2em;color:#fff;white-space:nowrap}"""
def card(name, body):
    page = os.path.abspath(f'{D}/card-{name}.html')
    open(page, 'w', encoding='utf8').write(f'<!DOCTYPE html><meta charset=utf-8><link href="https://fonts.googleapis.com/css2?family=Exo+2:ital,wght@0,700;1,900&display=swap" rel="stylesheet"><style>{STYLE}</style><body>{body}')
    subprocess.run(['C:/Program Files/Google/Chrome/Application/chrome.exe', '--headless=new', '--disable-gpu', f'--user-data-dir={os.path.abspath(D)}/.cards', '--hide-scrollbars', '--window-size=1080,600', '--virtual-time-budget=6000',
                    f'--screenshot={os.path.abspath(D)}/card-{name}.png', f'file:///{page}'], stderr=subprocess.DEVNULL, check=True)
    return cv2.imread(f'{D}/card-{name}.png')[:420].astype(np.float32)
logo, soon = card('logo', f'<div class=logo>{LOGO_SVG}<span>IKRANT</span></div>'), card('soon', '<div class=soon>COMING SOON</div>')
glow = lambda c: cv2.GaussianBlur(c, (0, 0), 28)
cards = [(logo, glow(logo), LOGO, 640), (soon, glow(soon), SOON, 910)]
rng = np.random.default_rng(3); N = 150
ex, ey, eu, es, ez, el = rng.uniform(0, W, N), rng.uniform(0, H, N), rng.uniform(1.5, 6, N), rng.uniform(-1, 1, N), rng.uniform(1.5, 6, N), rng.uniform(.4, 1, N)

def end(i):
    """Black, with embers from the last fire, and the name struck into it."""
    f = np.zeros((H, W, 3), np.uint8)
    for k in range(N):
        q = el[k] * (.6 + .4 * np.sin(i * .25 + k)); cv2.circle(f, (int(ex[k] + es[k] * i + 12 * np.sin(i * .05 + k)) % W, int(ey[k] - eu[k] * i) % H), int(ez[k]), (30 * q, 120 * q, 255 * q), -1, cv2.LINE_AA)
    f = (cv2.GaussianBlur(f, (0, 0), 1.8).astype(np.float32) + cv2.GaussianBlur(f, (0, 0), 9).astype(np.float32) * 1.5) * min(1, i / 12)
    for pic, halo, beat, y in cards:
        t = (i + at(120) - at(beat)) / FPS
        if t < 0: continue
        k = 1 + .5 * (1 - ease(t / .28)) + .012 * t; m = cv2.getRotationMatrix2D((W / 2, 210), 0, k)
        lit = min(1, t / .1); flash = np.exp(-t * 5)
        f[y:y + 420] += cv2.warpAffine(pic, m, (W, 420)) * lit + cv2.warpAffine(halo, m, (W, 420)) * (.35 + 2.2 * flash) * lit
        f += 60 * flash * np.array([.35, .75, 1], np.float32) * (beat == LOGO)
    return np.clip(f, 0, 255).astype(np.uint8)

# ---- colour: warm light and cool shadows at dusk, a little more light at night, and darker corners
x = np.arange(256) / 255
def lut(gain, lift, contrast, gamma):
    return np.dstack([np.clip(((x ** (1 / gamma) * g + l * (1 - x) - .42) * contrast + .42), 0, 1) * 255 for g, l in zip(gain, lift)]).astype(np.uint8)
TONES = {'dusk': (lut((.80, .955, 1.08), (.035, .01, .0), 1.12, 1.06), 1.14), 'night': (lut((.99, 1, 1.03), (.022, .008, .004), 1.06, 1.12), 1.08)}
yy, xx = np.mgrid[0:H, 0:W]; corner = np.hypot((xx - W / 2) / W, (yy - H / 2) / H) / .707
CORNERS = np.dstack([(255 * (1 - .24 * np.clip(corner - .35, 0, 1) ** 1.6 / .65 ** 1.6)).astype(np.uint8)] * 3)
def grade(f, tone):
    table, rich = TONES[tone]; f = cv2.LUT(f, table); grey = cv2.cvtColor(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY), cv2.COLOR_GRAY2BGR)
    return cv2.multiply(cv2.addWeighted(f, rich, grey, 1 - rich, 0), CORNERS, scale=1 / 255)

def frames():
    a = 0
    for n, (shot, start, b) in enumerate(CUT):
        for i in range(at(b) - at(a)):
            if shot is None: yield end(i); continue
            f = cv2.imread(f'{D}/b-{shot}/{round(start * FPS) + i:04d}.jpg'); assert f is not None, (shot, start, i)
            k = 1 + .07 * (1 - ease(i / 7)) if a >= 64 or a < 34 else 1   # each hit of the fight comes in with a push
            if k > 1.002: f = cv2.warpAffine(f, cv2.getRotationMatrix2D((W / 2, H / 2), 0, k), (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            f = grade(f, 'dusk' if DUSK[0] <= a < DUSK[1] else 'night')
            if n and i < 2 and a in (9, 34, 67, 105): f = cv2.addWeighted(f, 1, np.full_like(f, 255), .35 / (i + 1), 0)
            if a == 34 and i < 14: f = (f * (i / 14)).astype(np.uint8)   # night falls
            yield f
        a = b

# ---- sound: the theme, and under it what the game itself played
n = round(BEATS * BEAT * RATE)
raw = subprocess.run([FF, '-v', 'error', '-ss', f'{DROP:.4f}', '-i', 'public/sounds/theme.mp3', '-t', f'{BEATS * BEAT:.3f}', '-ar', str(RATE), '-ac', '2', '-f', 's16le', '-'], capture_output=True, check=True).stdout
music = np.zeros((n, 2)); got = np.frombuffer(raw, '<i2').reshape(-1, 2)[:n]; music[:len(got)] = got / 32768
fight, a = np.zeros((n, 2)), 0
for shot, start, b in CUT:
    if shot and os.path.exists(f'{D}/b-{shot}/sound.s16'):
        s = np.frombuffer(open(f'{D}/b-{shot}/sound.s16', 'rb').read(), '<i2').reshape(-1, 2)[round(start * RATE):] / 32768
        p, own, tail = round(a * BEAT * RATE), round((b - a) * BEAT * RATE), round(.7 * RATE); s = s[:own + tail].copy(); s[:240] *= np.linspace(0, 1, 240)[:, None]
        if len(s) > own: s[own:] *= np.linspace(1, 0, len(s) - own)[:, None] ** 2
        s = s[:n - p]; fight[p:p + len(s)] += s
    a = b
def thud(beat, long, low, loud):
    t = np.arange(round(long * RATE)) / RATE; w = np.sin(2 * np.pi * (low * t + 45 * .06 * (1 - np.exp(-t / .06)))) * np.exp(-t * 4 / long) * loud; p = round(beat * BEAT * RATE); w = w[:n - p]; fight[p:p + len(w)] += w[:, None]
for beat, long, low, loud in [(0, 1.2, 38, .5), (34, 2.4, 32, .55), (64, 1.8, 34, .8), (105, 2.2, 32, .7), (LOGO, 2.4, 34, .8), (SOON, 1.4, 38, .5)]: thud(beat, long, low, loud)
fight = np.tanh(fight * 1.1)
near = np.abs(fight).max(1); env = np.convolve(near[::480], np.ones(12) / 12, 'same'); duck = 1 - .3 * np.clip(np.interp(np.arange(n), np.arange(len(env)) * 480, env) * 1.6, 0, 1)
mix = music * .8 * duck[:, None] + fight * .62; mix[-4800:] *= np.linspace(1, 0, 4800)[:, None]
(np.clip(mix / max(1, np.abs(mix).max()), -1, 1) * 32000).astype('<i2').tofile(f'{D}/battle.s16')

grade_ = f"noise=alls=4:allf=t:enable='lt(t,{120 * BEAT:.3f})'" # a little film grain
size = ',scale=540:960' if SMALL else ''
v = subprocess.Popen([FF, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', '30', '-i', '-', '-f', 's16le', '-ar', str(RATE), '-ac', '2', '-i', f'{D}/battle.s16',
    '-filter_complex', f'[0:v]format=gbrp,{grade_}{size},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v];[1:a]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]', '-map', '[v]', '-map', '[a]', '-r', '30', '-c:v', 'libx264', '-preset', 'veryfast' if SMALL else 'medium', '-crf', '20', '-maxrate', '11M', '-bufsize', '20M',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '256k', '-t', f'{BEATS * BEAT:.3f}', '-movflags', '+faststart', OUT], stdin=subprocess.PIPE)
count = 0
for f in frames(): v.stdin.write(f.tobytes()); count += 1
v.stdin.close(); assert v.wait() == 0; print(count, 'frames', OUT)
