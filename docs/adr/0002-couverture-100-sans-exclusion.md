# 0002 : couverture à 100 % sans exclusion de code écrit ici

Statut : acceptée (lot 2), amendée (lot 3) : une seule exclusion, `src/signals.ts`. Appliquée par `npm run couverture` et `npm run porte`.

## Contexte

Le paquet est petit et distribué comme code source. Une ligne non testée arrive chez le consommateur sans filet. Mesure à la date de l'ADR initiale, sur 45 tests (`node --test --experimental-test-coverage`) : 86,14 % des lignes, 80,60 % des branches, 82,52 % des fonctions.

## Décision

- 100 % des lignes, des branches et des fonctions de `src/*.ts`, hors tests, pour **le code écrit dans ce dépôt**.
- Aucune exclusion de fichier écrit ici. Un code inatteignable est supprimé en premier.
- Une seule exclusion : `src/signals.ts`, la copie vendorée du moteur signalcn (ADR 0001). Elle est identique octet par octet au fichier `registry/default/signals.ts` du tag `v1.0.1` (blob `9799c19de1bd4498cd9a9e68e0f1f5d1f136d419`). Sa couverture est celle du moteur, testée par signalcn. Elle n'est pas notre code.
- Aucun marqueur de couverture n'est posé dans le code. Un fichier qui ne peut pas atteindre 100 % est un signal de conception, pas une ligne à masquer.

## Pourquoi cette exclusion et pas une autre

Le moteur ne peut pas être couvert à 100 % depuis notre API : `createState` n'expose qu'une partie de ce que `signals.ts` offre (batch, computed, effets, options, crochets watched et unwatched). Poser des marqueurs dans la copie la fait diverger de la version épinglée et casse la règle de l'ADR 0001. L'exclusion est donc le moindre mal, et elle est nommée ici.

## Conséquences

- Chaque ligne de notre code a un test, ou n'existe pas.
- Le coût : des tests de chemins d'erreur, parfois lourds à écrire.
- Une mise à jour de `signals.ts` par la CLI reste sans effet sur la porte. Si une divergence apparaît, le blob ci-dessus ne correspond plus au tag, et il faut le corriger ici.

## Alternatives

- **Un seuil (80 % ou 90 %).** Rejeté : il laisse une zone non testée sans la nommer.
- **Marqueurs `c8 ignore` dans `signals.ts`.** Rejeté : 22 zones à masquer, et la copie diverge du tag (ADR 0001).
- **Exclure d'autres fichiers de notre code.** Rejeté : c'est la façon la plus simple de masquer la dette.
