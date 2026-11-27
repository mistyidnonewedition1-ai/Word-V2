# MathÉditeur V2

Logiciel de bureau (Rust + Tauri 2) pour rédiger des documents scientifiques sur feuille Seyès — BTS Audiovisuel.

## Fonctionnalités

- Éditeur feuille Seyès / carreaux / lignée / blanche
- Équations naturelles (`a/b`, `x^2`, `sqrt(x)`) → MathML
- Tableaux, graphiques, synoptiques, images
- Annuler / Rétablir (200 étapes, objets riches inclus)
- Calculatrice scientifique (moteur Rust) + outils dB / AV
- Format `.mathed`, import HTML V1, export PDF
- Mode examen, thèmes, paramètres, aide hors ligne
- Installateurs **Windows** et **macOS** (Intel + Apple Silicon) via GitHub Actions

## Prérequis

- [Node.js LTS](https://nodejs.org)
- [Rust](https://rustup.rs) (stable)
- Windows : Visual Studio Build Tools (C++)
- macOS : Xcode Command Line Tools

## Développement

```bash
npm install
npm run tauri:dev
```

## Build installateur

```bash
npm run tauri:build
```

Les artefacts sortent dans `src-tauri/target/release/bundle/`.

## Tests Rust

```bash
cd src-tauri
cargo test
```

## Licence

MIT
