# Pourquoi ce paquet existe

## Le problème, tel qu'on le vit au quotidien

Une page affiche une liste de tâches. Le même code se répète dans trois composants : un appel réseau, un état « chargement », un état « erreur », puis la liste. Quand une tâche est supprimée depuis un autre écran, la liste de cette page reste fausse. Il faut se souvenir de la recharger, à chaque endroit où elle apparaît.

Les types posent un deuxième problème. Le type d'une tâche est recopié à la main dans le front, à partir de ce que renvoie le serveur. Un jour, le serveur renomme un champ. Le front compile encore, et l'écran affiche « undefined ».

Pour tester, il reste deux options : lancer le vrai serveur, ou écrire de fausses données à la main. Les fausses données finissent presque toujours par s'éloigner de la vraie API.

## La solution, en quatre pièces

api-storecn répond à ces trois problèmes avec quatre pièces, qui s'enchaînent :

1. **Le contrat** décrit l'API : les noms des appels, et le type de ce qu'on envoie et de ce qu'on reçoit. C'est une simple valeur TypeScript, sans code serveur.
2. **Le client** fait les appels réseau. Il doit fournir chaque appel prévu par le contrat. Si un appel manque, la création du client échoue tout de suite.
3. **Le store** garde les résultats en cache et les partage entre les composants. Un composant lit le store, sans savoir si la donnée vient du réseau ou d'un mock.
4. **Le mock** est un client en mémoire, typé par le même contrat. Les tests et le développement sans serveur passent par le même store que l'application.

Le résultat : un seul endroit où les types sont écrits, un cache partagé, et un faux serveur qui reste aligné sur le vrai.

## Ce que le paquet ne fait pas

- Il ne remplace pas votre serveur ni votre routeur.
- Il ne vérifie pas les données à l'exécution. Un contrat TypeScript n'existe qu'à la compilation. La validation reste celle de votre serveur (avec oRPC, c'est Zod côté serveur).
- Il ne fait pas de choix d'interface à votre place.

## Quand ne pas l'utiliser

Si votre application appelle un ou deux endpoints, et qu'aucun écran ne partage de données avec un autre, un simple `fetch` suffit. Le paquet se justifie quand plusieurs écrans lisent les mêmes données, et qu'il faut les garder à jour ensemble.

Pour les notions, voir le [glossaire](/glossaire). Pour commencer, voir le [guide](/guide/installer).
