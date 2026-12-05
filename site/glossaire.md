# Glossaire

Le vocabulaire du projet est défini dans le fichier `GLOSSARY.md` du dépôt. C'est la version de référence : si les deux diffèrent, c'est elle qui fait foi.

[Ouvrir GLOSSARY.md sur GitHub](https://github.com/WAROL52/api-storecn/blob/main/GLOSSARY.md)

## En bref

- **Contrat** : la forme de l'API. Ses groupes, ses appels, et leurs types. Pas de code serveur.
- **Client** : ce qui exécute réellement les appels. C'est le seul endroit où le réseau est utilisé.
- **Procédure** : un appel du contrat, typé par son entrée et sa sortie.
- **Groupe** : un ensemble de procédures rangées sous un nom, par exemple `todo`.
- **Modèle** : une définition faite avec `defineModel`, sans client. Elle reçoit son client au moment de créer le store.
- **Store** : l'objet qui relie un client et des modèles, pour que les composants lisent les données sans savoir d'où elles viennent.
- **Vue dérivée** : un endpoint qui transforme le résultat d'un parent, sans appel réseau de plus.
- **Mock** : un client en mémoire, typé par le même contrat que le client réel.
