# La Ménagerie Fantastique

Jeu de société web (2 à 5 joueurs) : des collectionneurs publient des « Édits de la Guilde des Mages »
qui fixent la valeur de cinq espèces de créatures, et capturent les créatures qui vaudront le plus d'or.
Interface en français.

## Contraintes techniques

- HTML + CSS + JavaScript vanilla en modules ES. **Aucun framework, aucun build, aucune dépendance.**
- Les modules ES exigent un serveur HTTP (pas d'ouverture directe du fichier).
- Responsive PC et tablette. Si une image manque, un SVG de secours est affiché.

## Lancer

```bash
python3 -m http.server 8000     # puis http://localhost:8000
node --test tests/game.test.js  # tests des règles (ou npm test)
```

## Structure

| Fichier | Rôle |
|---|---|
| `index.html` | Tous les écrans : accueil, jeu, superpositions (règles, « Passe le grimoire », fin de manche, final, quitter) |
| `css/style.css` | Direction artistique (palette en variables `:root`), cartes, jetons, animations, responsive |
| `js/config.js` | Thème : noms, couleurs, icônes, chemins d'images, point focal des jetons, noms d'IA, délais, SVG de secours |
| `js/game.js` | Moteur **pur** (aucun accès au DOM). Chaque action renvoie un nouvel état ; hasard à graine (mulberry32) |
| `js/ai.js` | `chooseCard(view)`, `chooseCreature(view)`, `generateAiNames()` |
| `js/ui.js` | Rendu, animations (vol de carte, jetons, particules, confettis), écran d'accueil, superpositions |
| `js/audio.js` | Sons Web Audio (carte posée, carte piochée, pièce, carillon, fanfare), muet mémorisé dans `localStorage` |
| `js/main.js` | Point d'entrée : configuration des places, boucle des tours humains/IA, écrans de transition |
| `tests/game.test.js` | `node:test` : règles, variante pioche, 200 parties IA contre IA par nombre de joueurs (+ 50 dans l'autre variante) |
| `assets/` | `dragon.png`, `griffon.png`, `licorne.png`, `kraken.png`, `phenix.png`, `dos-carte.png`, `plateau.png` (copies renommées des originaux de `assets/images/`) |

## Règles

- Matériel : 30 créatures (6 par espèce) dans la Ménagerie ; 30 cartes Édit (valeurs 0 à 5 pour chaque espèce).
- Espèces (ids) : `dragon`, `griffon`, `licorne`, `kraken`, `phenix`.
- Nombre de manches choisi dans le menu (1 à 10, **3 par défaut** dans l'interface ; le moteur prend le nombre de
  joueurs si on ne précise rien) ; le premier joueur de la manche `r` est le joueur `r % n`.
- Début de manche : créatures remises dans la Ménagerie, piles vidées, distribution :
  - **variante pioche** (`state.variant.drawPile`) : 5 cartes chacun (`DRAW_HAND`), le reste forme une pioche
    face cachée (20 à 2, 15 à 3, 10 à 4, 5 à 5), rien n'est écarté. **Par défaut à 2 et 3 joueurs**
    (`defaultDrawPile(n)`), car la distribution complète permet de déduire la main adverse ; activable à 4-5.
  - **classique** (`DEAL`) : 2 → 15 cartes, 3 → 10, 4 → 7 (2 écartées face cachée), 5 → 6. Défaut à 4-5.
- Tour : poser obligatoirement une carte sur la pile de son espèce (la carte du dessus donne la valeur),
  puis prendre une créature dans la Ménagerie (rien si elle est vide), puis piocher 1 carte si la pioche
  n'est pas vide (même si la Ménagerie était vide). Pioche vide : on continue avec les cartes en main.
- La 6e carte d'une espèce termine la manche immédiatement, sans prise de créature ni pioche.
- Décompte : chaque créature vaut la carte au sommet de sa pile ; une espèce sans carte vaut 0.
  Les scores se cumulent ; le plus haut total devient « Grand Maître de la Ménagerie » (égalité = titre partagé).
- Conséquence mathématique : au plus 25 cartes sont posées avant qu'une pile atteigne 6, donc au plus
  25 captures — la Ménagerie ne se vide jamais avec le matériel standard (cas géré et testé quand même).

## Moteur (`game.js`)

- `createGame(players, { seed, drawPile, rounds })` → état en phase `play` de la manche 0 ; `drawPile` absent = défaut selon le nombre de joueurs ; `rounds` absent = nombre de joueurs (`MIN_ROUNDS`–`MAX_ROUNDS` : 1–10). `players` : `[{ name, type: 'human' | 'ai' }]`.
- Phases : `play` → `take` → `play`… ; `roundEnd` (appeler `nextRound`) ; `gameOver`.
- Actions : `playCard(state, cardId)`, `takeCreature(state, species)`, `nextRound(state)` ; lèvent une erreur si l'action est illégale.
- La pioche est faite automatiquement en fin de tour (`endTurn`), dans `takeCreature` ou dans `playCard` si la Ménagerie est vide.
- `state.log` : événements `roundStart`, `play`, `take`, `draw` (`{ player, left }`, **sans la carte** : le journal est public), `roundEnd`, `gameOver`.
- `state.roundResults` : détail du décompte par joueur et par espèce.
- `playerView(state, i)` : seule information donnée à l'IA (sa main, les piles, la Ménagerie, les créatures et le nombre
  de cartes de chacun, `drawCount`). Jamais le contenu de la pioche, des cartes écartées ni des mains adverses ;
  un test vérifie que l'IA décide pareil quand ce contenu caché est permuté.

## IA (`ai.js`)

Sans triche (ne voit que `playerView`). Carte haute là où elle a l'avantage en créatures, carte basse là où les
adversaires dominent ; bonus pour la créature qu'elle pourra prendre ensuite ; garde ses grosses cartes quand
la pile est courte ; évite d'amener une pile à 5/6 si cela profite aux autres ; ne pose la 6e carte que si la
fin de manche la met en tête. Créature choisie selon valeur actuelle + cartes plus hautes en main pour l'espèce
+ un léger bonus pour les Édits plus hauts encore invisibles (déduits des piles et de sa main seulement).
Délai `TIMING.aiDelay` (1 s) entre ses actions.

## Interface

- Accueil : nombre de participants (2-5), nombre de manches (sélecteur − / +, 3 par défaut), modes prédéfinis (Solo, Hot-seat, Sur mesure) ; chaque place est
  Humain ou IA, noms modifiables (nom fantasy généré pour les IA). Interrupteur « Variante pioche » : suit le
  nombre de joueurs (actif à 2-3) tant que l'utilisateur n'y a pas touché ; « Rejouer » garde la variante.
- Plateau : la pioche est affichée à droite des piles avec le nombre de cartes restantes (masquée hors variante).
  En fin de tour, la carte piochée vole de la pioche vers la main (retournée si la main est visible, sinon
  face cachée vers le panneau du joueur) — `revealDraw` dans main.js, `animateDraw` dans ui.js.
- Hot-seat : si au moins 2 humains, écran « Passe le grimoire à X » avant chaque tour humain ; les mains sont
  cachées pendant les tours des IA. Avec un seul humain, sa main reste visible.
- Bouton « ⌂ Menu » en haut à droite : retour au menu de lancement (confirmation si une partie est en cours).
  L'écran final propose « Rejouer » (mêmes joueurs, même variante, même nombre de manches) et « Retour au menu ».
- Tableaux de fin de manche et final : un clic en dehors de la carte (ou Échap) les masque pour revoir le plateau ;
  un bouton « Revoir les scores » (`#btn-results-peek`, `initResultsPeek` dans ui.js) les rouvre.
- Main du joueur : clic sur une carte (publie l'Édit), puis clic sur une espèce de la Ménagerie.
- Les animations attendent leur fin avec un délai de garde (`fly()` dans ui.js), pour qu'un onglet en
  arrière-plan ne bloque jamais la partie.

## Direction artistique

Polices Google Fonts : Cinzel Decorative (titres), Cinzel (valeurs, noms), IM Fell English (texte).
Palette : cuir `#2b1d14`, parchemin `#f1e4c3`, or `#c9a227` + couleur de chaque espèce ; ni blanc ni noir purs.
Cartes 2.5:3.5, double bordure dorée, médaillon de valeur en haut à gauche. Jetons ronds recadrés sur la tête
via `focus` / `zoom` dans `config.js`.
