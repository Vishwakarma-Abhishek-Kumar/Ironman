"""blender -b -P build.py -- <vikrant.glb> <out folder> <suit>...: writes <name>.suit for the game, and suit-<name>.glb to look at."""
import sys, os, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, forge, designs, sleek, six
src, out, *names = sys.argv[sys.argv.index('--') + 1:]
for name in names:
    own = sleek if name in sleek.SUITS else designs
    t = time.time(); body = forge.Body(src); made = []; cut = 0
    for fine, suffix in ((.013, ''), (.021 if own is sleek else .03, '_light')):
        s = forge.Suit(body, own.PAINT[name], fine); own.SUITS[name](s, own.maps()); cut = len(made); made += s.objects(suffix)
    forge.save(os.path.join(out, f'suit-{name}.glb'), made)
    forge.pack(os.path.join(out, f'{name}.suit'), made[:cut], made[cut:], own is sleek)
    count = lambda l: sum(len(o.data.polygons) for o in made if o.name.endswith('_light') == l)
    print('MADE', name, count(False), count(True), os.path.getsize(os.path.join(out, f'{name}.suit')) // 1024, 'KB', round(time.time() - t, 1), 's')
