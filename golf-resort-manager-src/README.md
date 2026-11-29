# Golf Resort Manager — V0.1.0

Jeu de management sportif et touristique de **JLG Creative**. Le joueur dirige un petit domaine de golf
de 9 trous et le transforme en resort.

**Version publiée (HTTPS, PWA installable) : https://golf-resort-manager-jlg.netlify.app/**

## Technologies
TypeScript · React 18 · Three.js 0.170 (WebGL, vraie 3D, caméra isométrique orientable) · Vite 5 ·
Vitest · IndexedDB · Service Worker. La simulation (`src/sim`) est indépendante du rendu (`src/render`),
ce qui permettra de la déplacer dans un Web Worker.

## Commandes
```bash
npm ci
npm run dev        # développement
npm test           # 29 tests (moteur de golf, génération, simulation, sauvegardes, compétitions)
npm run build      # dist/ (sw.js et version.json générés)
npm run icons      # régénère les PNG depuis les SVG du logo (scripts/logo.cjs)
URL=... node scripts/e2e.cjs     # parcours complet dans Chromium (MOBILE=1 pour Pixel 7)
URL=... node scripts/pwa.cjs     # manifeste, service worker, hors connexion
```
Publication : `netlify.toml` (Netlify, utilisé) et `vercel.json` (prêt pour Vercel). Le build est aussi
copié dans `../golf-resort-manager/` pour GitHub Pages, comme les autres jeux du dépôt.

## Architecture
| Dossier | Contenu |
|---|---|
| `src/sim/terrain.ts`, `coursegen.ts` | relief, rivière, étangs, mer, forêts, route ; implantation automatique du domaine et d'un 9 trous jouable (vérifié par simulation) |
| `src/sim/golf.ts` | moteur de golf : IA tactique (choix du club et de la cible par Monte-Carlo), dispersion selon 16 attributs, vent, dénivelé, arbres, rebond et roulement physique, putting sur green en pente (stimp), pénalités |
| `src/sim/agents.ts`, `flights.ts`, `staffsim.ts` | golfeurs autonomes (voiture → accueil → practice → parcours → bar/boutique → départ), parties, personnel et machines |
| `src/sim/economy.ts`, `weather.ts`, `tournament.ts`, `analysis.ts`, `editor.ts` | économie en euros, météo/saisons, compétitions, évaluation du parcours, outils de construction |
| `src/render/*` | terrain, eau, végétation instanciée, architecture régionale, personnages articulés, véhicules, balles, ciel, météo |
| `src/ui/*` | écrans, barre d'état, 11 panneaux, outils, inspecteur, mini-carte, habillage TV |
| `src/save/*` | sauvegardes gzip + empreinte + copie de secours, migrations, export/import `.grm` |

Voir `RAPPORT_V0.1.md` pour le contenu livré, les tests et l'autoévaluation.
