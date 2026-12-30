#!/bin/sh
# try.sh <shot> [options]: rough frames of one shot; with '{}' as options, the real thing
o=${2:-"{every:8,scale:.35,quality:.85,lead:1}"}; n=${3:-t-$1}
{ printf "const D=window.D=await import('http://localhost:5297/director.js?'+Date.now());const S=await import(URL.createObjectURL(new Blob([%s],{type:'text/javascript'})));" "$(node -p 'JSON.stringify(require("fs").readFileSync("tools/reel/shots.js","utf8"))')"; [ "$1" = suit ] && printf "return JSON.stringify(await D.suitUp('$n',{cam:S.suitCam,...$o}));"; printf "const r=await D.flight('$n',{...S.shots(D)['$1'],...$o});return JSON.stringify(r)"; } | curl -s -m 400 -X POST --data-binary @- http://localhost:5297/eval; echo
