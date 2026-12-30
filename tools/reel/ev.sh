#!/bin/sh
# ev.sh '<script>': runs it in the recorder's page, with the director loaded as D
curl -s -m 55 -X POST --data-binary "const D=window.D=await import('http://localhost:5297/director.js?'+(Date.now()));$1" http://localhost:5297/eval; echo
