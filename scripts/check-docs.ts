// Vérifie la documentation : base de VitePress, lien vers le glossaire, et compilation des exemples.
// Lancé par « npm run docs:check ». Les exemples sont les blocs ts/tsx qui portent un titre entre crochets.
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
const bac = join(site, ".exemples")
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

// 3. Les exemples titrés se compilent, ensemble, dans un petit projet qui reproduit src/.
rmSync(bac, { recursive: true, force: true })
// La CLI shadcn pose le cœur à la racine du projet (voir site/guide/install.md) : on reproduit
// cette disposition, et les exemples titrés vivent sous src/, comme dans un vrai projet.
mkdirSync(bac, { recursive: true })
for (const nom of readdirSync(join(racine, "src"))) {
  if (nom.endsWith(".ts") && !nom.endsWith(".test.ts")) {
    writeFileSync(join(bac, nom), readFileSync(join(racine, "src", nom)))
  }
}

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
    while (j < lignes.length && !(lignes[j] ?? "").startsWith("```")) corps.push(lignes[j++] ?? "")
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

if (exemples > 0) {
  const tsc = join(racine, "node_modules", "typescript", "bin", "tsc")
  try {
    execFileSync(process.execPath, [tsc, "-p", join(bac, "tsconfig.json")], { stdio: "inherit" })
  } catch {
    erreurs.push("the examples do not compile (see the errors above)")
  }
}

// 4. Les tests des exemples (*.test.ts) s'exécutent : une règle affirmée par la doc doit être vraie.
const tests = fichiers(bac, (nom) => nom.endsWith(".test.ts"))
if (tests.length > 0) {
  try {
    execFileSync(process.execPath, ["--test", ...tests], { stdio: "inherit", cwd: racine })
  } catch {
    erreurs.push("the example tests fail (see above)")
  }
}

if (!existsSync(join(site, "index.md"))) erreurs.push("site/index.md is missing")

if (erreurs.length > 0) {
  for (const erreur of erreurs) console.error(`documentation: ${erreur}`)
  process.exitCode = 1
} else {
  console.log(
    `documentation: base ok ("${base}"), glossary linked, ${exemples} example(s) compiled, ${tests.length} test file(s) run, ${fragments} fragment(s) not compiled.`,
  )
}
