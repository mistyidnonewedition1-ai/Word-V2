#!/bin/bash
# Installe MathÉditeur en retirant la quarantaine Gatekeeper (sinon macOS dit « corrompu »).
set -euo pipefail
cd "$(dirname "$0")"

APP=$(find . -maxdepth 1 -name "*.app" -type d | head -1)
if [[ -z "$APP" ]]; then
  osascript -e 'display alert "MathÉditeur" message "Fichier .app introuvable à côté de cet installateur." as critical'
  exit 1
fi

APP_NAME=$(basename "$APP")

osascript <<EOF
display dialog "Installation de MathÉditeur…

macOS bloque les apps sans certificat Apple payant et affiche à tort « corrompu ».
Cet installateur retire le verrou de sécurité, copie l’app dans Applications, puis la lance." buttons {"Annuler", "Installer"} default button "Installer" with title "MathÉditeur"
EOF

# Retirer quarantaine + attributs étendus
xattr -cr "$APP" 2>/dev/null || true

# Copie vers Applications
rm -rf "/Applications/$APP_NAME"
cp -R "$APP" /Applications/

xattr -cr "/Applications/$APP_NAME" 2>/dev/null || true

# Relancer Gatekeeper assessment local (ignore si échoue)
spctl --add "/Applications/$APP_NAME" 2>/dev/null || true

open "/Applications/$APP_NAME"

osascript <<'EOF'
display dialog "Si l’app ne s’ouvre toujours pas :

1. Réglages Système → Confidentialité et sécurité
2. Descendre jusqu’au message sur MathEditeur
3. Cliquer « Ouvrir quand même » / Open Anyway

Puis relancer MathEditeur depuis Applications." buttons {"OK"} default button "OK" with title "MathÉditeur — dernière étape"
EOF
