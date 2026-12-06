# Glossaire — api-storecn

Vocabulaire du domaine. Pas de détail d'implémentation ici : voir le SPEC et le code.

**Contrat** (`ApiContract`)
La forme de l'API : ses groupes et ses procédures, avec leurs types. Une valeur sans code serveur.
_À éviter_ : spécification.

**Schéma**
Un validateur qui suit la spécification Standard Schema (Zod, Valibot, ArkType…), passé à `.input`, `.output` ou `.errors`. Il sert aux types ; api-storecn ne l'appelle pas encore pour valider.
_À éviter_ : validateur, DTO.

**Client** (`ApiClient`)
Ce qui exécute réellement les appels : une fonction par procédure du contrat. C'est le seul endroit où un appel réseau a lieu.
_À éviter_ : API, SDK.

**Procédure**
Une entrée du contrat, typée par son entrée et sa sortie.
_À éviter_ : endpoint (un endpoint est un objet du store, voir ci-dessous).

**Groupe**
Un ensemble de procédures rangées sous un nom, par exemple `todo`.
_À éviter_ : module, namespace, ressource.

**Modèle**
Une définition faite avec `defineModel`, sans client. Il est lié à un client au moment de créer le store.
_À éviter_ : entité, store.

**Store**
L'objet qui lie un client et des modèles pour que les composants lisent les données sans savoir d'où elles viennent.
_À éviter_ : cache, état global.

**Vue dérivée**
Un endpoint qui applique une fonction `select` sur le résultat d'un parent, sans appel réseau supplémentaire. Elle partage la clé de cache de son parent.
_À éviter_ : sélecteur, computed.

**Mock**
Un client en mémoire, construit avec `createApiClient` et typé par le même contrat que le client réel.
_À éviter_ : faux, stub.

**Erreur déclarée**
Une erreur que la procédure déclare dans le contrat avec `.errors`. Le client la reçoit typée par son code et ses données.
_À éviter_ : erreur définie, erreur typée.

**Erreur inconnue**
Toute erreur d'un appel qui n'est pas déclarée : un code absent du contrat, ou une erreur ordinaire.
_À éviter_ : erreur non gérée, erreur générique.
