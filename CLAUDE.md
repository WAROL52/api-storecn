# CLAUDE.md

## Travailler dans un worktree

Chaque agent a ses propres modifications : ne travaillez jamais directement dans le checkout principal.

- Avant toute modification, créez un worktree dédié depuis `develop` :
  `git worktree add .claude/worktrees/<sujet> -b <branche> develop`
- Faites toutes les modifications, tests et commits dans ce worktree.
- Ne modifiez pas le checkout principal, ni le worktree d'un autre agent.
- Un worktree a son propre `node_modules` : lancez `pnpm install` dedans avant de tester.
- Ne supprimez pas `.claude/worktrees/` : d'autres agents peuvent y travailler.

## Commandes

- Le gestionnaire de paquets est **pnpm**. N'utilisez pas npm (pas de `package-lock.json`).
- `pnpm install` : installer les dépendances (`--frozen-lockfile` en CI).
- `pnpm run porte` : typecheck, biome, tests et couverture. À lancer avant tout commit.
- `pnpm run documentation` : vérifie la base de la doc et compile les exemples titrés.

## Règles du dépôt

- Couverture à 100 % des lignes, branches et fonctions, sauf `src/signals.ts` (copie vendorée, voir ADR 0002).
- Le cœur ne dépend d'aucun paquet oRPC à l'exécution ; seul `src/orpc.ts` connaît oRPC (SPEC §2).
- Vocabulaire : `GLOSSARY.md`. Décisions d'architecture : `docs/adr/`.
- Les messages d'erreur du paquet sont en anglais.

## Documentation

- Tout changement de comportement met à jour la documentation dans le même commit ou la même demande.
- La doc doit rester claire : une phrase par idée, des exemples courts sur les usages principaux (une commande ou un appel suffit), et aucun exemple obsolète.
- L'intégrateur vérifie ce point à chaque demande de merge ; une demande qui change un comportement sans doc est refusée.
- Vérification : `pnpm run docs:check` et `pnpm run docs:build`.

## Équipe worktree-team

Quand plusieurs agents travaillent en parallèle, on suit le flux de l'équipe (skill `worktree-team`) :

- La base d'intégration est `warol52/base`. Elle appartient à l'intégrateur : on la lit, on la rejoint par `team sync`, on n'y écrit jamais.
- Les worktrees des agents sont créés par `team spawn` (par exemple `.claude/worktrees/<sujet>`). Ne les créez pas à la main.
- On ne travaille jamais dans le checkout principal, ni dans le worktree d'un autre agent.
- Pour livrer, on soumet à l'intégrateur avec `team submit`. L'option `--checks` est obligatoire : elle liste les commandes lancées et leur résultat. Une soumission sans preuve est refusée.
- Exemple :
  ```bash
  team sync
  team submit "feat: exemple de résumé" --checks "pnpm run check → 0 ; pnpm run docs:check → 0"
  team wait
  ```
- Avant chaque soumission, `team sync` fusionne `warol52/base` dans la branche de l'agent ; les conflits se règlent dans le worktree de l'agent.
