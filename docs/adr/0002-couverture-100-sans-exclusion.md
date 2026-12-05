# 0002 : couverture à 100 % sans exclusion

Statut : acceptée (lot 2). La porte qui l'applique arrive au lot 3.

## Contexte

Le paquet est petit et distribué comme code source. Une ligne non testée arrive chez le consommateur sans filet. Mesure à la date de cette ADR, sur 45 tests (`node --test --experimental-test-coverage`) : 86,14 % des lignes, 80,60 % des branches, 82,52 % des fonctions.

## Décision

- 100 % des lignes, des branches et des fonctions de `src/*.ts`, hors tests.
- Aucune exclusion de fichier.
- Un code inatteignable est supprimé en premier.
- Si la suppression n'est pas possible, un marqueur `c8 ignore` est posé avec une justification sur place, et la ligne est ajoutée à la liste ci-dessous.

## Conséquences

- Chaque ligne du paquet a un test, ou n'existe pas.
- Le coût : des tests de chemins d'erreur, parfois lourds à écrire.
- Le marqueur est la seule sortie, et il se voit dans cette ADR.

## Marqueurs `c8 ignore`

Aucun pour l'instant.

## Alternatives

- **Un seuil (80 % ou 90 %).** Rejeté : il laisse une zone non testée sans la nommer.
- **Exclure des fichiers.** Rejeté : c'est la façon la plus simple de masquer la dette. Le moteur vendoré reste le seul cas où l'exclusion serait tentante, voir point ouvert.
- **Marqueurs `c8 ignore` par défaut.** Rejeté : chaque marqueur est une exception qui n'a pas de raison écrite.

## Point ouvert

`src/signals.ts` est une copie vendorée de 1327 lignes (ADR 0001). Les tests de ce dépôt la couvrent à 78,75 % des lignes et 60,71 % des branches. Ses parties non couvertes (par exemple les lignes 1045 à 1120 et 1289 à 1327) ne peuvent pas être supprimées à la main. Appliquée à la lettre, la règle impose de tester ce code ou de le marquer. Ce choix reste à faire avant le lot 3.
