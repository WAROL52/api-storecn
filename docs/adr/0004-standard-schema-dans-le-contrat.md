# 0004 : Standard Schema dans le contrat, pour les types et pour garder les schémas

Statut : acceptée.

## Contexte

Une procédure doit se déclarer comme dans oRPC : `.input(schema)`, `.output(schema)`, `.errors({ CODE: { data: schema } })`. Les types du client doivent venir de ces schémas, sans les réécrire.

L'ADR 0003 avait reporté les schémas. Le cœur ne doit toujours dépendre d'aucun paquet à l'exécution (SPEC §2), donc pas de Zod ni de Valibot importés.

## Décision

- Un schéma est un objet qui suit la spécification Standard Schema. L'interface est recopiée dans `src/contract.ts` ; aucun paquet n'est ajouté.
- Les types d'entrée et de sortie viennent de `~standard.types` (`InferInput`, `InferOutput`).
- Les schémas sont gardés à l'exécution dans la procédure : `~input`, `~output`, `~errorMap`.
- **Rien ne valide à l'exécution.** Le store n'appelle pas `validate`.

## Pourquoi

- Une même syntaxe qu'oRPC rend la migration directe.
- Standard Schema est reconnu par Zod, Valibot, ArkType : pas de choix de bibliothèque imposé.
- Garder les schémas laisse ouverte la validation et la conversion en JSON Schema, sans changer les déclarations.

## Conséquences

- Un contrat qui utilise des schémas porte des valeurs à l'exécution : le bundle grossit de ce que les schémas apportent.
- Une donnée non conforme passe sans erreur côté client. La validation reste au serveur.
- `apiErrorData<T>()` reste accepté, pour les types seuls.
- L'adaptateur oRPC ne recopie pas les schémas d'oRPC : il reprend les types et les codes.

## Alternatives

- **Valider dans le store dès maintenant.** Reporté : il faut décider de la forme d'erreur d'une entrée invalide, et de ce qui se passe avec le cache.
- **Dépendre de `@standard-schema/spec`.** Rejeté : un paquet de plus pour une interface de quelques lignes.
- **Convertir en JSON Schema.** Reporté : hors v1.
