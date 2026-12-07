# SPEC : api-storecn

> **Statut :** validé sur le flux et les verbes. Les points encore ouverts sont listés en §17.
> **Portée :** ce dépôt. Le cœur, l'adaptateur oRPC et le mock en mémoire. HIVELAB installe le paquet via le CLI shadcn.
> **Remplace** `apps/web/src/lib/orpc-store/SPEC.md` (HIVELAB), qui place `defineModel` et `createStore` dans l'adaptateur. Ce document fait foi.

## 1. But

Un store où les composants ignorent d'où viennent les données. Le même modèle tourne contre le backend réel, un mock en mémoire ou un test, sans réécriture.

TanStack Query porte le cache et les données serveur. signalcn porte l'état local. Le store ne réinvente ni l'un ni l'autre.

## 2. Le flux

```
1. apiContract      : ApiContract, la forme que le cœur connaît
2. apiClient        : ApiClient<typeof apiContract>, les appels réels ou mock
3. apiStore         : createApiStore(apiContract), typé par le contrat seul
4. modèles          : apiStore.defineModel("todo", factory), sans client
5. store lié        : apiStore.createStore(apiClient, models, options?)
```

- Un modèle est défini **une fois**, sans client. Il est lié à un client au `createStore`. C'est ce qui rend le mock gratuit.
- La clé `"todo"` est typée par le contrat de `apiStore`. Le modèle n'a donc ni type écrit à la main ni import du contrat.
- Le cœur ne dépend d'aucun paquet oRPC. Seul l'adaptateur en dépend.

## 3. Étape 1 : ApiContract

`ApiContract` est une valeur à l'exécution : les groupes, les noms des procédures, et leurs types. Il ne contient aucun code serveur.

Trois façons de le produire :

```ts
// a) à plat, avec satisfies
export const apiContract = {
  todo: {
    getAll: apiProcedure<undefined, Todo[]>(),
    create: apiProcedure<{ text: string }, Todo>(),
  },
} satisfies ApiContract;

// b) fabrique
export const apiContract = createApiContract({ todo: { getAll: apiProcedure<undefined, Todo[]>() } });

// c) adaptateur depuis un contrat oRPC
export const apiContract = convertOrpcContractToApiContract(orpcContract);
```

- `apiProcedure<I, O>()` renvoie une valeur vide typée. Il évite de répéter les types.
- Une entrée optionnelle dans le contrat (`input` absent ou `undefined`) rend l'argument optionnel côté appel.

## 4. Étape 2 : ApiClient

`ApiClient<C>` a la même forme que le contrat, mais chaque procédure est une fonction `(input) => Promise<output>`. C'est le seul endroit où un appel réel a lieu.

```ts
// assemblé d'un coup
export const apiClient: ApiClient<typeof apiContract> = createApiClient(apiContract, () => ({
  todo: { getAll: async () => …, create: async ({ text }) => … },
}));

// ou par tranches
const todoClient = createApiSlice(apiContract.todo, () => ({ getAll: …, create: … }));
export const apiClient = createApiClient(apiContract, () => ({ todo: todoClient }));

// ou depuis un client oRPC
export const apiClient = convertOrpcClientToApiClient(orpcClient);
```

- Le mock en mémoire est un `createApiClient(apiContract, …)` ordinaire. Il est typé par le même contrat : un mock qui ne respecte pas le contrat ne compile pas.
- `factory` ne reçoit pas de configuration en v1 (§19.2) : il retourne les appels par procédure.

## 5. Étape 3 : apiStore

```ts
export const apiStore = createApiStore(apiContract);
```

Le store racine ne connaît que le contrat. Il expose `defineModel`.

## 6. Étape 4 : modèles

```ts
export const todoModel = apiStore.defineModel("todo", ({ api, createState, createEndpoint, createTempId }) => {
  // …
  return { ...api, … };
});
```

- La fabrique reçoit un contexte : `api`, `createState`, `createEndpoint`, `createTempId`.
- `api` contient les endpoints par défaut du groupe, typés par le contrat.
- Ce qu'elle retourne est libre. Aucune clé n'est réservée, la lib n'ajoute rien à l'objet.
- La fabrique tourne une fois par store, sans effet de bord (ni fetch, ni `effect()`, ni timer).

## 7. Étape 5 : store lié

```ts
const models = { todo: todoModel, user: userModel };

export const storeOrpc = apiStore.createStore(apiClientOrpc, models);
export const storeMemory = apiStore.createStore(apiClientInMemory, models);
```

- `createStore(client, models, options?)` :
  - `client` doit avoir la forme de `apiContract` ;
  - les clés de `models` doivent être des groupes du contrat ;
  - ces deux contrôles sont des erreurs de compilation.
- `options.queryClient` : optionnel. Par défaut, un `QueryClient` neuf. `StoreProvider` en React enveloppe les enfants dans un `QueryClientProvider` lié à ce client.

## 8. Vocabulaire

| Terme | Sens |
|---|---|
| **ApiContract** | forme et types des procédures, valeur à l'exécution |
| **ApiClient** | appels réels ou mock, même forme que le contrat |
| **Endpoint** | procédure avec cache : `call` (lecture), `mutate` (écriture), `fetch` (lecture réseau forcée), `getCached`, `invalidate`, `cancel`, `setData`, `customize`, `queryOptions`, `mutationOptions` |
| **Endpoint personnalisé** | `createEndpoint(nom, fn)` : logique du modèle, sans cache propre (voir §10) |
| **Modèle** | ce que retourne la fabrique de `defineModel` |
| **Store** | modèles liés à un client et à un `QueryClient` |

## 9. Surface d'un endpoint

```ts
endpoint.call({ input? })            // lecture : cache d'abord, réseau si absent
endpoint.mutate({ input })           // écriture : optimiste, puis invalidation du groupe
endpoint.fetch({ input? })           // lecture : réseau forcé, met le cache à jour
endpoint.getCached(input?)           // synchrone, cache seul, jamais de réseau. Peut renvoyer undefined
endpoint.invalidate(input?)          // marque périmé
endpoint.cancel(input?)              // annule les requêtes en vol
endpoint.setData(input?, valeur)     // écrit dans le cache
endpoint.customize({ optimistic, invalidates })   // nouvel endpoint, l'original ne change pas
endpoint.queryOptions({ input?, … }) // options TanStack, pour useQuery, QueryObserver…
endpoint.mutationOptions({ … })      // options TanStack, pour useMutation
```

- `input` est dans sa propre clé : `call({ input })`. Les options futures s'ajoutent à côté, sans collision.
- `input` est optionnel si le contrat le rend optionnel : `call()` ou `getCached()` suffisent alors.
- Toutes les procédures ont les mêmes options (`queryOptions` et `mutationOptions`) et les mêmes méthodes. Le mode se choisit à l'appel : `call` ou `fetch` pour lire, `mutate` pour écrire (§24).
- Les clés de cache suivent la forme `[groupe, procédure, { input }]`, comme la clé partielle de la liste.

## 10. createEndpoint

Deux formes, distinguées par le premier argument.

**a) Vue dérivée : `createEndpoint(parent, { select })`.**
- Même clé que le parent, donc cache partagé : l'optimiste d'un côté se voit de l'autre.
- Surface complète : `call`, `getCached` (synchrone, applique `select` au cache du parent), `queryOptions`.
- Pas de `fetch` : elle lit toujours le parent.

**b) Endpoint personnalisé : `createEndpoint(nom, fn)`.**
- Clé de cache : `["<groupe>", nom, { input }]`. Le groupe vient de `defineModel`.
- `nom` est unique dans le modèle, et ne reprend pas le nom d'une procédure du contrat. Le conflit est signalé à `createStore`, seul moment où la fabrique tourne (§19.6).
- `call({ input })` exécute toujours `fn`, puis écrit le résultat dans le cache. Le cache ne court-circuite jamais `fn`.
- `getCached(input)` : synchrone, renvoie le dernier résultat écrit par `call` pour cette entrée, ou `undefined`. L'entrée est positionnelle, comme pour les autres lectures de cache (§9).
- Sert à la logique et aux commandes (`addDraft`, `clearDone`).

Le type d'un endpoint est le même que celui de `api.create` et de `customize`.

## 11. Retour de `call`

`call` renvoie **toujours une Promise**, même quand `fn` est synchrone. Un seul type de retour, quel que soit l'endpoint.

## 12. Mutations : règles

1. `mutate` annule les requêtes en vol des cibles, prend un instantané, applique le patch optimiste.
2. `onError` restaure l'instantané **seulement si aucune autre mutation du groupe n'est en vol**. Sinon il ne touche pas au cache.
3. `onSettled` : la dernière mutation du groupe à se terminer invalide le groupe.
4. Invalidation par défaut : tout le groupe. `customize({ invalidates })` la remplace, `[]` la désactive.
5. Ordre des callbacks : ceux du store d'abord, puis ceux de l'appelant. Jamais écrasés.
6. `onMutate` n'est pas exposé à l'appelant.
7. Le compteur de mutations en vol est porté par le groupe, pas par le `QueryClient`.

**Limites assumées :** si deux mutations se chevauchent et que la première échoue, l'écran garde son optimiste jusqu'à la fin de la dernière. Si le réseau est coupé, l'invalidation échoue aussi et l'écran reste faux jusqu'au prochain refetch.

**Comportement voulu, à documenter :** une action qui lit `getCached()` puis appelle `remove` agit sur ce que le cache connaît, pas sur l'état du serveur. Si le serveur a changé, elle peut échouer sur un id déjà supprimé ou manquer un nouvel élément. Pour un résultat à jour, `fetch` est la bonne fonction.

## 13. Immutabilité

`Object.freeze` sur les endpoints retournés. Les signaux de `createState` restent modifiables, uniquement via `set()`.

## 14. Usage React

```tsx
// store-context.ts : le store est créé une fois, le type est déduit
export const { StoreProvider, useStore } = createStoreContext(createTodoStore(createClient()));

<StoreProvider>{children}</StoreProvider>   // store par défaut ; <StoreProvider store={mock}> pour les tests

const { todo } = useStore();
const list = useQuery(todo.getAll.queryOptions());
const remove = useMutation(todo.delete.mutationOptions());
const form = useSignalValue(todo.form);
const addDraft = useSignalValue(todo.commands.addDraft);
```

## 15. Usage vanilla

```ts
const store = apiStore.createStore(apiClient, models);
const { todo } = store;

await todo.getAll.call();
await todo.toggle.mutate({ input: { id: "t1", completed: true } });
todo.getAllDone.getCached();

const observer = new QueryObserver(queryClient, todo.getAll.queryOptions());
const stop = observer.subscribe((result) => render(result.data));
```

## 16. Hors v1

- `infiniteOptions` (pagination) : passage direct, ajouté quand un cas réel l'exige.
- Flux `streamed` et `live` : hors v1.
- Pont cache vers signaux (`watch`) : hors v1.
- Persistance intégrée : hors v1, le `QueryClient` fourni peut être persisté.

## 17. Décisions et points ouverts

**Décidé :**
1. `StoreProvider` enveloppe les enfants dans un `QueryClientProvider` lié au `queryClient` du store.
2. Pas de règle « sync / async » sur les actions : il n'y a plus d'actions. `getCached` existe sur les vues dérivées (§10 a) et sur les endpoints personnalisés (§10 b), où il renvoie le dernier résultat de `call`.
3. `Object.freeze` sur les endpoints retournés.
4. Adaptateur oRPC en sous-chemin `api-storecn/orpc`, pas de paquet séparé.
5. Objet exporté `apiStore`, dépôt `api-storecn`.
6. Abandon de la délégation à `@orpc/tanstack-query` : le cœur construit `queryKey` et `queryOptions` à partir de `ApiClient`.

**Décidé (lot 2) :**
7. Endpoint personnalisé : clé `[groupe, nom, { input }]`. `call({ input })` exécute toujours `fn` et écrit le résultat dans le cache ; `getCached` lit le dernier résultat écrit. Implémenté (`createCustomEndpoint`) et testé (`endpoint.test.ts`).
A. `getAllDone` est une vue dérivée : `createEndpoint(api.getAll, { select })`, même clé que `getAll`, pas un endpoint personnalisé (§20). Implémenté et testé (`store.test.ts`).
B. Les exemples utilisent `call({ input: … })` là où une entrée existe, comme dans la règle §9 (`mutate({ input })` en §15). `getCached`, `invalidate`, `cancel` et `setData` prennent leur clé en argument positionnel, sans option : c'est ce que §9 et le code disent. §10 b est aligné sur cette règle.

## 18. Plan (après validation)

1. Renommer et réécrire le cœur autour de `ApiContract` et `ApiClient` (§3, §4).
2. `createApiStore`, `defineModel`, `createStore` avec contrôles de type (§5, §6, §7).
3. Endpoints : `call`, `mutate`, `fetch`, `getCached`, maintenance, `customize` (§9, §12, §24).
4. `createEndpoint` : vues dérivées et endpoints personnalisés (§10, §11).
5. Adaptateur mémoire via `createApiClient` (§4).
6. Adaptateur oRPC via `convertOrpcClientToApiClient`, test d'intégration contre le contrat HIVELAB.
7. Migration du modèle `todo` dans HIVELAB, puis suppression du prototype.

**État (lot 2) :** étapes 1 à 5 faites et testées (§19 à §24). Étape 6 : adaptateur fait, mais le test tourne sur un routeur miroir, pas sur le contrat HIVELAB (§21). Étape 7 : hors de ce dépôt.

## 19. Étape 2 : contrat, client, store (implémenté)

Décisions prises à l'implémentation, à valider :

1. (Remplacé par §24.) `apiProcedure<I, O>()` déclarait une **query** ; `apiMutation<I, O>()` une **mutation**. Il n'y a plus de `kind` : `apiMutation` est retiré.
2. `createApiClient(contract, factory)` : `factory` ne reçoit pas de configuration en v1. Le typage vérifie le client à la compilation ; l'exécution vérifie que chaque procédure existe, et lève une erreur sinon.
3. `createApiSlice(groupe, factory)` : typage seul, la vérification se fait dans `createApiClient`.
4. `createState` n'est pas exposé en v1 : il dépend d'un choix de signaux (signalcn ou autre) qui n'est pas tranché. **Remplacé :** §23 l'expose dans la fabrique, le moteur est signalcn (ADR 0001).
5. (Remplacé par §24.) `createTempId()` : compteur par store, désormais des nombres négatifs (`-1`, `-2`…).
6. Un endpoint personnalisé qui reprend le nom d'une procédure du groupe, ou un nom déjà pris dans le même modèle, est refusé à `createStore`, pas à `defineModel` : la fabrique ne tourne qu'à ce moment-là.
7. `models` est un sous-ensemble des groupes du contrat : un groupe sans modèle n'apparaît pas dans le store.
8. `options.queryClient` est utilisé tel quel. Sans lui, un `QueryClient` neuf est créé. `queryClientOf(store)` le relit pour `StoreProvider`.
9. `defineModel` refuse à l'exécution un groupe absent du contrat, en plus du contrôle de type.
10. Cible TypeScript passée à ES2022 (`Object.hasOwn`), cohérent avec Node 22.18+.

**Vérifié à l'époque :** `tsc` propre, `biome ci` propre, 22 tests passent. Les erreurs de type attendues (groupe inconnu, clé de `models` inconnue, client incomplet) sont testées par `@ts-expect-error`, que `tsc` vérifie. Le test « `refresh` refusé sur une mutation » n'existe plus depuis §24.

## 20. Vues dérivées (implémenté)

- `createEndpoint(parent, { select })` : même clé de cache que le parent. `call` passe par le parent puis applique `select`. `getCached` lit le cache du parent puis applique `select`, sans réseau.
- `queryOptions` renvoie les options du parent plus `select`, pour `useQuery`.
- Surface volontairement réduite : `call`, `getCached`, `queryOptions`. Pas de `fetch`, `invalidate`, `cancel`, `setData`, `customize`. Les écritures passent par le parent.
- Le parent peut être une query du contrat ou une autre vue dérivée.
- **Résout §17 A** : `getAllDone` est une vue dérivée de `getAll`, pas un endpoint personnalisé. (Côté HIVELAB, `getAllDone` était un endpoint personnalisé (§24) : à aligner sur §17 A.)

## 21. Adaptateur oRPC (implémenté, sous-chemin `orpc`)

- `convertOrpcContractToApiContract(contrat)` : aucun `kind`. Chaque procédure devient une entrée vide typée par les schémas oRPC. Un groupe qui n'est pas un routeur oRPC, ou une procédure sans marque oRPC, est refusé à l'exécution. Lire ou écrire se décide à l'appel (§24).
- Les **singletons top-level** (une procédure oRPC à la racine du contrat, ex. `healthCheck`/`privateData` : la valeur porte elle-même `~orpc`) ne sont pas des groupes. Ils sont exclus du contrat converti, au runtime comme au type (`ApiContractFromOrpc`), et restent appelés en client oRPC direct. Un contrat mixte (groupes + singletons) se convertit donc sans erreur.
- Les codes d'erreur viennent de `errorMap` (`~orpc.errorMap`). Si `errorMap` est absent ou non-record, la procédure expose `[]` (pas de codes déclarés) ; une meta `~orpc` absente/invalide est refusée clairement.
- `convertOrpcClientToApiClient(client)` : une procédure oRPC est déjà `(input, options?) => Promise<sortie>`. Le type se déduit du client, sans repasser par le contrat. La conversion est une identité à l'exécution.
- Les types de entrée et sortie viennent de `InferContractRouterInputs` et `InferContractRouterOutputs` (types seulement). Le cœur n'importe rien d'oRPC.
- `@orpc/contract` est une peer dependency optionnelle, pour les types.
- Le fichier est `src/orpc.ts` ; l'exposition en `api-storecn/orpc` viendra avec le paquet (`exports`).

**Vérifié :**
- `src/orpc.test.ts` : tests sur un routeur oRPC réel (`implement` + `createRouterClient`, validation Zod comprise), un test sur un groupe client en forme de fonction (§24), un contrat mixte groupes + singletons top-level (singletons exclus, groupes/codes conservés), et le cas `errorMap` manquant / meta `~orpc` invalide.
- Contrat HIVELAB `todo.contract.ts` : typecheck contre le vrai contrat, avec une vérification temporaire supprimée ensuite. Le test n'a pas été exécuté à l'exécution, parce que les fichiers HIVELAB importent sans extension et ne se chargent pas dans Node.

**Écart avec le plan :** le test d'intégration tourne sur un routeur miroir dans ce dépôt, pas sur le contrat HIVELAB lui-même. Lancer le vrai contrat à l'exécution demande un chemin partagé ou un paquet installé dans HIVELAB.

## 22. React : StoreProvider et useStore (implémenté)

**Lot 5 : `createStoreContext(store)` renvoie `{ StoreProvider, useStore }` typés par le store.** `useStore()` n'a plus de générique. `StoreProvider` garde une prop `store` optionnelle : sans elle, il fournit le store passé à la fabrique ; avec elle (mock dans les tests), il fournit celui-là. Chaque appel a son contexte. `StoreProvider` et `useStore` sans fabrique restent exportés.

- `<StoreProvider store={store}>` enveloppe les enfants dans un `QueryClientProvider` lié au `QueryClient` du store (§17.1), et fournit le store par contexte.
- `useStore<typeof store>()` lit le store. Le type vient de l'appelant : React ne connaît pas le type du store. Hors `StoreProvider`, l'appel lève une erreur.
- `useQuery(todo.getAll.queryOptions())` et `useMutation(todo.delete.mutationOptions())` s'utilisent directement, avec les options TanStack.
- Les tests font un rendu serveur (`renderToString`) ou un rendu client dans jsdom (`use-signal-value.test.ts`, `createRoot` + `act`). Pas de JSX (`createElement`), donc pas de configuration TSX. jsdom 31 exige Node ^22.22.2 ou ^24.15.0 ; `engines` reste `>=22.18` car jsdom n'est qu'une devDependency de test.

**Non fait :** `useSignalValue` et `createState`. Ils dépendent du choix de signaux (signalcn ou autre), toujours ouvert.

## 23. signalcn : état local (implémenté)

- signalcn est installé dans le dépôt par la CLI shadcn : `npx shadcn@4.10.0 add WAROL52/signalcn/signals --yes`. Le fichier `signals.ts` arrive dans `src/` (`--path src`, sans quoi la CLI le pose à la racine) ; `components.json` (`"tsx": true`) est versionné.
- `src/signals.ts` est une copie vendorée : exclu de Biome (`biome.json`), à ne pas modifier à la main. La mise à jour passe par la CLI.
- `lib` inclut `ESNext.Disposable` : `signals.ts` utilise `Symbol.dispose`.
- `createState(initial)` : `value` (lecture), `peek()`, `set(v)`, `update(fn)`, `subscribe(fn)`. Le signal reste privé. Chaque store a ses propres états.
- `createState` est dans la fabrique de modèle (`ModelContext`).
- `subscribe` appelle `fn` tout de suite avec la valeur courante, puis à chaque changement. Vérifié par test.
- `useSignalValue(state)` : `useSyncExternalStore` sur `subscribe`, avec la valeur initiale en rendu serveur.

**Vérifié dans jsdom :** le rendu suit `set` et `update`, et le désabonnement se fait au démontage. Pas encore testé dans un vrai navigateur.

**Pour un consommateur :** `api-storecn` déclare `WAROL52/signalcn/signals` en `registryDependencies` dans `registry.json`. Les fichiers d'`api-storecn` sont posés à la racine du projet (`~/`), à côté de `signals.ts`, pour que l'import `./signals.ts` reste valide. Trois items : `api-storecn` (cœur), `api-storecn-orpc`, `api-storecn-react` (dépendent de `WAROL52/api-storecn/api-storecn`, donc résolus seulement après publication sur GitHub). Vérifié par `scripts/check-install.mjs`, paramétré item × source × CLI : les trois items s'installent dans un projet jetable, depuis des fichiers locaux (dépendances du dépôt réécrites en local, signaux comparés octet par octet à la copie vendorée) ou depuis la forme `owner/repo/item` publiée, avec `shadcn@latest` par défaut (version résolue imprimée) ou la CLI épinglée en gate ; compilation `tsc` et smoke runtime (import, Store sur mock, `fetch()`) à l'appui. Job CI `install` séparé : gate épinglé en PR, smoke `@latest` planifié.

## 24. Endpoints uniformes (implémenté)

Ce paragraphe remplace les points de §19 (1, 5), §21 (kinds) et les mentions de `refresh`.

**Décisions :**
1. Pas de `kind` dans le contrat. `apiProcedure<I, O>()` ne porte que les types. `apiMutation` et `ProcedureKind` sont retirés.
2. Chaque procédure expose `queryOptions`, `mutationOptions`, `getCached`, `call`, `mutate`, `fetch`, la maintenance (`invalidate`, `cancel`, `setData`) et `customize`.
3. Le mode est choisi à l'appel :
   - `call` (ou `callQuery` avant renommage) lit : cache d'abord, réseau si absent ;
   - `mutate` écrit : optimiste, puis invalidation du groupe ;
   - `fetch` lit : réseau forcé, met le cache à jour.
4. Pourquoi : oRPC ne dit pas si une procédure lit ou écrit. Le verbe HTTP par défaut est POST, même pour `getAll`. Le cœur ne peut donc pas deviner ; c'est l'appelant qui le dit, au site d'appel.
5. Les endpoints personnalisés (`createEndpoint(nom, fn)`) gardent `call`, qui exécute `fn`. Les vues dérivées gardent `call` et `getCached`.

**Risques assumés :**
- `call` sur une écriture lit le cache : si la clé est déjà en cache, aucune requête n'est envoyée. Pour écrire, utiliser `mutate`.
- `fetch` sur une écriture exécute l'écriture comme une lecture. À éviter.
- Le typage ne sépare pas lecture et écriture : la règle est dans la convention d'appel, pas dans le type.

**Cibles optimistes :**
- `optimistic: (on, { selector, updater }) => [...]`.
- `on.<procédure>.append(make, input?)`, `.update(match, updater, input?)`, `.remove(match, input?)`.
- `selector.matchKey(clé)` : `élément[clé] === variables[clé]`.
- `updater.mergeInput()` : `{ ...élément, ...variables }` ; `updater.custom(fn)` pour le reste.
- `on` couvre toutes les procédures du groupe, puisqu'il n'y a plus de `kind` pour filtrer.

**Identifiants provisoires :** `createTempId()` renvoie des nombres négatifs (`-1`, `-2`…). Un id serveur n'est jamais négatif, donc `id < 0` signale un élément en cours d'envoi.

**Groupes en forme de fonction :** le client oRPC réel expose chaque groupe comme une fonction (proxy), pas comme un objet. `resolveProcedure` accepte objets et fonctions. Le mock en mémoire renvoie des objets, ce qui a masqué le problème ; un test couvre le cas de la fonction.

**Application HIVELAB :** `getAllDone` est un endpoint personnalisé (`createEndpoint("getAllDone", fn)`), à la demande de l'auteur, et non une vue dérivée. Conséquence : `getAllDone.getCached()` ne suit pas l'optimiste de `toggle`. La vue dérivée reste disponible si on veut ce comportement. **Révisé par §17 A :** `getAllDone` est une vue dérivée ; HIVELAB est à aligner à l'étape 7 (hors de ce dépôt).

**Vérifié :** tests de la librairie verts, `tsc` propre, `biome` propre. Côté HIVELAB, les tests du modèle et de la démo passent (13/13).


## 25. Erreurs

Une procédure déclare ses erreurs avec `.errors({ CODE: { data } })`, comme dans oRPC. Le type de chaque appel porte ces erreurs.

```ts
const create = apiProcedure<{ text: string }, Todo>().errors({
  RATE_LIMITED: { data: apiErrorData<{ retryAfter: number }>() },
  UNAUTHORIZED: {},
})
```

- `apiErrorData<T>()` ne donne que le type. Il n'y a pas de validation à l'exécution. Un schéma (zod, Standard Schema) le remplacera plus tard, sans changer l'appel.
- Les codes déclarés existent à l'exécution (`~errors`). Une `ApiError` levée avec un de ces codes est marquée `defined` par le module d'erreurs, au seam du Store. On ne peut pas forger `defined` depuis l'extérieur. Un autre code, ou une erreur ordinaire, est une erreur inconnue.
- `ApiError` porte `code`, `message`, `data`, `defined` et `cause`, comme `ORPCError`. `defined` est en lecture seule : seul le module d'erreurs le pose. Pas de `status` : c'est l'affaire de l'adaptateur HTTP.
- `safe(appel)` ne lève jamais. Il renvoie `[error, data, isDefined]` ou `{ error, data, isDefined }`.
- `isDefinedError(error)` est vrai pour une erreur déclarée, et en affine le type.
- Adaptateur oRPC : les codes viennent de `errorMap`, et `ORPCError` devient `ApiError` (code, message, data, cause) à la sortie du client ; le marquage `defined` est décidé par le contrat, pas copié depuis oRPC. Les données des erreurs oRPC ne sont pas typées tant que les schémas ne sont pas branchés.
- Mock : lever `new ApiError(code, { data })`. Le compilateur ne vérifie pas que le code est déclaré.
- Dans `mutationOptions`, `onError` reçoit `ApiErrorOf<E>` : erreur déclarée ou erreur inconnue.
