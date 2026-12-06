# Installer

Cette page prépare votre projet. Elle ne demande pas encore d'écrire de code métier.

## Ce qu'il vous faut

- **Node.js 22.18 ou plus.** Vérifiez avec `node --version`.
- **Un projet TypeScript.** Vite, Next.js ou un projet vide conviennent.
- **React 19 et `@tanstack/react-query`**, seulement si vous voulez les hooks React. Le cœur n'en a pas besoin.

## Ce que l'installation fait

api-storecn s'installe comme un composant shadcn/ui : la commande copie des fichiers `.ts` dans votre projet et installe les dépendances nécessaires. Les fichiers restent dans votre dépôt, vous pouvez les ouvrir et les lire.

Le cœur ajoute ces fichiers :

| Fichier | Rôle |
| --- | --- |
| `contract.ts` | Le contrat : `apiProcedure`, `createApiContract`, `createApiClient` |
| `endpoint.ts` | Ce qu'un appel sait faire : `call`, `mutate`, `fetch`, vues dérivées |
| `state.ts` | L'état local, avec `createState` |
| `store.ts` | `createApiStore` et `queryClientOf` |
| `index.ts` | Le point d'entrée : c'est depuis ce fichier qu'on importe |
| `signals.ts` | Le petit moteur réactif de l'état local, copié depuis signalcn |

Deux paquets optionnels s'ajoutent au même endroit :

- `api-storecn-orpc` : `orpc.ts`, pour partir d'un contrat oRPC.
- `api-storecn-react` : `react.ts`, pour `createStoreContext`, `StoreProvider` et les hooks.

## La commande

```bash
npx shadcn@4.10.0 add WAROL52/api-storecn/api-storecn --yes
```

::: warning Commande prévue pour la version 1.0.0
Cette commande suit le registry publié dans ce dépôt. Elle sera vérifiée au moment de la publication de la version 1.0.0. Si elle échoue avant, suivez le dépôt sur GitHub.
:::

Pour les hooks React, ajoutez l'item suivant :

```bash
npx shadcn@4.10.0 add WAROL52/api-storecn/api-storecn-react --yes
```

## Où sont les fichiers

La CLI pose les fichiers du cœur **à la racine du projet**, à côté de `package.json`, et non dans `src/`. C'est vrai même si votre projet a un dossier `src/`.

Les exemples de ce guide mettent vos propres fichiers dans `src/api/`. Depuis ce dossier, les fichiers du cœur s'importent donc avec `../../index.ts`, `../../react.ts`, etc.

## Vérifier

```bash
npx tsc --noEmit
```

Si la commande ne dit rien, l'installation est propre. Si elle signale une erreur sur un fichier du paquet, vérifiez que votre `tsconfig.json` accepte les imports qui finissent par `.ts` (option `allowImportingTsExtensions`).

Étape suivante : [le premier store](/guide/first-store). Pour un parcours sans React, voir [Vanilla](/guide/vanilla).
