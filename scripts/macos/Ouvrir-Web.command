#!/bin/bash
cd "$(dirname "$0")"
PORT=8765
if command -v python3 >/dev/null 2>&1; then PY=python3
elif command -v python >/dev/null 2>&1; then PY=python
else
  osascript -e 'display alert "Python requis" message "Installez Python 3 depuis python.org, puis relancez."'
  exit 1
fi
$PY -m http.server "$PORT" >/tmp/mathediteur-web.log 2>&1 &
PID=$!
sleep 1
open "http://127.0.0.1:$PORT/"
osascript -e 'display dialog "MathÉditeur est ouvert dans le navigateur.\n\nGardez Terminal ouvert pendant l usage.\nFermer Terminal arrete le serveur." buttons {"OK"} default button "OK" with title "MathÉditeur Web"'
kill $PID 2>/dev/null || true
