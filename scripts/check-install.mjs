#!/usr/bin/env node
// Test d'installation des items du registry (registry.json) dans un projet vide.
//
// Une interface paramétrée : item(s) × source × CLI shadcn.
// - Items : `api-storecn` (cœur), `api-storecn-react`, `api-storecn-orpc`.
//   Sans `--item`, les trois sont installés dans le même projet, dans cet ordre.
// - Sources :
//   * `local` (défaut) : « shadcn add <fichier JSON local> » construit depuis ce dépôt.
//     Les dépendances registry de ce dépôt (`api-storecn` entre items) et, sauf
//     `--avec-reseau`, signalcn sont réécrites vers des fichiers locaux : aucun
//     contact GitHub, seuls les paquets npm des dépendances sont téléchargés.
//   * `github` : « shadcn add WAROL52/api-storecn/<item> », la forme réelle publiée.
//     Les fichiers viennent du dépôt distant : ce mode n'a de sens qu'une fois le
//     registry publié (smoke avant tag, ou contrôle planifié).
//   `--avec-reseau` garde son sens historique avec `--source local` : les items sont
//   locaux, mais la dépendance signalcn est la vraie `WAROL52/signalcn/signals#v1.0.1`.
// - CLI : `shadcn@latest` par défaut, version résolue imprimée. `--epingle` fige
//   `shadcn@4.10.0` : c'est le gate reproductible ; `@latest` seul serait un gate
//   non reproductible, donc il est smoké en continu (défaut local, job planifié),
//   pas substitué au gate.
//
// Après l'installation : fichiers présents (et identiques au registry en source
// locale), versions installées dans les bornes déclarées, `signals.ts` comparé
// octet par octet à la copie vendorée `src/signals.ts` (ADR 0001 ; en mode réseau,
// c'est le fichier réel du tag v1.0.1 qui est comparé), compilation `tsc`, puis
// smoke runtime : import des fichiers installés, Store sur un mock, `fetch()`.

import { execFile } from "node:child_process"
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

const execFileAsync = promisify(execFile)
const racine = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const VERSION_SHADCN_EPINGLEE = "4.10.0"
const SHADCN_EPINGLE = `shadcn@${VERSION_SHADCN_EPINGLEE}`
const SCHEMA_ITEM = "https://ui.shadcn.com/schema/registry-item.json"
const ORDRE_ITEMS = ["api-storecn", "api-storecn-orpc", "api-storecn-react"]

function aide() {
  return `Usage : node scripts/check-install.mjs [options]

  --item <nom>     api-storecn | api-storecn-orpc | api-storecn-react (répétable ;
                   défaut : les trois, dans cet ordre)
  --source <nom>   local (défaut) | github (forme WAROL52/api-storecn/<item>)
  --avec-reseau    en source locale, dépendance signalcn réelle depuis GitHub
  --latest         CLI shadcn@latest (défaut), version résolue imprimée
  --epingle        CLI shadcn@${VERSION_SHADCN_EPINGLEE} (gate reproductible)
  --help           cette aide`
}

// --- Arguments ---------------------------------------------------------------
let source = "local"
let avecReseau = false
let shadcn = "shadcn@latest"
const itemsDemandes = []
{
  const args = process.argv.slice(2)
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === "--help" || arg === "-h") {
      console.log(aide())
      process.exit(0)
    } else if (arg === "--item") {
      const nom = args[++i]
      if (!nom) throw new Error("--item requires a name (see --help)")
      itemsDemandes.push(nom)
    } else if (arg === "--source") {
      const nom = args[++i]
      if (nom !== "local" && nom !== "github") {
        throw new Error(`--source must be local or github, got "${nom ?? ""}" (see --help)`)
      }
      source = nom
      if (source === "github") avecReseau = true
    } else if (arg === "--avec-reseau") {
      avecReseau = true
    } else if (arg === "--latest") {
      shadcn = "shadcn@latest"
    } else if (arg === "--epingle") {
      shadcn = SHADCN_EPINGLE
    } else {
      throw new Error(`unknown option "${arg}" (see --help)`)
    }
  }
}

// Les dépendances registry réelles ne sont servies par GitHub qu'en mode github
// ou avec `--avec-reseau` ; en local sans réseau, elles sont réécrites (ci-dessous).
const dependancesDepuisGitHub = avecReseau || source === "github"

const echecs = []
function verifier(condition, message) {
  if (condition) console.log(`  ok    ${message}`)
  else {
    console.log(`  ECHEC ${message}`)
    echecs.push(message)
  }
}

async function lancer(commande, args, cwd) {
  const npx = process.platform === "win32" && commande === "npx" ? "npx.cmd" : commande
  try {
    const { stdout, stderr } = await execFileAsync(npx, args, {
      cwd,
      timeout: 300_000,
      maxBuffer: 32 * 1024 * 1024,
    })
    return { code: 0, sortie: stdout + stderr, stdout }
  } catch (erreur) {
    return {
      code: typeof erreur.code === "number" ? erreur.code : 1,
      sortie: `${erreur.stdout ?? ""}${erreur.stderr ?? ""}${erreur.message}`,
      stdout: erreur.stdout ?? "",
    }
  }
}

// --- Bornes de version ---------------------------------------------------------
// "react@^19.2.8" -> { nom: "react", borne: "^19.2.8" } ; "@scope/pkg@1.2.3" pareil.
function analyserDependance(spec) {
  const separateur = spec.startsWith("@") ? spec.indexOf("@", 1) : spec.indexOf("@")
  if (separateur === -1) return { nom: spec, borne: undefined }
  return { nom: spec.slice(0, separateur), borne: spec.slice(separateur + 1) || undefined }
}

function triple(version) {
  return (version ?? "")
    .split("-")[0]
    .split(".")
    .map((partie) => Number.parseInt(partie, 10))
}

function comparerTriples(a, b) {
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0)
  }
  return 0
}

function versionSatisfait(versionInstallee, borne) {
  if (!borne || !versionInstallee) return false
  const installee = triple(versionInstallee)
  if (installee.some(Number.isNaN)) return false
  if (borne.startsWith("^")) {
    const base = triple(borne.slice(1))
    return comparerTriples(installee, base) >= 0 && installee[0] === base[0]
  }
  if (borne.startsWith("~")) {
    const base = triple(borne.slice(1))
    return (
      comparerTriples(installee, base) >= 0 && installee[0] === base[0] && installee[1] === base[1]
    )
  }
  if (borne.startsWith(">=")) return comparerTriples(installee, triple(borne.slice(2))) >= 0
  return comparerTriples(installee, triple(borne)) === 0
}

// --- 1. Registry ---------------------------------------------------------------
const registre = JSON.parse(await readFile(join(racine, "registry.json"), "utf8"))
const paquet = JSON.parse(await readFile(join(racine, "package.json"), "utf8"))
const itemsParNom = new Map(registre.items.map((item) => [item.name, item]))
for (const nom of itemsDemandes) {
  if (!itemsParNom.has(nom)) {
    throw new Error(`unknown item "${nom}" in registry.json (see --help)`)
  }
}
// Les items demandés, cœur d'abord (les autres en dépendent), sans doublon.
const items = ORDRE_ITEMS.filter(
  (nom) => (itemsDemandes.length === 0 || itemsDemandes.includes(nom)) && itemsParNom.has(nom),
)
const itemCoeur = itemsParNom.get("api-storecn")
const dependanceSignalcn = itemCoeur?.registryDependencies.find((d) =>
  d.startsWith("WAROL52/signalcn/"),
)
console.log("1. Registry")
console.log(
  `  items: ${items.join(", ")} | source: ${source}${avecReseau && source === "local" ? " + réseau (signalcn réel)" : ""} | CLI: ${shadcn}`,
)
verifier(dependanceSignalcn !== undefined, "core item declares a signalcn dependency")
verifier(
  dependanceSignalcn?.includes("#"),
  `the signalcn dependency is pinned (${dependanceSignalcn ?? "missing"})`,
)
// Bornes alignées sur les peer ranges du paquet : react/orpc ne déclarent aucune
// dépendance non bornée, et chaque borne tient dans le `peerDependencies`
// correspondant. react-query est épinglé à la version exacte du cœur : un
// `^5.106.1` résoudrait un react-query plus récent, avec son propre query-core
// imbriqué, et les deux copies de QueryClient se contrediraient dans `tsc`.
for (const nom of ["api-storecn-orpc", "api-storecn-react"]) {
  const item = itemsParNom.get(nom)
  if (!item) continue
  for (const spec of item.dependencies ?? []) {
    const { nom: dep, borne } = analyserDependance(spec)
    const peer = paquet.peerDependencies?.[dep]
    verifier(borne !== undefined, `${nom}: ${dep} is bounded (${spec})`)
    if (peer !== undefined && borne !== undefined) {
      const baseBorne = borne.replace(/^[~^>=<]+/, "")
      verifier(
        versionSatisfait(baseBorne, peer),
        `${nom}: ${dep} boundary ${borne} lies within the peer range ${peer}`,
      )
    }
  }
  verifier(
    (item.registryDependencies ?? []).includes("WAROL52/api-storecn/api-storecn"),
    `${nom} depends on the core item (WAROL52/api-storecn/api-storecn)`,
  )
}

// Fichiers de chaque item, lus depuis ce dépôt (source locale et, pour les
// cibles attendues, source GitHub).
const fichiersParItem = new Map()
for (const item of registre.items) {
  fichiersParItem.set(
    item.name,
    await Promise.all(
      item.files.map(async (f) => ({
        ...f,
        content: await readFile(join(racine, f.path), "utf8"),
      })),
    ),
  )
}

async function construireRegistreLocal(dossier) {
  const dossierRegistre = join(dossier, "registre")
  await mkdir(dossierRegistre, { recursive: true })

  // signalcn local : les mêmes fichiers que la copie vendorée (ADR 0001).
  const cheminSignals = join(dossierRegistre, "signals.json")
  const signals = {
    $schema: SCHEMA_ITEM,
    name: "signals",
    type: "registry:file",
    registryDependencies: [],
    files: [
      {
        path: "src/signals.ts",
        type: "registry:file",
        target: "~/signals.ts",
        content: await readFile(join(racine, "src/signals.ts"), "utf8"),
      },
    ],
  }
  await writeFile(cheminSignals, JSON.stringify(signals, null, 2))

  const chemins = new Map()
  for (const item of registre.items) {
    const registryDependencies = (item.registryDependencies ?? []).map((dep) => {
      // Dépendance entre items de ce dépôt : toujours le fichier local, même
      // avec `--avec-reseau`, pour installer le cœur de ce checkout.
      if (dep.startsWith("WAROL52/api-storecn/")) {
        const autre = dep.slice("WAROL52/api-storecn/".length)
        return join(dossierRegistre, `${autre}.json`)
      }
      if (dep === dependanceSignalcn && !dependancesDepuisGitHub) return cheminSignals
      return dep
    })
    const cheminItem = join(dossierRegistre, `${item.name}.json`)
    const contenu = {
      $schema: SCHEMA_ITEM,
      name: item.name,
      type: item.type,
      dependencies: item.dependencies,
      registryDependencies,
      files: fichiersParItem.get(item.name),
    }
    await writeFile(cheminItem, JSON.stringify(contenu, null, 2))
    chemins.set(item.name, cheminItem)
  }
  return chemins
}

async function creerProjetVide(dossier) {
  await writeFile(
    join(dossier, "package.json"),
    JSON.stringify({ name: "projet-vide", private: true, type: "module" }, null, 2),
  )
  await cp(join(racine, "components.json"), join(dossier, "components.json"))
  await writeFile(
    join(dossier, "tsconfig.json"),
    JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "Bundler",
          lib: ["ES2022", "ESNext.Disposable"],
          strict: true,
          noUncheckedIndexedAccess: true,
          noImplicitOverride: true,
          noFallthroughCasesInSwitch: true,
          verbatimModuleSyntax: true,
          isolatedModules: true,
          allowImportingTsExtensions: true,
          noEmit: true,
          skipLibCheck: true,
          types: [],
        },
        include: ["*.ts"],
      },
      null,
      2,
    ),
  )
}

// Smoke runtime : import des fichiers installés, Store sur un mock, `fetch()`.
// Écrit avant `tsc` pour être compilé avec le projet ; les assertions sont
// locales (le projet jetable n'a pas @types/node). Les imports d'items
// optionnels ne sont ajoutés que si l'item est installé.
function contenuSmoke(installes) {
  const lignes = [
    `import { apiProcedure, createApiClient, createApiContract, createApiStore } from "./index.ts"`,
  ]
  if (installes.has("api-storecn-react")) {
    lignes.push(`import { createStoreContext } from "./react.ts"`)
  }
  if (installes.has("api-storecn-orpc")) {
    lignes.push(`import { convertOrpcContractToApiContract } from "./orpc.ts"`)
  }
  lignes.push(
    ``,
    `interface Journal { log(message: string): void }`,
    `const journal = (globalThis as unknown as { readonly console: Journal }).console`,
    `function egal(recu: unknown, attendu: unknown, message: string): void {`,
    `  if (JSON.stringify(recu) !== JSON.stringify(attendu)) {`,
    `    throw new Error(message + ": " + JSON.stringify(recu) + " !== " + JSON.stringify(attendu))`,
    `  }`,
    `}`,
    `function vrai(condition: boolean, message: string): void {`,
    `  if (!condition) throw new Error(message)`,
    `}`,
    ``,
    `const contract = createApiContract({`,
    `  todo: {`,
    `    getAll: apiProcedure<undefined, { id: number; text: string }[]>(),`,
    `    create: apiProcedure<{ text: string }, { id: number; text: string }>(),`,
    `  },`,
    `})`,
    `const todos = [{ id: 1, text: "seed" }]`,
    `const client = createApiClient(contract, () => ({`,
    `  todo: {`,
    `    getAll: async () => todos.map((todo) => ({ ...todo })),`,
    `    create: async ({ text }: { text: string }) => {`,
    `      const todo = { id: 2, text }`,
    `      todos.push(todo)`,
    `      return todo`,
    `    },`,
    `  },`,
    `}))`,
    `const api = createApiStore(contract)`,
    `const store = api.createStore(client, {`,
    `  todo: api.defineModel("todo", ({ api: modelApi }) => ({ ...modelApi })),`,
    `})`,
    `egal(await store.todo.getAll.fetch(), [{ id: 1, text: "seed" }], "fetch reads the mock")`,
    `const created = await store.todo.create.mutate({ input: { text: "bread" } })`,
    `egal(created, { id: 2, text: "bread" }, "mutate returns the created todo")`,
    `egal((await store.todo.getAll.fetch()).length, 2, "fetch after mutate sees both todos")`,
  )
  if (installes.has("api-storecn-react")) {
    lignes.push(
      `const reactContext = createStoreContext(store)`,
      `vrai(typeof reactContext.StoreProvider === "function", "react item exports createStoreContext")`,
      `vrai(typeof reactContext.useStore === "function", "react context exposes useStore")`,
    )
  }
  if (installes.has("api-storecn-orpc")) {
    lignes.push(
      `vrai(typeof convertOrpcContractToApiContract === "function", "orpc item exports the converter")`,
    )
  }
  lignes.push(`journal.log("runtime smoke ok")`, ``)
  return lignes.join("\n")
}

const racineTemporaire = await mkdtemp(join(tmpdir(), "api-storecn-installation-"))
try {
  const dossier = join(racineTemporaire, "projet")
  await mkdir(dossier)
  await creerProjetVide(dossier)
  const cheminsLocaux =
    source === "local" ? await construireRegistreLocal(racineTemporaire) : new Map()

  console.log(`2. CLI (${shadcn})`)
  const cli = await lancer("npx", ["--yes", shadcn, "--version"], dossier)
  // stdout seul, première ligne : stderr accumule les notices npm (versions
  // d'autres paquets, surtout à cache frais ou en CI) — le dernier semver du
  // flux fusionné n'est pas celui du CLI. La version du CLI est en stdout.
  const premiereLigne =
    (cli.stdout ?? "")
      .split(/\r?\n/)
      .map((ligne) => ligne.trim())
      .find((ligne) => ligne !== "") ?? ""
  const versionResolue = /\d+\.\d+\.\d+/.exec(premiereLigne)?.[0] ?? null
  verifier(
    cli.code === 0 && versionResolue !== null,
    `shadcn CLI ${shadcn} resolves to a version (${versionResolue ?? "unresolved"})`,
  )
  console.log(`  shadcn CLI resolved version: ${versionResolue ?? "unknown"}`)
  if (shadcn === SHADCN_EPINGLE) {
    verifier(
      versionResolue === VERSION_SHADCN_EPINGLEE,
      `pinned CLI is exactly ${VERSION_SHADCN_EPINGLEE} (${versionResolue ?? "missing"})`,
    )
  }

  console.log(
    `3. Installation (${source}${dependancesDepuisGitHub ? ", GitHub deps" : ", local deps"}, ${items.length} item(s))`,
  )
  for (const nom of items) {
    const cible = source === "github" ? `WAROL52/api-storecn/${nom}` : cheminsLocaux.get(nom)
    const installation = await lancer(
      "npx",
      ["--yes", shadcn, "add", cible, "--yes", "--overwrite"],
      dossier,
    )
    verifier(installation.code === 0, `shadcn add ${nom} (${cible}) finishes without error`)
    if (installation.code !== 0) console.log(installation.sortie.slice(-2000))
  }

  console.log("4. Installed files and dependency versions")
  const installes = new Set(items)
  const ciblesVues = new Map()
  for (const nom of items) {
    for (const f of fichiersParItem.get(nom) ?? []) {
      if (!ciblesVues.has(f.target)) ciblesVues.set(f.target, f)
    }
  }
  for (const f of ciblesVues.values()) {
    const cible = f.target.replace(/^~\//, "")
    const installe = await readFile(join(dossier, cible), "utf8").catch(() => null)
    verifier(installe !== null, `${cible} is present`)
    if (source === "local") {
      verifier(installe === f.content, `${cible} has the registry content`)
    }
  }

  // signaux : toujours présents (les trois items tirent le cœur), comparés
  // octet par octet à la copie vendorée du dépôt (ADR 0001).
  const signalsVendus = await readFile(join(racine, "src/signals.ts"))
  const signalsInstalles = await readFile(join(dossier, "signals.ts")).catch(() => null)
  verifier(signalsInstalles !== null, "signals.ts (signalcn dependency) is present")
  verifier(
    signalsInstalles?.equals(signalsVendus) === true,
    dependancesDepuisGitHub
      ? "signals.ts from GitHub (signalcn v1.0.1) is byte-identical to the vendored src/signals.ts"
      : "signals.ts is byte-identical to the vendored src/signals.ts",
  )

  for (const nom of items) {
    for (const spec of itemsParNom.get(nom)?.dependencies ?? []) {
      const { nom: dep, borne } = analyserDependance(spec)
      const versionInstallee = await readFile(
        join(dossier, "node_modules", dep, "package.json"),
        "utf8",
      )
        .then((texte) => JSON.parse(texte).version)
        .catch(() => null)
      verifier(
        versionSatisfait(versionInstallee, borne),
        `${dep} installed at ${versionInstallee ?? "missing"} satisfies ${spec}`,
      )
    }
  }

  // Un projet React TS réel apporte `@types/react` (template Vite/Next) ; le
  // registry ne le déclare pas, donc le projet jetable l'installe pour `tsc`.
  if (installes.has("api-storecn-react")) {
    const typesReact = await lancer(
      "npm",
      ["install", "--no-save", "@types/react@^19.2.8"],
      dossier,
    )
    verifier(
      typesReact.code === 0,
      "@types/react installed for tsc (React TS template prerequisite)",
    )
    if (typesReact.code !== 0) console.log(typesReact.sortie.slice(-2000))
  }

  // Le smoke est écrit avant la compilation : `tsc` le compile avec le projet,
  // puis Node l'exécute contre les fichiers réellement installés.
  await writeFile(join(dossier, "smoke.ts"), contenuSmoke(installes))

  console.log("5. Compiling the installed project")
  const tsc = join(racine, "node_modules/typescript/bin/tsc")
  const compilation = await lancer(
    process.execPath,
    [tsc, "-p", "tsconfig.json", "--noEmit"],
    dossier,
  )
  verifier(compilation.code === 0, "tsc compiles the installed project without error")
  if (compilation.code !== 0) console.log(compilation.sortie.slice(-2000))

  console.log("6. Runtime smoke (import, Store on Mock, fetch)")
  const smoke = await lancer(process.execPath, ["smoke.ts"], dossier)
  verifier(
    smoke.code === 0 && smoke.sortie.includes("runtime smoke ok"),
    "runtime smoke runs against the installed files",
  )
  if (smoke.code !== 0) console.log(smoke.sortie.slice(-2000))
} finally {
  await rm(racineTemporaire, { recursive: true, force: true })
}

if (echecs.length > 0) {
  console.log(`\nInstallation test failed: ${echecs.length} check(s).`)
  process.exit(1)
}
console.log("\nInstallation test passed.")
