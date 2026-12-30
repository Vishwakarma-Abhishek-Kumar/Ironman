#!/bin/sh
# sheet.sh <shot> <columns> <rows>: a contact sheet of a shot's frames
cd "C:/Users/DELL/AppData/Local/Temp/claude/s/288449263364/scratchpad/reel" || exit 1
for f in "$1"/*.jpg; do echo "file '$f'"; echo "duration 1"; done > "$1.txt"
ffmpeg -v error -y -f concat -safe 0 -i "$1.txt" -vf "scale=270:-1,tile=$2x$3:padding=4" -frames:v 1 "$1.jpg"
