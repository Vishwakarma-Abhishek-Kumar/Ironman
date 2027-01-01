"""Cuts the New Year reel to the theme, midnight on its second drop: python tools/reel/newyear.py <folder of frames> <output.mp4> [half]
Film the shots of newyear.js into n-<shot> first, and play their sound logs (director.js, sound())."""
import json, os, subprocess, sys
import cv2, numpy as np, imageio_ffmpeg
D, OUT = sys.argv[1], os.path.abspath(sys.argv[2]); SMALL = len(sys.argv) > 3
FF, W, H, FPS, RATE, BEAT = imageio_ffmpeg.get_ffmpeg_exe(), 1080, 1920, 30, 48000, 60 / 130
BEATS, DROP = 51, 48.66 - 14 * BEAT   # where in the theme the reel starts, so that its second drop is on beat 14, midnight
# shot, second in the shot, beat after the last
CUT = [('wish', 10.5 * BEAT, 2), ('city', 0, 6), ('three', 0, 8), ('two', 0, 10), ('one', 0, 12), ('fire', 0, 14), ('wish', 0, 29), ('turn', 0, 34), ('namaste', 0, 41), ('close', 0, 51)]
LOGO, WISH, SOON, END = 42, 43.5, 45, 41
COUNT = {'three': '3', 'two': '2', 'one': '1'}
at = lambda beat: round(beat * BEAT * FPS)
ease = lambda x: 1 - (1 - min(1, max(0, x))) ** 3

# ---- the end card, drawn by Chrome in the site's own lettering
LOGO_SVG = '<svg viewBox="0 0 120 100"><defs><linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0b8"/><stop offset=".45" stop-color="#ffc940"/><stop offset="1" stop-color="#ee9212"/></linearGradient></defs><path d="M0 4 34 4 60 62 86 4 120 4 60 100Z" fill="url(#gold)"/><path d="M16 13 30 13 60 78 90 13 104 13 60 86Z" fill="#0b1430"/><path d="M34 4 46 4 60 38 74 4 86 4 60 62Z" fill="url(#gold)" opacity=".75"/></svg>'
STYLE = """*{margin:0}body{width:1080px;height:420px;background:#000;overflow:hidden;font-family:'Exo 2';display:flex;align-items:center;justify-content:center}
.logo{display:flex;align-items:flex-end;font-style:italic;font-weight:900;line-height:1;font-size:172px}.logo svg{width:1.63em;height:1.36em;margin-right:-.1em}
.logo span{background:linear-gradient(180deg,#fff0b8 4%,#ffd155 38%,#f59f18 72%,#ffd98a 100%);-webkit-background-clip:text;color:transparent;padding-right:.1em}
.count{font-style:italic;font-weight:900;font-size:400px;line-height:1;background:linear-gradient(180deg,#fff0b8 4%,#ffd155 38%,#f59f18 72%,#ffd98a 100%);-webkit-background-clip:text;color:transparent;padding:0 .12em}
.soon{font-weight:700;font-size:66px;letter-spacing:.12em;padding-left:.12em;color:#fff;white-space:nowrap}"""
def card(name, body):
    page = os.path.abspath(f'{D}/card-{name}.html')
    open(page, 'w', encoding='utf8').write(f'<!DOCTYPE html><meta charset=utf-8><link href="https://fonts.googleapis.com/css2?family=Exo+2:ital,wght@0,700;1,900&display=swap" rel="stylesheet"><style>{STYLE}</style><body>{body}')
    subprocess.run(['C:/Program Files/Google/Chrome/Application/chrome.exe', '--headless=new', '--disable-gpu', f'--user-data-dir={os.path.abspath(D)}/.cards', '--hide-scrollbars', '--window-size=1080,600', '--virtual-time-budget=6000',
                    f'--screenshot={os.path.abspath(D)}/card-{name}.png', f'file:///{page}'], stderr=subprocess.DEVNULL, check=True)
    return cv2.imread(f'{D}/card-{name}.png')[:420].astype(np.float32)
logo, wish, soon = card('logo', f'<div class=logo>{LOGO_SVG}<span>IKRANT</span></div>'), card('wish', '<div class=soon>HAPPY NEW YEAR 2027</div>'), card('soon', '<div class=soon style="font-size:96px;letter-spacing:.18em">COMING SOON</div>')
glow = lambda c: cv2.GaussianBlur(c, (0, 0), 28)
cards = [(logo, glow(logo), LOGO, 540), (wish, glow(wish), WISH, 755), (soon, glow(soon), SOON, 935)]
numbers = {k: (c := card(k, f'<div class=count>{d}</div>'), glow(c)) for k, d in COUNT.items()}
rng = np.random.default_rng(3)
def lay(f, pic, halo, t, y, flash_to=0):
    """Lettering struck into the picture `t` seconds ago."""
    k = 1 + .5 * (1 - ease(t / .28)) + .012 * t; m = cv2.getRotationMatrix2D((W / 2, 210), 0, k); lit = min(1, t / .1); flash = np.exp(-t * 5)
    f[y:y + 420] += cv2.warpAffine(pic, m, (W, 420)) * lit + cv2.warpAffine(halo, m, (W, 420)) * (.3 + 2 * flash) * lit
    f += flash_to * flash * np.array([.35, .75, 1], np.float32)
def end(f, i):
    """The sky goes soft and dark behind the name."""
    k = ease(i / 20); soft = cv2.GaussianBlur(f, (0, 0), 9).astype(np.float32); f = f * (1 - k) + soft * .55 * k
    for pic, halo, beat, y in cards:
        t = (i + at(END) - at(beat)) / FPS
        if t >= 0: lay(f, pic, halo, t, y, 40 * (beat == LOGO))
    return np.clip(f * min(1, (at(BEATS) - at(END) - i) / 14), 0, 255).astype(np.uint8)

# ---- colour: warm light and cool shadows at dusk, a little more light at night, and darker corners
x = np.arange(256) / 255
def lut(gain, lift, contrast, gamma):
    return np.dstack([np.clip(((x ** (1 / gamma) * g + l * (1 - x) - .42) * contrast + .42), 0, 1) * 255 for g, l in zip(gain, lift)]).astype(np.uint8)
TONES = {'night': (lut((1.0, 1, 1.02), (.018, .006, .004), 1.05, 1.14), 1.24)}
def bloom(f):
    """What is bright spills its own colour round it, as through a lens."""
    small = cv2.resize(f, (W // 4, H // 4), interpolation=cv2.INTER_AREA).astype(np.float32); hot = small * np.clip((small.max(2, keepdims=True) - 120) / 120, 0, 1)
    halo = cv2.GaussianBlur(hot, (0, 0), 4) * .32 + cv2.GaussianBlur(hot, (0, 0), 16) * .6 + cv2.GaussianBlur(hot, (0, 0), 50) * .5
    halo = cv2.resize(halo, (W, H), interpolation=cv2.INTER_LINEAR); g = f.astype(np.float32); return np.clip(g + halo * (1 - g / 300), 0, 255).astype(np.uint8)
yy, xx = np.mgrid[0:H, 0:W]; corner = np.hypot((xx - W / 2) / W, (yy - H / 2) / H) / .707
CORNERS = np.dstack([(255 * (1 - .24 * np.clip(corner - .35, 0, 1) ** 1.6 / .65 ** 1.6)).astype(np.uint8)] * 3)
def grade(f, tone):
    table, rich = TONES[tone]; f = cv2.LUT(f, table); grey = cv2.cvtColor(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY), cv2.COLOR_GRAY2BGR)
    return cv2.multiply(cv2.addWeighted(f, rich, grey, 1 - rich, 0), CORNERS, scale=1 / 255)

def frames():
    a = 0
    for n, (shot, start, b) in enumerate(CUT):
        for i in range(at(b) - at(a)):
            f = cv2.imread(f'{D}/n-{shot}/{round(start * FPS) + i:04d}.jpg'); assert f is not None, (shot, start, i)
            k = 1 + .05 * (1 - ease(i / 8)) if a in (6, 8, 10, 12, 29) else 1
            if k > 1.002: f = cv2.warpAffine(f, cv2.getRotationMatrix2D((W / 2, H / 2), 0, k), (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            f = grade(bloom(f), 'night')
            if shot in COUNT: g = f.astype(np.float32); left = (at(b) - at(a) - i) / 6; g2 = np.zeros_like(g); lay(g2, *numbers[shot], i / FPS, 1230 if shot == 'three' else 150); f = np.clip(g + g2 * min(1, left), 0, 255).astype(np.uint8)
            if a == 14 and i < 9: f = np.clip(f.astype(np.float32) + 190 * np.exp(-i / 2.2) * np.array([.55, .85, 1]), 0, 255).astype(np.uint8)   # midnight
            if a == 2 and i < 14: f = (f * (i / 14)).astype(np.uint8)   # back to the dark
            if shot == 'close': f = end(f, i)
            yield f
        a = b

# ---- sound: the theme, and under it what the game itself played
n = round(BEATS * BEAT * RATE)
raw = subprocess.run([FF, '-v', 'error', '-ss', f'{DROP:.4f}', '-i', 'public/sounds/theme.mp3', '-t', f'{BEATS * BEAT:.3f}', '-ar', str(RATE), '-ac', '2', '-f', 's16le', '-'], capture_output=True, check=True).stdout
music = np.zeros((n, 2)); got = np.frombuffer(raw, '<i2').reshape(-1, 2)[:n]; music[:len(got)] = got / 32768
fight, a = np.zeros((n, 2)), 0
for shot, start, b in CUT:
    if shot and os.path.exists(f'{D}/n-{shot}/sound.s16'):
        s = np.frombuffer(open(f'{D}/n-{shot}/sound.s16', 'rb').read(), '<i2').reshape(-1, 2)[round(start * RATE):] / 32768
        p, own, tail = round(a * BEAT * RATE), round((b - a) * BEAT * RATE), round(1.2 * RATE); s = s[:own + tail].copy(); s[:240] *= np.linspace(0, 1, 240)[:, None]
        if len(s) > own: s[own:] *= np.linspace(1, 0, len(s) - own)[:, None] ** 2
        s = s[:n - p]; fight[p:p + len(s)] += s
    a = b
def thud(beat, long, low, loud):
    t = np.arange(round(long * RATE)) / RATE; w = np.sin(2 * np.pi * (low * t + 45 * .06 * (1 - np.exp(-t / .06)))) * np.exp(-t * 4 / long) * loud; p = round(beat * BEAT * RATE); w = w[:n - p]; fight[p:p + len(w)] += w[:, None]
for beat, long, low, loud in [(0, 1.2, 38, .45), (6, .9, 42, .55), (8, .9, 42, .6), (10, .9, 42, .65), (12, 1, 46, .5), (14, 2.6, 32, .9), (LOGO, 2, 34, .6), (SOON, 1.6, 36, .6)]: thud(beat, long, low, loud)
# the crackle after each burst, and the beam: the game has neither
dice = np.random.default_rng(5); band = lambda x, lo, hi: np.fft.irfft(np.fft.rfft(x) * ((f := np.fft.rfftfreq(len(x), 1 / RATE)) > lo) * (f < hi), len(x))
def add(p, w, pan=.5):
    p = round(p); w = w[:max(0, n - p)]; fight[p:p + len(w)] += w[:, None] * np.array([1 - pan, pan]) * 1.4
def crackle(when, loud):
    m = round(1.7 * RATE); x = np.zeros(m); k = np.sort(dice.gamma(2.2, .28, 130)) + .25
    for q in k[k < 1.6]: j = round(q * RATE); d = dice.integers(60, 260); x[j:j + d] += (dice.normal(size=d) * np.exp(-np.arange(d) / d * 5))[:m - j] * dice.uniform(.3, 1) * np.exp(-q * .9)
    add(when * RATE, band(x, 1800, 11000) * loud, dice.uniform(.25, .75))
a = 0
for shot, start, b in CUT:
    if shot in ('wish', 'turn', 'namaste', 'close'):
        for e in json.load(open(f'{D}/n-{shot}/sound.json'))['log']:
            if e['name'] == 'boom' and start - .05 <= e['t'] < start + (b - a) * BEAT: crackle(a * BEAT + e['t'] - start + .15, .17 if shot != 'close' else .1)
    a = b
t = np.arange(round(2.3 * BEAT * RATE)) / RATE; hum = sum(np.sin(2 * np.pi * q * t + .6 * np.sin(2 * np.pi * 31 * t)) / k for k, q in enumerate((110, 220, 331, 660), 1)); hiss = band(dice.normal(size=len(t)), 500, 5000)
add(12 * BEAT * RATE, (hum * .13 + hiss * .1) * np.minimum(1, t / .01) * np.clip((2.3 * BEAT - t) / .15, 0, 1) * (.75 + .9 * np.exp(-t * 9)))
t = np.arange(round(2 * BEAT * RATE)) / RATE; rise = np.sin(2 * np.pi * np.cumsum(120 + 700 * (t / t[-1]) ** 2.5) / RATE) * .1 * (t / t[-1]) ** 2; add(10 * BEAT * RATE, rise)
fight = np.tanh(fight * 1.1)
near = np.abs(fight).max(1); env = np.convolve(near[::480], np.ones(12) / 12, 'same'); duck = 1 - .3 * np.clip(np.interp(np.arange(n), np.arange(len(env)) * 480, env) * 1.6, 0, 1)
mix = music * .85 * duck[:, None] + fight * .6; mix[-38400:] *= np.linspace(1, 0, 38400)[:, None]
(np.clip(mix / max(1, np.abs(mix).max()), -1, 1) * 32000).astype('<i2').tofile(f'{D}/newyear.s16')

grade_ = 'noise=alls=3:allf=t' # a little film grain
size = ',scale=540:960' if SMALL else ''
v = subprocess.Popen([FF, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', '30', '-i', '-', '-f', 's16le', '-ar', str(RATE), '-ac', '2', '-i', f'{D}/newyear.s16',
    '-filter_complex', f'[0:v]format=gbrp,{grade_}{size},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v];[1:a]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]', '-map', '[v]', '-map', '[a]', '-r', '30', '-c:v', 'libx264', '-preset', 'veryfast' if SMALL else 'medium', '-crf', '20', '-maxrate', '11M', '-bufsize', '20M',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '256k', '-t', f'{BEATS * BEAT:.3f}', '-movflags', '+faststart', OUT], stdin=subprocess.PIPE)
count = 0
for f in frames(): v.stdin.write(f.tobytes()); count += 1
v.stdin.close(); assert v.wait() == 0; print(count, 'frames', OUT)
