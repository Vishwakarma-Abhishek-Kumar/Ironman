"""Cut-outs made by cards.js, each with the light of its suit about it -> public/assets/site/suits/<suit>.webp"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

GLOW = dict(vikrant='2f8cff', shadow='a63dff', firestorm='ff5a14', frost='3fb4ff', quantum='a050ff', void='7c30ff', celestial='ffb83a', omega='ffa21f')
root = Path(__file__).resolve().parents[3]; out = root / 'public/assets/site/suits'; out.mkdir(parents=True, exist_ok=True)


def blur(x, r):
    return np.asarray(Image.fromarray((np.clip(x, 0, 1) * 255).astype('u1')).filter(ImageFilter.GaussianBlur(r)), float) / 255


def card(name):
    g = np.array([int(GLOW[name][i:i + 2], 16) for i in (0, 2, 4)]) / 255
    im = Image.open(root / f'.shots/big-{name}.jpg').convert('RGBA'); W = im.width
    a = np.asarray(im, float) / 255; al, rgb = a[..., 3], a[..., :3]
    halo = blur(al, W * .035) * .55 + blur(al, W * .09) * .5
    top, low = rgb.max(-1), rgb.min(-1)
    lit = np.clip((top - .62) / .3, 0, 1) * al * np.clip((top - low) * 3, 0, 1)  # what shines, and not what is merely white
    bloom = np.dstack([blur(rgb[..., k] * lit, W * .005) * .55 + blur(rgb[..., k] * lit, W * .02) * .75 for k in range(3)])
    base = np.array([.024, .035, .10]) + halo[..., None] * g * .62
    pic = base * (1 - al[..., None]) + rgb * al[..., None]
    pic = 1 - (1 - np.clip(pic, 0, 1)) * (1 - np.clip(bloom, 0, 1))
    f = out / f'{name}.webp'
    im = Image.fromarray((np.clip(pic, 0, 1) * 255).astype('u1')).resize((400, 400), Image.LANCZOS).filter(ImageFilter.UnsharpMask(0.8, 60, 2)); im.save(f, quality=84, method=6)
    return f'{name} {f.stat().st_size}'


with ThreadPoolExecutor(4) as pool:
    print(*pool.map(card, sys.argv[1:] or GLOW), sep='\n')
