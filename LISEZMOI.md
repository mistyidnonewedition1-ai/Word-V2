# MathÉditeur V2 — guide rapide

## Lancer en développement

1. Installez Node.js LTS et Rust (`rustup`).
2. Windows : installez « Visual Studio Build Tools » avec la charge C++.
3. Dans ce dossier :

```text
npm install
npm run tauri:dev
```

## Créer l’installateur

```text
npm run tauri:build
```

- Windows : `.exe` (NSIS) dans `src-tauri/target/release/bundle/nsis/`
- Mac : `.dmg` dans `src-tauri/target/release/bundle/dmg/`

## GitHub Actions

Onglet Actions → « Build MathÉditeur V2 » → Run workflow.  
Téléchargez les artefacts Windows et Mac.

## Fichiers

- `.mathed` : document natif V2 (double-clic pour ouvrir)
- Les anciens `.html` de la V1 restent importables (Fichier → Ouvrir)

## Mac non signé

Clic droit → Ouvrir la première fois (pas de compte Apple Developer).
