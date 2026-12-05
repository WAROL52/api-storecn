# Premier store

On construit un store pour une liste de tâches. Il faut trois fichiers, dans cet ordre : le contrat, le client, puis le store.

Les exemples supposent l'installation faite à l'étape précédente, avec les fichiers du cœur à la racine du projet, comme l'indique l'étape 1.

## 1. Décrire l'API : le contrat

Le contrat dit ce que l'API sait faire. Chaque appel (on parle de **procédure**) a un type d'entrée et un type de sortie.

```ts [src/api/contrat.ts]
import { apiProcedure, createApiContract } from "../../index.ts"

export interface Todo {
  id: number
  text: string
  done: boolean
}

export const contrat = createApiContract({
  todo: {
    getAll: apiProcedure<undefined, Todo[]>(),
    create: apiProcedure<{ text: string }, Todo>(),
    toggle: apiProcedure<{ id: number }, Todo>(),
    delete: apiProcedure<{ id: number }, { id: number }>(),
  },
})
```

- `todo` est un **groupe** : un ensemble d'appels rangés ensemble.
- `undefined` veut dire « pas d'entrée ».
- Le contrat ne dit pas si un appel lit ou écrit. C'est vous qui le choisissez au moment de l'appeler.

## 2. Écrire le client

Le client fait les vrais appels réseau. C'est le seul endroit où le réseau est utilisé.

```ts [src/api/client.ts]
import { createApiClient } from "../../index.ts"
import { contrat, type Todo } from "./contrat.ts"

const adresse = "https://mon-api.exemple.com"

// Le serveur répond en JSON. On fait confiance au contrat pour le type de la réponse.
async function lire<T>(reponse: Response): Promise<T> {
  return (await reponse.json()) as T
}

export function creerClient() {
  return createApiClient(contrat, () => ({
    todo: {
      getAll: async () => lire<Todo[]>(await fetch(`${adresse}/todo`)),
      create: async ({ text }) =>
        lire<Todo>(
          await fetch(`${adresse}/todo`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text }),
          }),
        ),
      toggle: async ({ id }) =>
        lire<Todo>(await fetch(`${adresse}/todo/${id}/toggle`, { method: "POST" })),
      delete: async ({ id }) =>
        lire<{ id: number }>(await fetch(`${adresse}/todo/${id}`, { method: "DELETE" })),
    },
  }))
}
```

- `createApiClient` vérifie, à la création, qu'aucun appel du contrat ne manque. Si vous oubliez `delete`, vous le voyez tout de suite, et TypeScript le signale aussi.
- Cet exemple ne traite pas les erreurs HTTP. Avant de rendre le JSON, vérifiez `reponse.ok` dans votre vrai code.

## 3. Créer le store

```ts [src/api/store.ts]
import type { ApiClient } from "../../index.ts"
import { createApiStore } from "../../index.ts"
import { contrat } from "./contrat.ts"

const apiStore = createApiStore(contrat)

export const todoModele = apiStore.defineModel("todo", ({ api, createState, createEndpoint }) => ({
  ...api,
  filtre: createState<"tous" | "ouverts">("tous"),
  ouvertes: createEndpoint(api.getAll, {
    select: (todos) => todos.filter((todo) => !todo.done),
  }),
}))

export function creerStore(client: ApiClient<typeof contrat>) {
  return apiStore.createStore(client, { todo: todoModele })
}

export type Store = ReturnType<typeof creerStore>
```

Ce fichier fait trois choses :

- `createApiStore(contrat)` prépare la fabrique. On la fait une seule fois.
- `defineModel("todo", …)` décrit ce que le groupe `todo` expose aux composants. Ici, on reprend tous les appels avec `...api`, et on ajoute un état (`filtre`) et une vue (`ouvertes`). La vue est expliquée dans la [référence](/reference/vue-derivee).
- `createStore(client, { todo: todoModele })` crée le store. Chaque store a son propre cache : deux stores ne se partagent rien.

## 4. Utiliser le store

```ts [src/api/liste.ts]
import { creerClient } from "./client.ts"
import { creerStore } from "./store.ts"

const store = creerStore(creerClient())

export async function ajouterEtCompter(texte: string) {
  await store.todo.create.mutate({ input: { text: texte } })

  // call() rend le cache s'il existe. Pour relire le serveur, on utilise fetch().
  const todos = await store.todo.getAll.fetch()
  console.log(`${todos.length} tâche(s)`)
  return todos
}
```

Les quatre gestes à retenir :

| Méthode | Ce qu'elle fait |
| --- | --- |
| `call()` | Lit le cache. Si rien n'est en cache, appelle le serveur. |
| `fetch()` | Appelle toujours le serveur, et met le cache à jour. |
| `getCached()` | Lit le cache, sans rien appeler. Rend `undefined` s'il est vide. |
| `mutate({ input })` | Écrit sur le serveur. Ensuite, les listes du groupe sont marquées à recharger. |

::: tip Après une écriture
`call()` peut rendre une valeur en cache, même périmée. Si vous voulez la liste fraîche, utilisez `fetch()`. Dans React, les composants qui affichent la liste se mettent à jour seuls.
:::

Étape suivante : [le premier mock](/guide/premier-mock), pour travailler sans serveur.
