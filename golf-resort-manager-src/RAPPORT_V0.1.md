# Golf Resort Manager — rapport de la V0.1.0

## Ce qui est livré et vérifié
- **Identité** : logo vectoriel (balle, drapeau, courbes du parcours, typographie Outfit vectorisée,
  signature JLG Creative), versions claire/sombre et horizontale, icônes PWA dont maskable, favicon,
  écran de chargement et écran titre animé (survol 3D d'un domaine vivant).
- **Moteur 3D** (Three.js) : carte de 1 536 m de côté (236 ha, 576 parcelles achetables), relief continu,
  rivière, étangs, mer, forêts de 9 essences instanciées avec couleurs saisonnières, rochers, massifs,
  tontes rayées sur fairways et greens, eau animée, ombres, cycle jour/nuit, pluie, neige, brouillard,
  bords de carte en « diorama ». Trois niveaux graphiques plus un mode automatique.
- **Caméra** : déplacement, zoom de 6 m à 2,3 km, rotation, inclinaison ; tactile (1 et 2 doigts), souris,
  clavier ; mini-carte cliquable ; suivi d'un golfeur ; caméras derrière le golfeur, latérale, vue du trou,
  green et retransmission TV.
- **Six environnements** jouables : Campagne française, Corrèze, Littoral méditerranéen, Écosse, Alpes,
  Floride (relief, climat mensuel, essences, architecture, prix de l'eau et du terrain différents).
- **Moteur de golf** : les scores résultent des coups simulés. Calibrage mesuré sur 9 trous : index 0 ≈
  +0,5 ; 10 ≈ +6 ; 20 ≈ +10 ; 30 ≈ +18 ; putts de 1 m ≈ 100 % rentrés, 6 m ≈ 1,75 putt. Trajectoires
  affichées, sons d'impact, animations distinctes drive/fer/approche/bunker/putt.
- **Vie du domaine** : clients en voiture, parking, accueil, practice (balles visibles), putting green,
  départs espacés, attente entre parties, bar en terrasse, boutique, brasserie ; satisfaction et avis
  calculés à la sortie ; greenkeepers sur tondeuses, ramasse-balles, réception, bar, jardiniers.
- **Gestion** : 12 types de bâtiments sur 1 à 3 niveaux (apparence modifiée), achat de terrain, créateur
  de parcours (10 surfaces, eau creusée automatiquement, terraformage, arbres, déplacement des départs,
  greens, doglegs et drapeaux, ajout de trous jusqu'à 36, tracé automatique), analyse par simulation
  (course rating, slope, index de difficulté, sécurité, conseils), 14 métiers avec marché de l'emploi,
  tarifs, marketing, emprunts, impôts, faillite, réputation sur 7 paliers, compétitions club → national
  jouées réellement sur le parcours avec spectateurs, classement en direct et simulation instantanée.
- **Sauvegardes** : automatique chaque jour de jeu et à la mise en arrière-plan, manuelle, plusieurs
  carrières, export/import, empreinte de contrôle + copie de secours, schéma versionné avec migrations.
- **PWA** : installable, 77 fichiers en cache, nouvelle partie jouable hors connexion (testé).

## Tests effectués
- 29 tests Vitest : génération sur 6 environnements × 3 graines, calibrage du golf, putting, cohérence des
  trajectoires, journée et mois simulés, sauvegarde IndexedDB, compétition, construction et peinture.
- Parcours de bout en bout dans Chromium sur l'adresse publiée, en bureau (1366×820) et en Pixel 7 :
  titre, nouvelle partie, les 11 panneaux, analyse, jour suivant, sauvegarde, rechargement et reprise —
  aucune erreur console.
- Manifeste, service worker et mode hors connexion vérifiés sur l'adresse publiée.
- **Non vérifié** : appareil Android 4 Go réel, iPhone/iPad réels (Safari), installation sur l'écran d'accueil
  par un humain. Le rendu des tests utilise un GPU logiciel ; les performances réelles restent à mesurer.

## Autoévaluation (/20)
| Critère | Note | Justification |
|---|---|---|
| Qualité graphique | 11 | Vraie 3D cohérente, végétation et architecture régionales, ombres ; texture de sol floue de près, modèles encore simples. |
| Ergonomie | 13 | Barre d'état complète, retour partout, tactile et clavier ; pas de tutoriel. |
| Profondeur du management | 12 | Prix, personnel, entretien, marketing, emprunts, compétitions ; hôtellerie et académie absentes. |
| Réalisme sportif | 15 | Coups physiques, IA tactique, scores calibrés par handicap, rating/slope mesurés. |
| Intelligence artificielle | 13 | Golfeurs et personnel autonomes ; foules simples, pas de collisions entre piétons. |
| Animations | 10 | Swings, marche, assis, travail ; mouvements rigides, pas de squelette. |
| Gestion économique | 12 | Grand livre complet et faillite possible ; équilibrage sur plusieurs saisons non testé. |
| Infrastructures | 11 | 12 bâtiments évolutifs ; hôtels, villas, spa, académie à venir. |
| Fluidité mobile | 9 (non mesurée) | Mode Économique prévu ; aucun test sur appareil réel. |
| Stabilité | 14 | 0 erreur console sur les parcours testés, sauvegardes protégées. |
| Immersion | 12 | Domaine vivant, météo, sons procéduraux, retransmission TV. |
| Durée de vie | 10 | Progression de réputation et compétitions ; contenu V0.4–V1.0 manquant. |

## Défauts connus et priorités
1. Texture du terrain floue au zoom maximal (1,5 m par texel en Équilibré) → texture par tuiles en V0.6.
2. Pas de voiturettes de location ni de circulation des véhicules entre eux (V0.3).
3. Pas de Web Worker : « Passer au lendemain » bloque l'écran environ 1 s.
4. Pas de collisions entre piétons ; les golfeurs marchent en ligne droite sur le parcours, A* sinon.
5. Le vent est appliqué de façon simplifiée à la trajectoire (dérive proportionnelle au temps de vol).
6. Équilibrage sur plusieurs saisons à affiner ; la Corrèze peut produire un trou très difficile.
7. Académie, hôtels, restaurant gastronomique détaillé, classements internationaux : V0.4–V0.5.
8. Six environnements sur les douze prévus.

## Mise à jour 0.1.x (consolidation)
- **Web Worker** : « Passer au lendemain » et « 7j » simulent en arrière-plan (une semaine ≈ 8 s), l'affichage reste fluide.
- **Tutoriel** de premier lancement en 7 étapes (relançable depuis Paramètres).
- **Rythme de jeu** : « ready golf », partenaires qui avancent pendant les coups ; 9 trous ≈ 1 h 25, attente sur le parcours
  passée de 71 min à 2 min en moyenne (elle faisait chuter satisfaction, réputation et fréquentation).
- **Sol net** : contours des bunkers, chemins, routes, greens, départs et fairways calculés dans le shader ; détail des matières de près.
- **Swing** : plan de swing incliné, rotation des hanches, transfert du poids, armé et relâché, tête stable, finish tenu.
- **Équilibrage** (carrière passive simulée mois par mois, Campagne française, aucune action du joueur) :

| Mois | Recettes | Charges | Visiteurs | Membres |
|---|---|---|---|---|
| mars | 22 234 € | 25 717 € | 808 | 52 |
| juin | 35 219 € | 29 135 € | 1 125 | 67 |
| août | 39 333 € | 30 031 € | 1 153 | 85 |
| novembre | 28 542 € | 25 686 € | 884 | 96 |
| décembre | 18 593 € | 25 934 € | 520 | 99 |
| janvier (impôt annuel inclus) | 20 449 € | 34 144 € | 601 | 103 |

  Sans aucune décision, le domaine dégage environ 35 000 € par an avant impôt : de quoi financer un investissement par
  saison ou deux. Une mauvaise gestion (sureffectif, constructions excessives, prix dissuasifs) mène toujours à la faillite.
  Simulation reproductible : `BALANCE_YEARS=1 BALANCE_OUT=bal.txt npx vitest run tests/long/balance.test.ts`.

## V0.3 « domaine vivant » (partielle)
- **Voiturettes de location** (garage à voiturettes) : une pour deux joueurs, conduites jusqu'au départ, trajets de balle en
  balle au-delà de 30 m, joueurs assis visibles, retour automatique au garage ; recettes « Voiturettes ».
- **Évitement** : les piétons s'écartent au lieu de se traverser ; les voitures font la queue derrière le véhicule qui les précède.
- **Agrandissement 9 → 18 → 27 → 36 trous** sans recommencer (Parcours › Créateur) : l'architecte étudie un tracé sur une
  couronne extérieure, chiffre les parcelles (y compris enclavées) et les travaux, puis trace les trous et les chemins.
  Vérifié sur les six environnements ; coût typique 500 000 à 700 000 €.
- **Parties de 9 ou 18 trous** au choix des clients, green fee 18 trous réglable, demande accrue pour un 18 trous.
- Tests : 37 (dont voiturettes, agrandissement par environnement, parties de 18 trous complètes).
- Reste pour la V0.3 : chemins de voiturettes respectés systématiquement, circulation des véhicules d'entretien entre eux,
  neige au sol plus détaillée, voiturettes de membres privées.
