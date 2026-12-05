# 0002 : couverture à 100 % sans exclusion

Statut : acceptée (lot 2). Appliquée par `npm run couverture` et `npm run porte` (lot 3).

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

## Marqueurs de couverture ignorée

Le mesureur est celui de Node (`--experimental-test-coverage`). Il n'honore pas `/* c8 ignore */` : il lit `/* node:coverage ignore next */` (une ligne) et `/* node:coverage disable */` … `/* node:coverage enable */` (un bloc). Ce sont les marqueurs posés. Chacun est précédé d'une ligne « Non couvert : ... » qui dit pourquoi.

Tous sont dans `src/signals.ts`, le seul fichier du paquet qui contient du code non atteignable depuis notre API (`createState`, `useSignalValue`). Chaque zone est inatteignable parce que le moteur vendoré offre plus que ce que nous exposons. Les tests de ce dépôt couvrent le reste.

- `src/signals.ts` ligne 52 : options de signal() : createState n'en passe aucune, les branches « options fourni » sont inatteignables.
- `src/signals.ts` ligne 138 : nœud déjà abonné : un abonnement crée son nœud une seule fois, il n'est jamais rattaché.
- `src/signals.ts` ligne 148 : crochet watched : createState ne le fournit pas.
- `src/signals.ts` ligne 158 : retrait sans abonné : un nœud n'est retiré que s'il est abonné.
- `src/signals.ts` ligne 166 : crochet unwatched : createState ne le fournit pas.
- `src/signals.ts` ligne 182 : toString, valueOf, toJSON : createState ne donne pas le signal, ces conversions ne sont jamais appelées.
- `src/signals.ts` ligne 446 : cible déjà pourvue d'une source : un abonnement lit une seule source.
- `src/signals.ts` ligne 499 : nœud abandonné d'une autre cible : un abonnement ne lit jamais la source d'un autre effet pendant son calcul.
- `src/signals.ts` ligne 508 : réinsertion d'un nœud retiré : un abonnement ne retire jamais de dépendance.
- `src/signals.ts` ligne 555 : dépendance abandonnée au nettoyage : un abonnement relit toujours la même source.
- `src/signals.ts` ligne 594 : snapshot de batch : n'existe que dans batch(), non exposé par createState.
- `src/signals.ts` ligne 627 : réconciliation de batch : aucun snapshot n'existe sans batch().
- `src/signals.ts` ligne 741 : source Computed : un abonnement n'a qu'une source écrite directement, et n'est notifié qu'après un changement de version.
- `src/signals.ts` ligne 766 : nettoyage d'un effet : subscribe ne rend jamais de fonction de nettoyage.
- `src/signals.ts` ligne 835 : capture des effets d'un modèle : createModel n'est pas exposé par createState.
- `src/signals.ts` ligne 847 : effet disposé ou sans fonction rappelé : le drainage les saute avant l'appel.
- `src/signals.ts` ligne 853 : valeur de retour fonction : le rappel de subscribe ne rend rien, seul effect() peut rendre un nettoyage.
- `src/signals.ts` ligne 868 : effet relancé pendant son propre passage : le drainage ne traite jamais un effet en cours.
- `src/signals.ts` ligne 891 : fermeture désordonnée : chaque _start est fermé dans un finally, dans l'ordre.
- `src/signals.ts` ligne 937 : Effect.dispose : subscribe rend le dispositeur d'effect(), qui appelle _dispose et jamais cette méthode.
- `src/signals.ts` ligne 1006 : batch() : createState ne l'expose pas, aucune portée utilisateur n'est ouverte.
- `src/signals.ts` ligne 1076 : Computed, computed, action, createModel : hors de l'API de createState, aucun calcul dérivé n'est créé.

Le bloc de la ligne 555 va jusqu'à la fin du `else`, qui est couvert. Un marqueur qui s'arrête avant le `else` laisse la branche abandonnée comptée comme non couverte ; on ne l'a donc pas fait.

Une mise à jour de `signals.ts` par la CLI efface ces marqueurs (ADR 0001) : la porte échoue alors, et il faut les reposer.

## Alternatives

- **Un seuil (80 % ou 90 %).** Rejeté : il laisse une zone non testée sans la nommer.
- **Exclure des fichiers.** Rejeté : c'est la façon la plus simple de masquer la dette. Le moteur vendoré reste le seul cas où l'exclusion serait tentante, voir point ouvert.
- **Marqueurs `c8 ignore` par défaut.** Rejeté : chaque marqueur est une exception qui n'a pas de raison écrite.

## Point ouvert (tranché au lot 3)

`src/signals.ts` est une copie vendorée de 1327 lignes (ADR 0001). Mesurée avant le lot 3 : 78,75 % des lignes et 60,71 % des branches. Le choix est fait : les parties que notre API n'atteint pas sont marquées et listées ci-dessus, le reste est testé par l'API (`createState`, `useSignalValue`). Aucune exclusion de fichier.
