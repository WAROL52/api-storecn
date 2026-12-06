# 0003 : erreurs au format ApiError, calqué sur ORPCError

Statut : acceptée (lot 4).

## Contexte

Une procédure doit pouvoir déclarer ses erreurs, et le client doit les recevoir typées : code, données, et distinction entre une erreur déclarée et une erreur inconnue. oRPC le fait avec `.errors()` et `ORPCError`, et le format est bon. Le cœur du paquet ne dépend d'aucun paquet oRPC (SPEC §2), et l'adaptateur est le seul fichier qui le connaît.

Le but à terme : pouvoir prendre directement les erreurs d'oRPC, sans réécrire le contrat.

## Décision

- Le cœur définit `ApiError` avec les mêmes champs qu'`ORPCError` (`code`, `message`, `data`, `defined`, `cause`). Pas de `status` : c'est une notion HTTP, donc de l'adaptateur.
- Les erreurs se déclarent avec `apiProcedure<I, O>().errors({ CODE: { data } })`, comme dans oRPC. Le type de `data` est un marqueur `apiErrorData<T>()`, sans schéma à l'exécution : il sera remplacé par un schéma plus tard.
- `safe` et `isDefinedError` sont dans le cœur, avec la même forme que dans oRPC (tuple et objet).
- L'adaptateur oRPC convertit `ORPCError` vers `ApiError` par détection structurelle (`code` texte, `defined` booléen), sans importer oRPC à l'exécution.

## Pourquoi

- Le format d'oRPC est déjà éprouvé : reprendre ses noms rend le passage direct possible plus tard.
- Garder `ApiError` dans le cœur permet au mock d'utiliser les mêmes erreurs typées que le client réel, sans dépendance oRPC.
- Une détection structurelle évite un import runtime d'oRPC dans le cœur, qui respecte SPEC §2.

## Conséquences

- Le cœur reproduit une partie du format oRPC : il faut suivre ses évolutions à la main quand on passe à une nouvelle version majeure.
- Les données d'erreur ne sont pas validées à l'exécution tant que les schémas ne sont pas branchés. Une donnée mal formée côté serveur passe sans alerte.
- Les erreurs oRPC ont des codes typés mais pas de données typées pour l'instant.
- `defined` est calculé côté client à partir du contrat : une `ORPCError` levée par le serveur avec un code non déclaré dans le contrat reste inconnue.

## Amendement (2026-12-06, candidat 3)

- `defined` n'est plus forgeable depuis l'extérieur : le constructeur de `ApiError` ne l'accepte pas.
- Le module `errors.ts` est le seul propriétaire du marquage. Le Store applique le marquage au seam de l'appel (`markDeclared`) à partir des codes du contrat.
- L'adaptateur oRPC ne transmet que `code`, `message`, `data` et `cause` ; il ne copie plus `defined`. La décision « déclarée ou non » appartient au contrat, pas au transport.

## Alternatives

- **Réexporter `ORPCError` depuis le cœur.** Rejeté : le cœur dépendrait d'oRPC, contre SPEC §2, et le mock devrait importer oRPC.
- **Un objet `{ code, data }` sans classe.** Rejeté : pas de `instanceof`, et `message` et `cause` manquent pour TanStack Query.
- **Validation à l'exécution avec Standard Schema dès maintenant.** Rejeté pour l'instant : zod est en devDependency seulement, et le contrat n'a aucune validation à l'exécution.
