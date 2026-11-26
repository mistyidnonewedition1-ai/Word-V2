# MathÉditeur – application de bureau (Windows et Mac)

## Option 1 : sur votre ordinateur
1. Installez Node.js (https://nodejs.org, version LTS).
2. Dans ce dossier, ouvrez un terminal et tapez :
   - `npm install`
   - `npm start`  → lance l'application pour tester
   - `npm run dist:win`  → crée l'installateur .exe (à faire sur Windows)
   - `npm run dist:mac`  → crée le .dmg (à faire sur Mac)
   Les fichiers sortent dans le dossier `dist/`.

## Option 2 : sans rien installer (GitHub)
1. Créez un dépôt GitHub et envoyez-y ce dossier.
2. Onglet « Actions » → « Build MathÉditeur » → « Run workflow ».
3. Au bout de quelques minutes, téléchargez le .exe et le .dmg dans « Artifacts ».

## Premier lancement
- Windows : si SmartScreen s'affiche, cliquez « Informations complémentaires » puis « Exécuter quand même ».
- Mac : clic droit sur l'app → « Ouvrir » (l'app n'est pas signée Apple).

Votre travail est mémorisé automatiquement. Utilisez Fichier → Enregistrer pour en garder une copie .html.
