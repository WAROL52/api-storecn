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
