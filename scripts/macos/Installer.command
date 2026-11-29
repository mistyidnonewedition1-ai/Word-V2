#!/bin/bash
# Installe MathÉditeur et retire la quarantaine Gatekeeper
# (sinon macOS affiche à tort « endommagé / corrompu »).
set -euo pipefail
cd "$(dirname "$0")"

APP=$(find . -maxdepth 1 -name "*.app" -type d | head -1)
if [[ -z "$APP" ]]; then
  osascript -e 'display alert "MathÉditeur" message "Fichier .app introuvable à côté de cet installateur. Ouvre d’abord le .dmg, puis lance Installer.command depuis la fenêtre montée." as critical'
  exit 1
fi

APP_NAME=$(basename "$APP")

osascript <<EOF
display dialog "Installation de MathÉditeur…

macOS bloque les apps sans certificat Apple payant et affiche à tort « endommagé ».
Cet installateur retire le verrou, copie l’app dans Applications, puis la lance." buttons {"Annuler", "Installer"} default button "Installer" with title "MathÉditeur"
EOF

# Retirer quarantaine + attributs étendus (critique)
xattr -cr "$APP" 2>/dev/null || true
xattr -d com.apple.quarantine "$APP" 2>/dev/null || true
find "$APP" -exec xattr -c {} \; 2>/dev/null || true

# Re-signer en ad-hoc si codesign est dispo
if command -v codesign >/dev/null 2>&1; then
  codesign --force --deep --sign - "$APP" 2>/dev/null || true
fi

# Copie vers Applications
rm -rf "/Applications/$APP_NAME"
cp -R "$APP" /Applications/

xattr -cr "/Applications/$APP_NAME" 2>/dev/null || true
xattr -d com.apple.quarantine "/Applications/$APP_NAME" 2>/dev/null || true
find "/Applications/$APP_NAME" -exec xattr -c {} \; 2>/dev/null || true

if command -v codesign >/dev/null 2>&1; then
  codesign --force --deep --sign - "/Applications/$APP_NAME" 2>/dev/null || true
fi

# Lancer via open (contourne le double-clic Gatekeeper)
open "/Applications/$APP_NAME"

osascript <<'EOF'
display dialog "MathÉditeur est installé dans Applications.

Si une alerte apparaît encore :
1. Réglages Système → Confidentialité et sécurité
2. Descendre jusqu’au message sur MathEditeur
3. Cliquer « Ouvrir quand même »

Sinon ouvre Terminal et colle :
xattr -cr /Applications/MathEditeur.app
open /Applications/MathEditeur.app" buttons {"OK"} default button "OK" with title "MathÉditeur"
EOF
