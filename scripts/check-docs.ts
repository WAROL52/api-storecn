// Vérifie la documentation : base de VitePress, lien vers le glossaire, et compilation des exemples.
// Lancé par « pnpm run docs:check ». Les exemples sont les blocs ts/tsx qui portent un titre entre crochets.
// Le site et le skill `api-storecn` ont chacun leur bac : leurs exemples titrés se compilent
// ensemble dans un petit projet qui reproduit la disposition installée (le cœur à la racine),
// sans se marcher dessus (mêmes chemins `src/api/...` des deux côtés).
import { execFileSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { dirname, join, resolve } from "node:path"

const racine = resolve(import.meta.dirname, "..")
const site = join(racine, "site")
const bacSite = join(site, ".exemples")
const bacSkill = join(racine, "skills", ".exemples")
const erreurs: string[] = []

function fichiers(dossier: string, filtre: (nom: string) => boolean): string[] {
  const trouves: string[] = []
  for (const nom of readdirSync(dossier)) {
    const chemin = join(dossier, nom)
    if (statSync(chemin).isDirectory()) {
      if (nom !== ".exemples" && nom !== "dist" && nom !== "cache") {
        trouves.push(...fichiers(chemin, filtre))
      }
    } else if (filtre(nom)) {
      trouves.push(chemin)
    }
  }
  return trouves
}

// Un bac reproduit un projet où la CLI shadcn a posé le cœur à la racine
// (voir site/guide/install.md) : les sources du paquet à la racine du bac,
// et les exemples titrés vivent sous src/, comme dans un vrai projet.
function preparerBac(bac: string) {
  rmSync(bac, { recursive: true, force: true })
  mkdirSync(bac, { recursive: true })
  for (const nom of readdirSync(join(racine, "src"))) {
    if (nom.endsWith(".ts") && !nom.endsWith(".test.ts")) {
      writeFileSync(join(bac, nom), readFileSync(join(racine, "src", nom)))
    }
  }
  writeFileSync(
    join(bac, "tsconfig.json"),
    JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "Bundler",
          // DOM : les exemples React sont du code navigateur (types des événements des champs).
          lib: ["ES2022", "ESNext.Disposable", "DOM"],
          strict: true,
          noUncheckedIndexedAccess: true,
          noImplicitOverride: true,
          verbatimModuleSyntax: true,
          isolatedModules: true,
          skipLibCheck: true,
          allowImportingTsExtensions: true,
          noEmit: true,
          jsx: "react-jsx",
          types: ["node"],
        },
        include: ["*.ts", "src/**/*.ts", "src/**/*.tsx"],
      },
      null,
      2,
    ),
  )
}

// Les blocs ts/tsx titrés des pages données s'écrivent dans le bac, à leur
// chemin titré. Les autres blocs sont des fragments : comptés, non compilés.
function extraireExemples(pages: string[], bac: string) {
  const titre = /^```(ts|tsx)\s+\[([^\]]+)\]\s*$/
  let exemples = 0
  let fragments = 0
  const vus = new Set<string>()
  for (const page of pages) {
    const lignes = readFileSync(page, "utf8").split("\n")
    for (let i = 0; i < lignes.length; i++) {
      const ouverture = /^```(ts|tsx)(\s|$)/.exec(lignes[i] ?? "")
      if (!ouverture) continue
      const entete = titre.exec(lignes[i] ?? "")
      const corps: string[] = []
      let j = i + 1
      while (j < lignes.length && !(lignes[j] ?? "").startsWith("```"))
        corps.push(lignes[j++] ?? "")
      i = j
      if (!entete) {
        fragments += 1
        continue
      }
      const chemin = entete[2] ?? ""
      if (!chemin.startsWith("src/") || vus.has(chemin)) {
        erreurs.push(`${page}: example title is invalid or duplicated: "${chemin}"`)
        continue
      }
      vus.add(chemin)
      const cible = join(bac, chemin)
      mkdirSync(dirname(cible), { recursive: true })
      writeFileSync(cible, corps.join("\n") + "\n")
      exemples += 1
    }
  }
  return { exemples, fragments }
}

function compilerExemples(bac: string, exemples: number, etiquette: string) {
  if (exemples === 0) return
  const tsc = join(racine, "node_modules", "typescript", "bin", "tsc")
  try {
    execFileSync(process.execPath, [tsc, "-p", join(bac, "tsconfig.json")], { stdio: "inherit" })
  } catch {
    erreurs.push(`${etiquette}: the examples do not compile (see the errors above)`)
  }
}

// Les tests des exemples (*.test.ts) s'exécutent : une règle affirmée par la doc doit être vraie.
function executerTests(bac: string, etiquette: string): number {
  const tests = fichiers(bac, (nom) => nom.endsWith(".test.ts"))
  if (tests.length > 0) {
    try {
      execFileSync(process.execPath, ["--test", ...tests], { stdio: "inherit", cwd: racine })
    } catch {
      erreurs.push(`${etiquette}: the example tests fail (see above)`)
    }
  }
  return tests.length
}

// 1. La base de VitePress doit porter le nom du dépôt.
const config = readFileSync(join(site, ".vitepress", "config.mts"), "utf8")
const base = /base:\s*"([^"]+)"/.exec(config)?.[1]
const nomDepot = JSON.parse(readFileSync(join(racine, "package.json"), "utf8")).name as string
if (base !== `/${nomDepot}/`) {
  erreurs.push(`base "${base}" does not match the repository: expected "/${nomDepot}/"`)
}

// 2. Le glossaire doit être lié depuis la doc.
const pages = fichiers(site, (nom) => nom.endsWith(".md"))
if (!pages.some((page) => readFileSync(page, "utf8").includes("GLOSSARY.md"))) {
  erreurs.push("no page links to GLOSSARY.md")
}

// 3. Les exemples titrés du site se compilent, ensemble, dans leur bac.
preparerBac(bacSite)
const siteExemples = extraireExemples(pages, bacSite)
compilerExemples(bacSite, siteExemples.exemples, "site")
const siteTests = executerTests(bacSite, "site")

// 4. Les exemples titrés du skill se compilent, ensemble, dans leur propre bac.
preparerBac(bacSkill)
const skillExemples = extraireExemples(
  [join(racine, "skills", "api-storecn", "SKILL.md")],
  bacSkill,
)
compilerExemples(bacSkill, skillExemples.exemples, "skill")
const skillTests = executerTests(bacSkill, "skill")

if (!existsSync(join(site, "index.md"))) erreurs.push("site/index.md is missing")

if (erreurs.length > 0) {
  for (const erreur of erreurs) console.error(`documentation: ${erreur}`)
  process.exitCode = 1
} else {
  console.log(
    `documentation: base ok ("${base}"), glossary linked, ` +
      `${siteExemples.exemples} site example(s) compiled, ${skillExemples.exemples} skill example(s) compiled, ` +
      `${siteTests + skillTests} test file(s) run, ${siteExemples.fragments + skillExemples.fragments} fragment(s) not compiled.`,
  )
}
