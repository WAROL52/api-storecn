import { defineConfig } from "vitepress"

// base : la doc est publiée sur GitHub Pages, sous le nom du dépôt.
// `npm run documentation` vérifie que cette valeur reste égale à « /api-storecn/ ».
export default defineConfig({
  base: "/api-storecn/",
  lang: "fr-FR",
  title: "api-storecn",
  description: "Un store typé par un contrat d'API, distribué comme code source.",
  cleanUrls: true,
  themeConfig: {
    nav: [
      { text: "Pourquoi", link: "/pourquoi" },
      { text: "Guide", link: "/guide/installer" },
      { text: "Référence", link: "/reference/contrat" },
      { text: "Glossaire", link: "/glossaire" },
    ],
    sidebar: {
      "/guide/": [
        {
          text: "Guide pas à pas",
          items: [
            { text: "1. Installer", link: "/guide/installer" },
            { text: "2. Premier store", link: "/guide/premier-store" },
            { text: "3. Premier mock", link: "/guide/premier-mock" },
            { text: "4. Tester", link: "/guide/tester" },
          ],
        },
      ],
      "/reference/": [
        {
          text: "Référence",
          items: [
            { text: "Contrat", link: "/reference/contrat" },
            { text: "Client", link: "/reference/client" },
            { text: "Store", link: "/reference/store" },
            { text: "Modèle", link: "/reference/modele" },
            { text: "Vue dérivée", link: "/reference/vue-derivee" },
            { text: "Adaptateur oRPC", link: "/reference/adaptateur-orpc" },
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
