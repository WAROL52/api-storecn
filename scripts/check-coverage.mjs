// Contrôle de couverture (npm run coverage) : lance les tests avec la couverture de Node, échoue sous 100 %.
// Lignes, branches et fonctions de src/*.ts hors tests. Une seule exclusion, documentée :
// src/signals.ts, copie vendorée et identique au tag signalcn v1.0.1 (ADR 0001, ADR 0002).
import { spawnSync } from "node:child_process"
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const racine = fileURLToPath(new URL("..", import.meta.url))
const vendores = new Set(["src/signals.ts"])
const sources = readdirSync(join(racine, "src"))
  .filter((nom) => nom.endsWith(".ts") && !nom.endsWith(".test.ts"))
  .map((nom) => `src/${nom}`)
  .filter((source) => !vendores.has(source))
const tests = readdirSync(join(racine, "src"))
  .filter((nom) => nom.endsWith(".test.ts"))
  .map((nom) => `src/${nom}`)

const dossier = mkdtempSync(join(tmpdir(), "coverage-"))
const rapport = join(dossier, "lcov.info")

try {
  const run = spawnSync(
    process.execPath,
    [
      "--test",
      "--experimental-test-coverage",
      "--test-reporter=spec",
      "--test-reporter-destination=stdout",
      "--test-reporter=lcov",
      `--test-reporter-destination=${rapport}`,
      ...tests,
    ],
    { cwd: racine, stdio: ["ignore", "inherit", "inherit"] },
  )
  if (run.status !== 0) {
    console.error("coverage: tests fail, no valid measurement")
    process.exit(1)
  }

  const fichiers = new Map()
  for (const bloc of readFileSync(rapport, "utf8").split("end_of_record")) {
    const sf = /^SF:(.*)$/m.exec(bloc)?.[1]
    if (sf === undefined) continue
    const compte = (cle) => Number(new RegExp(`^${cle}:(\\d+)$`, "m").exec(bloc)?.[1] ?? 0)
    const nom = sf.replace(`${racine}/`, "").replaceAll("\\", "/")
    if (vendores.has(nom)) continue
    fichiers.set(nom, {
      lignes: [compte("LH"), compte("LF")],
      branches: [compte("BRH"), compte("BRF")],
      fonctions: [compte("FNH"), compte("FNF")],
    })
  }

  const echecs = []
  for (const source of sources) {
    if (!fichiers.has(source))
      echecs.push(`${source}: missing from the report (never loaded by the tests)`)
  }
  for (const [nom, mesure] of fichiers) {
    if (vendores.has(nom)) continue
    for (const [type, [couverts, total]] of Object.entries(mesure)) {
      if (couverts !== total) {
        const pct = ((100 * couverts) / total).toFixed(2)
        echecs.push(`${nom}: ${type} ${couverts}/${total} (${pct}%)`)
      }
    }
  }

  if (echecs.length > 0) {
    console.error("coverage: below 100%")
    for (const ligne of echecs) console.error(`  - ${ligne}`)
    process.exit(1)
  }
  console.log(`coverage: 100% (lines, branches, functions) across ${fichiers.size} files`)
} finally {
  rmSync(dossier, { recursive: true, force: true })
}
