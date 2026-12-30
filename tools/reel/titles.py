"""Film-style titles for the reel: python tools/reel/titles.py <folder of frames>. Each is a strip, drawn by Chrome, then set drifting here."""
import os, shutil, subprocess, sys
import numpy as np
from multiprocessing import Pool
from PIL import Image, ImageDraw, ImageFilter
D = os.path.abspath(sys.argv[1])
W, H, BEAT = 1080, 420, 60 / 130
CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
OPEN, HIGH, LOW = 700, 130, 1130 # how far down the frame: the opening lines, above the helmet, the lower third
# name, small line, large line, first beat, beat after the last, height
TITLES = [('movie', 'THIS IS', 'NOT A MOVIE', 0, 5, OPEN), ('game', 'THIS IS', 'A GAME', 5.5, 10.5, OPEN), ('browser', 'IN YOUR', 'BROWSER', 11, 16, OPEN),
          ('suitup', '', 'SUIT UP', 32, 36, HIGH), ('become', 'BECOME', 'VIKRANT', 44.5, 48, LOW), ('takeoff', '', 'TAKE OFF', 48.5, 52, LOW),
          ('city', 'FLY AN', 'INDIAN CITY', 52.5, 60, LOW), ('rings', 'RACE THROUGH', 'THE RINGS', 68.5, 72, LOW), ('night', 'BY DAY', 'OR BY NIGHT', 76.5, 80, LOW),
          ('bolts', '', 'PALM BOLTS', 80.5, 84, LOW), ('disc', 'THE RETURNING', 'DISC', 84.5, 88, LOW), ('bow', 'THE SPLITTING', 'BOW', 88.5, 92, LOW), ('sweep', '', 'SUN SWEEP', 92.5, 95, LOW),
          ('beam', '', 'CORE BEAM', 95.5, 99, LOW), ('mace', 'THE', 'MACE', 99.5, 102, LOW), ('slam', '', 'DIVE SLAM', 102.5, 105, LOW), ('carrier', 'BRING DOWN', 'THE CARRIER', 105.5, 110, LOW),
          ('play', 'PLAY IT IN', 'YOUR BROWSER', 115.5, 120.5, LOW)]
STYLE = """*{margin:0}body{width:1080px;height:420px;overflow:hidden;background:transparent;font-family:'Exo 2';text-align:center;position:relative}
.dark{position:absolute;inset:0;background:radial-gradient(ellipse 48% 44% at 50% 50%,rgba(4,8,24,.8),rgba(4,8,24,.52) 45%,transparent 100%)}
.all{position:absolute;left:0;right:0;top:50%;transform:translateY(-50%)}
.small{font-weight:600;font-size:40px;letter-spacing:.55em;padding-left:.55em;color:#fff;text-shadow:0 2px 10px #030a28;margin-bottom:14px}
.large{font-weight:700;font-size:86px;line-height:1.1;letter-spacing:.14em;padding-left:.14em;white-space:nowrap;background:linear-gradient(180deg,#fff8e4 8%,#f6d795 48%,#d9a04e 72%,#ffe6b4 100%);-webkit-background-clip:text;color:transparent;filter:drop-shadow(0 3px 8px rgba(3,10,40,.95))}
.open .dark,.open .line{display:none}.open .large{font-size:112px;letter-spacing:.08em;padding-left:.08em}.open .small{font-size:48px}
.line{height:3px;margin:20px 200px 0;background:radial-gradient(ellipse 50% 100% at 50% 50%,#fff6cf 0,#ffb52e 25%,rgba(255,160,30,.4) 60%,transparent 100%)}"""

def draw(name, small, large, opening):
    page = f'{D}/title-{name}.html'
    open(page, 'w', encoding='utf8').write(f'<!DOCTYPE html><meta charset=utf-8><link href="https://fonts.googleapis.com/css2?family=Exo+2:wght@600;700&display=swap" rel="stylesheet"><style>{STYLE}</style>'
        f'<body class={"open" if opening else "low"}><div class=dark></div><div class=all>{f"<div class=small>{small}</div>" if small else ""}<div class=large>{large}</div><div class=line></div></div>')
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', f'--user-data-dir={D}/.cards', '--hide-scrollbars', f'--window-size={W},{H}', '--default-background-color=00000000',
                    '--virtual-time-budget=5000', f'--screenshot={D}/title-{name}.png', f'file:///{page}'], stderr=subprocess.DEVNULL, check=True)

def drift(title):
    name, small, large, a, b, _ = title
    still = Image.open(f'{D}/title-{name}.png').convert('RGBa'); still.load(); assert still.size == (W, H), still.size
    shutil.rmtree(f'{D}/title-{name}', ignore_errors=True); os.makedirs(f'{D}/title-{name}') # none left over from a longer one
    n = round(b * BEAT * 30) - round(a * BEAT * 30)
    for i in range(n):
        come = min(1, (i + (4 if a == 0 else 1)) / 9); go = min(1, (n - i) / 6); show = (1 - (1 - come) ** 2) * go   # the first is half there in the opening frame
        k = 1 + .06 * i / n; w, h = W / k, H / k; x, y = (W - w) / 2, (H - h) / 2
        f = still.resize((W, H), Image.BICUBIC, box=(x, y, x + w, y + h))
        if come < 1: f = f.filter(ImageFilter.GaussianBlur(10 * (1 - come) ** 1.5))
        f = f.point(lambda v: int(v * show + .5)).convert('RGBA')
        f.save(f'{D}/title-{name}/{i:03d}.png', compress_level=1)

def dust(beats=16):
    """The black the reel opens on, with gold dust drifting up through it."""
    shutil.rmtree(f'{D}/f-black', ignore_errors=True); os.makedirs(f'{D}/f-black')
    r = np.random.default_rng(3); n = 90; x, y, up, side, size, light = r.uniform(0, W, n), r.uniform(0, 1920, n), r.uniform(.5, 2.4, n), r.uniform(-.5, .5, n), r.uniform(1.2, 4.5, n), r.uniform(.15, .8, n)
    for i in range(round(beats * BEAT * 30)):
        f = Image.new('RGB', (W, 1920), (3, 4, 9)); d = ImageDraw.Draw(f)
        for k in range(n):
            px, py, q = (x[k] + side[k] * i) % W, (y[k] - up[k] * i) % 1920, light[k] * (.65 + .35 * np.sin(i * .09 + k)); d.ellipse((px - size[k], py - size[k], px + size[k], py + size[k]), fill=(int(255 * q), int(190 * q), int(95 * q)))
        f.filter(ImageFilter.GaussianBlur(1.6)).save(f'{D}/f-black/{i:04d}.jpg', quality=95)

if __name__ == '__main__':
    dust()
    for name, small, large, *_, y in TITLES: draw(name, small, large, y == OPEN)
    with Pool(4) as pool: pool.map(drift, TITLES)
