# 0001 : dépendre de signalcn épinglé sur v1.0.1 plutôt que copier le moteur

Statut : acceptée (lot 2). L'épingle effective est posée au lot 4, dans `registry.json`.

## Contexte

Le store a besoin d'un état local réactif : `createState` et `useSignalValue` (SPEC §23). Ce moteur existe déjà dans `WAROL52/signalcn`, sous le nom `signals`, distribué par le registry shadcn. Il fait 1327 lignes (`src/signals.ts`).

## Décision

- `api-storecn` déclare `WAROL52/signalcn/signals` en `registryDependencies`. La CLI shadcn installe le moteur dans le projet du consommateur, à côté des fichiers du paquet.
- La dépendance est épinglée sur le tag `v1.0.1` de signalcn. Le tag existe sur le dépôt distant.
- Dans ce dépôt, `src/signals.ts` est une copie générée par la CLI (`npx shadcn@4.10.0 add`). Elle est identique octet par octet au tag `v1.0.1` (blob `9799c19de1bd4498cd9a9e68e0f1f5d1f136d419`), n'est jamais éditée à la main, est exclue de Biome, et sa mise à jour passe par la CLI. Seul `src/state.ts` l'importe. Elle est exclue de la mesure de couverture (ADR 0002).

## Conséquences

- Une seule source pour le moteur : les corrections se font en amont, pas dans deux copies.
- Le consommateur résout un registry tiers à l'installation. L'épingle évite qu'une nouvelle version change le comportement sans prévenir.
- Le moteur vendoré n'est pas notre code : sa couverture pose une question (voir ADR 0002, point ouvert).

## Alternatives

- **Copier le moteur dans le paquet.** Rejeté : deux copies qui divergent, et un paquet qui maintient un moteur de réactivité qui n'est pas son sujet.
- **Ne pas fournir d'état local en v1.** Option envisagée (SPEC §19.4). Rejetée : `useSignalValue` et `createState` sont nécessaires aux composants dès la v1, et le choix de moteur était le seul blocage.
- **Dépendre de la branche par défaut de signalcn.** Rejeté : une modification amont changerait le comportement de `api-storecn` sans que son dépôt ait bougé.
