# La Ménagerie Fantastique

Jeu de société web de 2 à 5 joueurs, en solo contre des IA ou à plusieurs sur le même écran.
Les collectionneurs publient des Édits qui fixent la valeur de cinq espèces de créatures,
et capturent celles qui vaudront le plus d'or.

HTML, CSS et JavaScript vanilla (modules ES) : aucun framework, aucun build, aucune dépendance.

## Jouer en local

Les modules ES exigent un serveur HTTP :

```bash
python3 -m http.server 8000
```

puis ouvrir http://localhost:8000.

## Tests

```bash
npm test
```

## Déploiement

`render.yaml` décrit un site statique Render (aucune commande de build, publication du dossier racine).
