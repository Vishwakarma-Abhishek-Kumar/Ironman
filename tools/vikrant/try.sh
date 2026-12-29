#!/bin/bash
# Dev-only: builds the hero to a file of its own and photographs him beside the sheet.
#   bash tools/vikrant/try.sh <source.glb> <sheet.png> <own folder> [head|body]      -> <own folder>/cmp.jpg, hero.glb
B="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe"; mkdir -p "$3"
"$B" -b --factory-startup -P tools/vikrant/build.py -- "$1" "$3/hero.glb" 2>&1 | grep -E "SIZE|Error|line |assert"
for p in ${4:-head body}; do "$B" -b --factory-startup -P tools/vikrant/render.py -- "$3/hero.glb" "$2" "$3" $p 2>&1 | grep -E "Error|line " & done; wait
python tools/vikrant/beside.py "$2" "$3"
