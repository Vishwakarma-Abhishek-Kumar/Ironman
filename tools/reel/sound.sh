#!/bin/sh
# sound.sh <folder of frames> <shot>...: plays each shot's log through the game's own mixer
d=$1; shift
for s; do { printf "const D=await import('http://localhost:5297/director.js?$$');return ['$s',await D.sound('f-$s',"; cat "$d/f-$s/sound.json"; printf ")]"; } | curl -s -m 60 -X POST --data-binary @- http://localhost:5297/eval | tr -d '\n '; echo; done
