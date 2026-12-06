---
layout: home
hero:
  name: api-storecn
  text: Un store typé par votre API
  tagline: Vous décrivez votre API une seule fois. Vos composants lisent les données sans savoir d'où elles viennent.
  actions:
    - theme: brand
      text: Commencer le guide
      link: /guide/install
    - theme: alt
      text: Pourquoi ce paquet ?
      link: /why
features:
  - title: Un seul contrat
    details: Les types de chaque appel sont écrits à un seul endroit. Le client, le store et le mock les réutilisent.
  - title: Un cache partagé
    details: Un composant qui a déjà chargé une liste n'appelle pas le serveur une deuxième fois. Les écritures rafraîchissent les listes.
  - title: Un mock du même type
    details: Pour tester ou développer sans serveur, le mock suit le même contrat. Si l'API change, le mock ne compile plus.
---

## Ce que c'est

api-storecn est une petite bibliothèque TypeScript. Elle vous aide à lire et écrire des données d'une API, sans répéter le même code partout.

Ce n'est pas une dépendance npm classique. Comme avec shadcn/ui, la commande d'installation **copie des fichiers** dans votre projet. Vous gardez le code sous la main, vous pouvez le lire et le modifier.

## Par où commencer

- Si vous ne savez pas ce qu'est un store ou un contrat : lisez [pourquoi ce paquet existe](/why).
- Si vous voulez essayer tout de suite : suivez le [guide pas à pas](/guide/install).
- Si vous utilisez React : suivez le [guide React](/guide/react).
- Si vous n'utilisez pas de framework : suivez le [guide Vanilla](/guide/vanilla).
- Si vous voulez éviter les erreurs courantes : lisez [les bonnes méthodes](/guide/best-practices).
- Si vous cherchez une fonction précise : allez dans la [référence](/reference/contract).
- Si un mot vous arrête : le [glossaire](/glossary) explique le vocabulaire.
