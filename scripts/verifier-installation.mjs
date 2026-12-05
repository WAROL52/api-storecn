#!/usr/bin/env node
// Test d'installation de l'item `api-storecn` (registry.json) dans un projet vide.
//
// Le CLI shadcn installe l'item depuis un registry local (ce dépôt), puis tsc compile le résultat.
// Par défaut, la dépendance signalcn est servie depuis `src/signals.ts` (copie vendorée, ADR 0001),
// donc le test ne contacte pas GitHub. Il n'a besoin que du registre npm, pour `@tanstack/query-core`.
// `--avec-reseau` suit l'épingle réelle `WAROL52/signalcn/signals#v1.0.1` sur GitHub.

import { execFile } from "node:child_process"
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

const execFileAsync = promisify(execFile)
const racine = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const SHADCN = "shadcn@4.10.0"
const NOM_ITEM = "api-storecn"
const SCHEMA_ITEM = "https://ui.shadcn.com/schema/registry-item.json"
const avecReseau = process.argv.includes("--avec-reseau")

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
    return { code: 0, sortie: stdout + stderr }
  } catch (erreur) {
    return {
      code: typeof erreur.code === "number" ? erreur.code : 1,
      sortie: `${erreur.stdout ?? ""}${erreur.stderr ?? ""}${erreur.message}`,
    }
  }
}

const registre = JSON.parse(await readFile(join(racine, "registry.json"), "utf8"))
const item = registre.items.find((i) => i.name === NOM_ITEM)
if (!item) throw new Error(`item ${NOM_ITEM} absent de registry.json`)

const dependanceSignalcn = item.registryDependencies.find((d) => d.startsWith("WAROL52/signalcn/"))
console.log("1. Registry")
verifier(dependanceSignalcn !== undefined, "registryDependencies contient une dépendance signalcn")
verifier(
  dependanceSignalcn?.includes("#"),
  `la dépendance signalcn est épinglée (${dependanceSignalcn ?? "absente"})`,
)

async function construireRegistreLocal(dossier) {
  const dossierRegistre = join(dossier, "registre")
  await mkdir(dossierRegistre, { recursive: true })

  const fichiers = await Promise.all(
    item.files.map(async (f) => ({
      ...f,
      content: await readFile(join(racine, f.path), "utf8"),
    })),
  )

  let registryDependencies = item.registryDependencies
  if (!avecReseau) {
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
    registryDependencies = registryDependencies.map((d) =>
      d === dependanceSignalcn ? cheminSignals : d,
    )
  }

  const cheminItem = join(dossierRegistre, `${NOM_ITEM}.json`)
  const contenu = {
    $schema: SCHEMA_ITEM,
    name: item.name,
    type: item.type,
    dependencies: item.dependencies,
    registryDependencies,
    files: fichiers,
  }
  await writeFile(cheminItem, JSON.stringify(contenu, null, 2))
  return { cheminItem, fichiers }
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

const racineTemporaire = await mkdtemp(join(tmpdir(), "api-storecn-installation-"))
try {
  const dossier = join(racineTemporaire, "projet")
  await mkdir(dossier)
  await creerProjetVide(dossier)
  const { cheminItem, fichiers } = await construireRegistreLocal(racineTemporaire)

  console.log(`2. Installation (${avecReseau ? "avec" : "sans"} réseau GitHub)`)
  const installation = await lancer(
    "npx",
    ["--yes", SHADCN, "add", cheminItem, "--yes", "--overwrite"],
    dossier,
  )
  verifier(installation.code === 0, `shadcn add ${SHADCN} termine sans erreur`)
  if (installation.code !== 0) console.log(installation.sortie.slice(-2000))

  console.log("3. Fichiers installés")
  for (const f of fichiers) {
    const cible = f.target.replace(/^~\//, "")
    const installe = await readFile(join(dossier, cible), "utf8").catch(() => null)
    verifier(installe !== null, `${cible} est présent`)
    verifier(installe === f.content, `${cible} a le contenu du registry`)
  }
  if (!avecReseau) {
    const signals = await readFile(join(dossier, "signals.ts"), "utf8").catch(() => null)
    verifier(signals !== null, "signals.ts (dépendance signalcn) est présent")
  }
  const versionInstallee = await readFile(
    join(dossier, "node_modules/@tanstack/query-core/package.json"),
    "utf8",
  )
    .then((texte) => JSON.parse(texte).version)
    .catch(() => null)
  verifier(
    versionInstallee === "5.106.1",
    `@tanstack/query-core installé en 5.106.1 (${versionInstallee ?? "absent"})`,
  )

  console.log("4. Compilation du projet installé")
  const tsc = join(racine, "node_modules/typescript/bin/tsc")
  const compilation = await lancer(
    process.execPath,
    [tsc, "-p", "tsconfig.json", "--noEmit"],
    dossier,
  )
  verifier(compilation.code === 0, "tsc compile le projet installé sans erreur")
  if (compilation.code !== 0) console.log(compilation.sortie.slice(-2000))
} finally {
  await rm(racineTemporaire, { recursive: true, force: true })
}

if (echecs.length > 0) {
  console.log(`\nTest d'installation en échec : ${echecs.length} vérification(s).`)
  process.exit(1)
}
console.log("\nTest d'installation réussi.")
