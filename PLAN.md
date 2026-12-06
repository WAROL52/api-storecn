# PLAN — api-storecn 1.0.0

> Mémoire du projet. Mis à jour à chaque lot. Si le contexte se perd, on repart d'ici.

## Décisions validées

- Dépôt public `WAROL52/api-storecn`, licence MIT.
- Branches : `main` (versions stables, branche par défaut), `develop` (intégration).
- Chaque tâche part de `develop` dans sa branche et arrive par PR. Fusion en rebase seulement. Aucun push direct sur `main` ou `develop`.
- Version stable `1.0.0`, publiée par le tag `v1.0.0`. Le tag `v*` déclenche le déploiement de la doc sur GitHub Pages.
- Périmètre 1.0 : SPEC §18 étapes 1 à 6, et points 7, A, B de SPEC §17. L'étape 7 (migration HIVELAB) est hors de ce dépôt.
- Dépendance registry : `WAROL52/signalcn/signals`, épinglée sur le tag `v1.0.1`.
- Couverture : 100 % lignes, branches et fonctions sur `src/*.ts` hors tests. Code inatteignable : supprimé d'abord, sinon marqueur `c8 ignore` justifié et listé dans l'ADR 0002.
- Contrôle (`npm run check`) : typecheck, biome, tests, couverture, build du registry, build de la doc, liens publiés.
- Documentation : VitePress, français. Guide pas à pas pour débutant, et référence de l'API.
- Skill IA : `skills/api-storecn/SKILL.md`, usage seulement, installable par `npx skills add WAROL52/api-storecn`.
- CI : Node 24. `engines` reste `>=22.18`.
- ADR dans `docs/adr/`, créées à la demande. Glossaire dans `GLOSSARY.md`.

## Lots

| # | Lot | Dépend de | État |
|---|-----|-----------|------|
| 1 | Dépôt GitHub, `main` et `develop`, protections | — | fait (protections sans checks requis) |
| 1b | `PLAN.md`, `GLOSSARY.md`, squelette `docs/adr/` | 1 | fait, PR #1 |
| 2 | Cœur : SPEC §18 étapes 1 à 6, §17 points 7, A, B. ADR 0001 et 0002 | 1b | fait, PR #2 |
| 3 | Couverture 100 % et `npm run check`. CI `ci.yml`. Checks requis dans le ruleset | 2 | fait, PR #5 |
| 4 | Registry : épingle `signalcn/signals` `v1.0.1`, test d'installation depuis un projet vide | 2 | fait, PR #3 |
| 5 | Documentation : guide débutant et référence, VitePress, français | 2 | fait, PR #4 |
| 6 | Skill `skills/api-storecn/SKILL.md`, déploiement Pages, tag `v1.0.0` | 4, 5 | en PR #7 |
| 7 | Docs v2 : identifiants en anglais, guides React et Vanilla, bonnes méthodes | 5, 6 | Docs v2 : en PR #10 |
| 8 | Messages d'erreur en anglais (src, scripts, doc) | 7 | Erreurs en anglais : en PR #11 |
| 9 | Scripts en anglais (npm et `scripts/`) | 8 | Scripts en anglais : en PR #13 |

## Règles de coordination

- Sous-agents dans un worktree (`isolation: worktree`), une branche par tâche, depuis `develop`.
- Un sous-agent ouvre une PR vers `develop` et ne fusionne jamais.
- Le coordinateur relit, lance `npm run check`, et fusionne en rebase.
- Les actions visibles de l'extérieur (création de dépôt, protections, tags, publications) demandent une confirmation explicite.
