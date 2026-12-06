import { defineConfig } from "vitepress"

// base : la doc est publiée sur GitHub Pages, sous le nom du dépôt.
// `pnpm run docs:check` vérifie que cette valeur reste égale à « /api-storecn/ ».
export default defineConfig({
  base: "/api-storecn/",
  lang: "fr-FR",
  title: "api-storecn",
  description: "Un store typé par un contrat d'API, distribué comme code source.",
  cleanUrls: true,
  themeConfig: {
    nav: [
      { text: "Pourquoi", link: "/why" },
      { text: "Guide", link: "/guide/install" },
      { text: "React", link: "/guide/react" },
      { text: "Vanilla", link: "/guide/vanilla" },
      { text: "Bonnes méthodes", link: "/guide/best-practices" },
      { text: "Référence", link: "/reference/contract" },
      { text: "Glossaire", link: "/glossary" },
    ],
    sidebar: {
      "/guide/": [
        {
          text: "Guide pas à pas",
          items: [
            { text: "1. Installer", link: "/guide/install" },
            { text: "2. Premier store", link: "/guide/first-store" },
            { text: "3. Premier mock", link: "/guide/first-mock" },
            { text: "4. Tester", link: "/guide/test" },
          ],
        },
        {
          text: "Selon votre environnement",
          items: [
            { text: "React", link: "/guide/react" },
            { text: "Vanilla (TypeScript pur)", link: "/guide/vanilla" },
            { text: "Rendu côté serveur (SSR)", link: "/guide/ssr" },
          ],
        },
        {
          text: "Bonnes méthodes",
          items: [
            { text: "Modèles : définir et assembler", link: "/guide/models" },
            { text: "Ajouter un plugin TanStack Query", link: "/guide/plugins" },
            { text: "Bonnes méthodes", link: "/guide/best-practices" },
          ],
        },
      ],
      "/reference/": [
        {
          text: "Référence",
          items: [
            { text: "Contrat", link: "/reference/contract" },
            { text: "Erreurs", link: "/reference/errors" },
            { text: "Client", link: "/reference/client" },
            { text: "Store", link: "/reference/store" },
            { text: "Modèle", link: "/reference/model" },
            { text: "Vue dérivée", link: "/reference/derived-view" },
            { text: "Standard Schema", link: "/reference/standard-schema" },
            { text: "Adaptateur oRPC", link: "/reference/orpc-adapter" },
          ],
        },
      ],
    },
    socialLinks: [{ icon: "github", link: "https://github.com/WAROL52/api-storecn" }],
    search: { provider: "local" },
    outline: { label: "Sur cette page", level: [2, 3] },
    footer: { message: "Publié sous licence MIT." },
    docFooter: { prev: "Page précédente", next: "Page suivante" },
  },
})
