"""Film-style titles for the reel: python tools/reel/titles.py <folder of frames>. Each is a strip, drawn by Chrome, then set drifting here."""
import os, subprocess, sys
from PIL import Image, ImageFilter
D = os.path.abspath(sys.argv[1])
W, H, BEAT = 1080, 420, 60 / 130
CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
# name, small line, large line, first beat, beat after the last
TITLES = [('game', 'THIS IS A', 'BROWSER GAME', 0, 6), ('suitup', '', 'SUIT UP', 8, 12), ('become', 'BECOME', 'VIKRANT', 20.5, 24), ('takeoff', '', 'TAKE OFF', 24.5, 28),
          ('city', 'FLY AN', 'INDIAN CITY', 28.5, 36), ('bolts', '', 'PALM BOLTS', 36.5, 40), ('beam', '', 'CORE BEAM', 40.5, 44), ('slam', '', 'DIVE SLAM', 44.5, 47)]
STYLE = """*{margin:0}body{width:1080px;height:420px;overflow:hidden;background:transparent;font-family:'Exo 2';text-align:center;position:relative}
.dark{position:absolute;inset:0;background:radial-gradient(ellipse 48% 44% at 50% 50%,rgba(4,8,24,.62),rgba(4,8,24,.36) 45%,transparent 100%)}
.all{position:absolute;left:0;right:0;top:50%;transform:translateY(-50%)}
.small{font-weight:600;font-size:40px;letter-spacing:.55em;padding-left:.55em;color:#fff;text-shadow:0 2px 10px #030a28;margin-bottom:14px}
.large{font-weight:700;font-size:86px;line-height:1.1;letter-spacing:.14em;padding-left:.14em;white-space:nowrap;background:linear-gradient(180deg,#fff8e4 8%,#f6d795 48%,#d9a04e 72%,#ffe6b4 100%);-webkit-background-clip:text;color:transparent;filter:drop-shadow(0 3px 8px rgba(3,10,40,.95))}
.line{height:3px;margin:20px 200px 0;background:radial-gradient(ellipse 50% 100% at 50% 50%,#fff6cf 0,#ffb52e 25%,rgba(255,160,30,.4) 60%,transparent 100%)}"""

def draw(name, small, large):
    page = f'{D}/title-{name}.html'
    open(page, 'w', encoding='utf8').write(f'<!DOCTYPE html><meta charset=utf-8><link href="https://fonts.googleapis.com/css2?family=Exo+2:wght@600;700&display=swap" rel="stylesheet"><style>{STYLE}</style>'
        f'<div class=dark></div><div class=all>{f"<div class=small>{small}</div>" if small else ""}<div class=large>{large}</div><div class=line></div></div>')
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', f'--user-data-dir={D}/.cards', '--hide-scrollbars', f'--window-size={W},{H}', '--default-background-color=00000000',
                    '--virtual-time-budget=5000', f'--screenshot={D}/title-{name}.png', f'file:///{page}'], stderr=subprocess.DEVNULL, check=True)

if __name__ == '__main__':
    for name, small, large, a, b in TITLES:
        draw(name, small, large)
        still = Image.open(f'{D}/title-{name}.png').convert('RGBa'); still.load(); assert still.size == (W, H), still.size
        os.makedirs(f'{D}/title-{name}', exist_ok=True)
        n = round(b * BEAT * 30) - round(a * BEAT * 30)
        for i in range(n):
            come = min(1, (i + (4 if a == 0 else 1)) / 9); go = min(1, (n - i) / 6); show = (1 - (1 - come) ** 2) * go   # the first is half there in the opening frame
            k = 1 + .06 * i / n; w, h = W / k, H / k; x, y = (W - w) / 2, (H - h) / 2
            f = still.resize((W, H), Image.BICUBIC, box=(x, y, x + w, y + h))
            if come < 1: f = f.filter(ImageFilter.GaussianBlur(10 * (1 - come) ** 1.5))
            f = f.point(lambda v: int(v * show + .5)).convert('RGBA')
            f.save(f'{D}/title-{name}/{i:03d}.png', compress_level=1)
