#!/bin/bash
# Dev-only: bash tools/vikrant/suits/try.sh <own folder> <suit>...   -> <own folder>/suit-<name>.glb and <name>.jpg. Three at a time.
B="${BLENDER:-$HOME/Blender-4.5/blender.exe}"; D="$1"; shift; mkdir -p "$D"; W=$(cygpath -m "$D"); H=tools/vikrant/suits
declare -A T=([shadow]="0d0b12 5a4a80 b455ff" [firestorm]="120c0b b5452a ff7a1a" [frost]="0f1c2a a9cfe8 6fdcff" [quantum]="0d0b22 9a90e0 ff4fd8" [void]="060708 39443f 1effa0" [celestial]="232838 efe9dd ffd778" [omega]="0c0e12 d3a044 e8f6ff")
[ -f "$D/base.blend" ] || "$B" -b --factory-startup -P $H/keep.py -- public/models/vikrant.glb "$W/base.blend" >/dev/null 2>&1
one() { "$B" -b --factory-startup -P $H/build.py -- "$W/base.blend" "$W" $1 2>&1 | grep -E "MADE|Error|line " 
  for v in "view0 view1" "view2 view3"; do "$B" -b --factory-startup -P $H/look.py -- public/models/vikrant.glb "$W/suit-$1.glb" "$W/$1" ${T[$1]} $BARE $v 2>&1 | grep -E "Error|line " & done; wait
  python -c "
from PIL import Image; import sys; d=sys.argv[1]; l=[Image.open(f'{d}-{i}.jpg') for i in range(4)]; w=Image.new('RGB',(sum(i.width for i in l),1000)); x=0
for i in l: w.paste(i,(x,0)); x+=i.width
w.resize((w.width*6//10,600)).save(d+'.jpg',quality=92)" "$W/$1"; }
for n; do one $n & while [ $(jobs -rp | wc -l) -ge 3 ]; do wait -n; done; done; wait
