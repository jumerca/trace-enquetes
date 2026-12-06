# Journal des modifications

## 0.5.0 — Grand pas graphique sur tout le jeu (6 décembre 2026)

- **Ciel vivant** derrière les vues : dégradé selon l'heure (aube orangée, jour, crépuscule, nuit),
  grisé par le mauvais temps, étoiles scintillantes par nuit claire. L'assombrissement nocturne ne
  touche plus que le sol de la scène ; vignettage léger. Ciel et vignettage passent par le navigateur
  (CSS), sans coût de rendu WebGL.
- **Météo** : éclaboussures de pluie au sol, éclairs qui décroissent (parfois doubles).
- **Ville en maquette** : tranche de terrain sous la carte (strates de sol et de roche, rivière et
  routes coupées net), ombre portée ; **ombres de nuages** qui dérivent selon la couverture nuageuse ;
  **train régional** sur la voie ferrée (livrée selon l'époque) ; **bateaux** sur la rivière ; **phares**
  des voitures la nuit et gyrophares des véhicules de police ; **plaques de quartier** émaillées,
  lisibles à tous les zooms ; détails de sol masqués en vue d'ensemble (niveau de détail).
- **Commissariat** : sols texturés (joints de carrelage, lames de parquet décalées, moquette, lino
  moucheté, joints du béton), **occlusion ambiante** au pied des murs, **ombres des meubles**, **taches de
  soleil** devant les fenêtres qui tournent avec l'heure, lambris teinté selon la pièce, cimaise,
  plinthes et corniche, stores vénitiens (selon la décennie) et appuis de fenêtre ; halos doux des
  plafonniers et réverbères ; **abords** : enseigne lumineuse « POLICE » (« Commissariat » avant 1995,
  « Hôtel de police » ensuite), **drapeau tricolore qui ondule** (plus fort par vent de pluie ou
  d'orage), arceaux à vélos, banc, poubelle, voitures de particuliers garées (modèles de l'époque),
  passage piéton ; terrain en maquette.
- **Personnages** : modelé (lumière venant de la gauche, ombre propre, contre-jour), reflets dans les
  cheveux et les yeux, sourcils, joues ; portraits éclairés d'un halo.
- **Écran titre** : ville de nuit animée sous la pluie (trois plans d'immeubles, fenêtres qui
  s'allument et s'éteignent, lune, nuages, réverbères, voiture de police aux gyrophares bleu et rouge,
  reflets sur la chaussée mouillée) ; logo corrigé (le titre en arc était coupé) ; menu sur verre dépoli.
- **Interface** : jeu de **27 icônes vectorielles** (menu, barre du haut, météo dont la lune la nuit) à
  la place des émojis ; barre du haut et menu en dégradé, vitesse active lumineuse, pastille de
  notifications animée ; panneaux en **papier de dossier** (grain, onglet ocre, entrée animée), cartes
  avec profondeur, tableaux, barres et statistiques en relief ; graphiques à aire dégradée ;
  notifications bordées selon leur gravité ; barres de défilement assorties.
- **Tableau d'enquête** en liège dans un cadre en bois, fiches légèrement de travers, punaises en relief.
- **Entretiens** : scène de face-à-face en salle d'audition (enquêteur et personne entendue, table,
  dossier, gobelet, enregistreur en garde à vue ; la personne tendue tremble).
- **Revue de presse** en coupures de journaux (titre du média, double filet, colonne justifiée, ton).
- **Correctif** : le texte des boutons clairs était invisible sur l'écran titre (couleur héritée).

## 0.4.0 — Prise en main, époques des personnages, son, partenaires, ville vivante (26 novembre 2026)

- **Tutoriel de prise en main** en 16 étapes (proposé à la création de carrière) : chaque étape
  met en évidence le bouton ou le menu concerné et se valide d'elle-même quand l'action est faite ;
  fiche repliable, placée à l'opposé de l'élément à toucher. Nouveau menu **❓ Guide** (règles,
  commandes, relance du tutoriel).
- **Personnages selon l'époque** : coiffures (cheveux longs et favoris des années 1970, permanentes
  et nuques longues des années 1980, raie au milieu des années 1990, dégradés et chignons ensuite),
  vêtements (cols pelle à tarte et pattes d'éléphant, épaulettes, coupes amples, cols roulés, coupes
  ajustées, sweats à capuche et doudounes), couleurs de chaque décennie, lunettes, moustaches et barbes,
  baladeur, téléphone (combiné, portable à clapet, smartphone), écouteurs sans fil ; uniformes
  (képi, casquette, gilet tactique « POLICE », caméra-piéton). Portraits et figurants suivent l'année.
- **Son** (synthétisé, sans fichier) : musique d'ambiance générative dont l'instrumentation suit la
  décennie (piano électrique et basse marchante, synthétiseurs, rythmique trip-hop, nappes) et dont le
  tempo monte avec les affaires urgentes ; ambiances (frappe à la machine ou au clavier selon
  l'époque, circulation, klaxons, oiseaux) ; effets : sonnerie de téléphone d'époque à chaque nouveau
  dossier, sirène deux-tons pour l'urgence, coup de tampon pour les décisions, carillon, réussite et
  échec. Réglages dans Options.
- **Enquêtes plus variées** : six variantes de déroulement qui changent la structure d'une affaire
  (faux alibi fourni par un proche à faire craquer, auteur en fuite à localiser, piste montée de
  toutes pièces contre un innocent, faux aveux d'une personne vulnérable à démonter, traces fragiles
  qui se dégradent si l'analyse tarde, témoins qui deviennent introuvables mais images ou registres à
  requérir). **Séries** : un auteur non arrêté peut récidiver, avec le même mode opératoire et un
  élément qui renvoie au dossier précédent.
- **Partenaires incarnés** : médecin légiste, gendarmerie, maire, direction de l'hôpital, services
  sociaux, correspondant des banques et opérateurs. Chacun a un nom, un portrait, une relation et des
  répliques. Ils vous sollicitent (sécuriser une fête, prêter un enquêteur, assister à une autopsie,
  régler des actes impayés, signaler une personne vulnérable…) et attendent une réponse ; vous pouvez
  leur demander un appui sur une affaire (examens prioritaires, opération conjointe, images et
  registres, accès aux admissions, réquisitions accélérées, participation aux travaux). Appuis aussi
  disponibles depuis le dossier.
- **Ville vivante** : feux tricolores aux carrefours urbains (onde verte, arrêt au rouge et à l'orange,
  piétons qui attendent leur tour) ; les **personnes liées aux affaires** sont suivies une à une sur la
  carte (domicile, travail, sorties du soir, absentes en garde à vue), avec leur nom ; les toucher
  ouvre le dossier.
- **Construction libre** : pièces en L (quatre orientations), déplacement d'une pièce avec son
  mobilier (y compris vers un autre étage), rotation et retrait des meubles, **démolition remboursée**
  (60 % de la construction, 90 % si les travaux n'étaient pas finis, 50 % du mobilier) ; contrôle que
  plus aucune pièce ne se retrouve sans accès.
- **Sommet de carrière** : aux deux derniers échelons, pilotage national — répartition de l'effort
  entre cinq priorités (qui change les affaires remontées et la vitesse des enquêtes), crises
  nationales, demandes du cabinet ministériel (fictif), réformes datées (fichier commun, pôles
  financiers, police de proximité, indicateurs chiffrés, réforme de la garde à vue, office cyber),
  nominations, arbitrages budgétaires ; confiance du ministère ; 25 % de l'évaluation annuelle.
- **Équilibrage sur Saint-Clair 1995** : fréquence des demandes des partenaires, séries et variantes
  ajustées pour éviter l'engorgement ; l'adjoint présente au parquet les petits dossiers enlisés quand
  le service est débordé et ménage l'équipe fatiguée ; pénalité des irrégularités rapportée au volume
  traité ; réputation qui progresse moins vite.

## 0.3.0 — Commissariat agrandissable, époques, réseau d'antennes (26 novembre 2026)

- **Site agrandissable** : achat de terrain vers l'est et le sud (jusqu'à 40 × 32 cases par étage),
  surélévation, allée du garage préservée.
- **9 nouvelles pièces** (30 au total), chacune avec un effet : cellules de garde à vue (sans
  cellule, une audition prend 60 % de temps en plus), cantine (forte récupération), armurerie
  (−40 % d'irrégularités en perquisition), salle de sport et stand de tir (progression de
  l'endurance, du stress, de la discipline), infirmerie (auditions +15 %), identité judiciaire
  (empreintes et photographies plus rapides), salle de presse (communiqués plus efficaces), salle
  des interceptions (réquisitions +30 %). Certaines pièces n'existent qu'à partir de leur époque.
- **Mobilier** : une trentaine de nouveaux éléments (barreaux de cellule, self et cuisine, armoires
  fortes, appareils de sport, lit d'examen, toise, appareil photo à flash, pupitre, postes
  d'interception, cibles, fontaine, distributeur, horloge animée, extincteur, panneau d'affichage,
  carte, drapeau, imprimante, télécopieur…) ; décor ajoutable dans toutes les pièces.
- **Bureaux selon la décennie** : machine à écrire, téléphone à cadran, terminal télématique, écran
  cathodique, téléphone sans fil, écran plat, second écran, ordinateur portable, smartphone.
- **Véhicules selon l'époque** : proportions, pare-chocs chromés, phares, bandeau LED des électriques ;
  livrées de police fictives successives (bleu nuit à dôme, bandeau bleu, bleu et orange, bleu et
  rouge, damier haute visibilité) ; le parc civil mêle modèles récents et anciens aux couleurs de
  leur temps. Les véhicules vieillissent et sont remplacés par le modèle de l'époque.
- **14 technologies** datées (télex, radios portatives, télématique, micro-informatique, fichier des
  empreintes, téléphonie mobile, fichier génétique, procédure en réseau, vidéoprotection,
  géolocalisation, plateforme numérique, terminaux mobiles, analyse de données, flotte électrique),
  qui accélèrent durablement certaines tâches.
- **Réseau d'antennes** dès la brigade départementale (2 à 5 antennes) : chef, effectifs, qualité,
  moral, stock de dossiers ; dotations, priorités, inspections, détachement et rappel d'agents,
  remplacement du chef ; dossiers sensibles remontés au siège ; 30 % de l'évaluation annuelle.
- **Retour dans une ville déjà dirigée** : la brigade quittée est archivée sur l'appareil et retrouvée
  à votre retour (équipe vieillie et plus expérimentée, retraites, véhicules renouvelés).
- **Effectifs proportionnés au volume d'affaires** (environ six enquêteurs par unité de charge, avec
  techniciens, agents et véhicules) : à la création d'une partie en grande ville ou en métropole, et
  après une mutation ou un retour. Avertissement si les bureaux manquent.
- **Coûts selon l'époque et la taille du service** (technologies, véhicules) ; **programme national**
  de renouvellement des véhicules de plus de 14 ans ; conseil de remplacement à 10 ans.
- **Fluidité** : adaptation automatique (résolution réduite puis mode minimal si l'appareil saccade)
  et compteur d'images par seconde affichable (Options).

## 0.2.0 — 40 modèles d'affaires et progression de carrière (25 novembre 2026)

- **40 modèles d'affaires** (14 → 40), couvrant les 15 types du cahier des charges :
  cambriolages (pavillon, appartement, commerce de nuit), vols (commerce, à la tire, chantier,
  exploitation agricole, hôtel), escroqueries (aînés, faux placement, fausse location saisonnière,
  fausses factures de garage), fraudes documentaires (état civil, certificats de formation,
  testament), trafic d'œuvres (substitution, objets d'église, faussaire), sabotages (usine,
  matériel de spectacle, accident de site — défaillance ou malveillance), extorsions (commerce,
  chantage d'élu, racket d'entreprise), affaires financières (abus de biens, association,
  subventions), vols de véhicules (voiture, utilitaire, collection, fausse déclaration à l'assurance),
  affaires numériques (usurpation, intrusion, petites annonces, selon l'époque), disparitions
  (inquiétante, randonneur), décès suspect, mort violente (non graphique), fausse déclaration,
  dossier ancien. Chacun avec variations de personnes, lieux, horaires, auteur et fausses pistes.
- **Progression de carrière** en six échelons : brigade de sûreté, service de police judiciaire,
  brigade départementale, unité régionale, direction spécialisée, coordination nationale fictive.
  Propositions d'avancement chaque 1er janvier selon l'ancienneté dans le poste, les évaluations,
  la réputation, le moral des équipes et le respect des procédures ; acceptation sur place (ressort
  élargi, moyens relevés, renforts) ou **mutation dans une ville plus grande** (nouvelle brigade,
  même commandant, même date, même carrière) ; refus possible. Grades sur une échelle unique.
- Retraite du commandant à 65 ans, bilan de carrière ; partie poursuivable à titre honoraire.
- Annonce des changements d'époque (techniques de laboratoire, communications) au fil des décennies.
- Nouvel écran « Carrière » : poste, critères d'avancement avec jauges, propositions, échelons,
  parcours, évaluations, évolution des techniques par décennie.
- Corrections trouvées par la simulation d'une carrière complète : boucle de l'IA déléguée qui
  réécrivait son rapport, demandes de presse jamais purgées et journaux non plafonnés (la sauvegarde
  grossissait sans limite), volume d'affaires compté deux fois dans les grandes villes, nouvelle
  structure sous-dotée après une mutation.
- Sauvegardes : format v2, migration automatique des parties v1.

## 0.1.1 — Qualité graphique de la carte et ergonomie (25 novembre 2026)

- **Carte entièrement redessinée** : sol continu sans effet « damier » (variations douces, touffes
  d'herbe, sillons des champs, fleurs au printemps), forêts et champs en masses naturelles, berges,
  eau animée, ponts avec garde-corps, voie ferrée (ballast, traverses, rails), chaussées avec
  bordures, marquage central et passages piétons aux carrefours, réverbères.
- **Bâtiments détaillés** selon le quartier : toits à deux ou quatre pans, ardoise, tuile, zinc,
  toits-terrasses avec édicules, sheds industriels, cheminées, lucarnes, fenêtres encadrées, vitrines
  avec auvents colorés, portes, ombres portées ; clocher, drapeau et enseigne du commissariat ;
  îlots bâtis denses avec trottoirs libres le long des rues.
- **Véhicules en volume** dans les quatre directions (phares à l'avant, feux rouges à l'arrière,
  gyrophare, livrée, cabine vitrée), textures haute définition avec mipmaps (nettes au zoom comme
  au dézoom, plus de pixellisation).
- **Circulation crédible** : conduite à droite sur une voie décalée, virages lissés, distances de
  sécurité, apparition et disparition en fondu, véhicules de police garés gyrophare allumé sur les lieux.
- **Piétons** sur les trottoirs le long des façades, traversée aux passages, trajets entre lieux,
  densité selon l'heure et la météo, orientation correcte.
- **Ergonomie** : plus aucun défilement horizontal ; menu latéral qui tient sans défilement sur
  ordinateur ; sur mobile, barre de 5 boutons et grille « ☰ Menu » de toutes les rubriques ; HUD sur
  deux lignes ; tableaux affichés en fiches sur petit écran ; onglets en liste déroulante et étapes
  résumées dans les dossiers ; tableau d'enquête zoomable et déplaçable au doigt ; fenêtres
  d'entretien toujours au premier plan ; panneaux qui ne recouvrent plus le menu sur tablette ;
  page verrouillée (aucun défilement parasite du navigateur).
- Contrôle automatique de l'ergonomie ajouté au parcours e2e (ordinateur, mobile, petit mobile 360 px,
  tablette) : aucun débordement horizontal, menu sans défilement.

## 0.1.0 — V0.1 jouable (25 novembre 2026)

Première tranche verticale jouable de *Brigade criminelle Tycoon — Sous haute tension*.

- Logo original, écran titre, création de carrière (identité, portrait, expérience, formation,
  spécialité, style de management, réputation), six époques (1975 → 2025), cinq tailles de ville,
  scénario de référence « Saint-Clair 1995 » et partie libre, trois niveaux d'assistance.
- Moteur de simulation indépendant du rendu, pas de 10 minutes, graine reproductible.
- Commissariat isométrique sur deux étages (troisième constructible) : 16 pièces initiales, mobilier
  détaillé, équipements animés, murs en coupe, portes, escalier, navigation A*, véhicules qui
  sortent du garage, visiteurs, éclairage nocturne, saisons et météo.
- Construction : 21 types de pièces avec effets fonctionnels, collisions, porte automatique,
  durée de travaux ; ajout de mobilier sans bloquer la circulation ; surélévation.
- Carte isométrique de Saint-Clair (48 × 48 cases, 14 quartiers, 55 lieux avec horaires),
  circulation automobile, piétons, véhicules de police en mission, marqueurs d'affaires.
- Personnel : 12 personnes au départ, 18 compétences sur 20, personnalité, fatigue, moral,
  relations, grilles indiciaires, carrières détaillées, demandes (avancement, mutation, formation),
  retraites, vivier de recrutement (sorties d'école, mutations, spécialistes), formations.
- Planning : équipes de jour, de nuit, d'après-midi, repos, astreintes, congés, arrêts maladie.
- Unités spécialisées créées, réorganisées, avec responsable et domaine.
- Générateur d'affaires : 14 modèles procéduraux (dont décès suspect naturel ou non, disparition
  volontaire, hospitalisée ou séquestration, fausse déclaration, dossier ancien) + grande affaire
  « Les ombres de Saint-Clair » en quatre dossiers (trois liés, une coïncidence).
- Cycle d'enquête en 14 étapes, actions, autorisations judiciaires, laboratoire avec file d'attente,
  traçabilité des scellés, IA des enquêteurs (propositions, décisions, renforts, abandon d'hypothèse).
- Entretiens supervisés (7 approches, droits, avocat, droit au silence), tableau d'enquête
  interactif, transmission au parquet, compléments d'enquête, jugements, réouvertures.
- Budget public par poste, masse salariale séparée, demandes de moyens ; médias fictifs autonomes et
  communication institutionnelle ; événements dynamiques ; statistiques et évaluations annuelles.
- Sauvegardes IndexedDB (automatique + 3 emplacements), export/import ; PWA installable hors ligne.
- 30 tests automatisés, parcours navigateur de bout en bout (bureau et mobile).
