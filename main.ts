// Tumbleworks hand-in program: copies game/ and screenshots/ from this
// repository into the output directory and writes dossier.json with the
// vendored buildDossier library. Node standard library only.
import { cpSync, mkdirSync, existsSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError } from "./vendor/makefun-game.ts";
import type { DossierCaps } from "./vendor/makefun-game.ts";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

// Create the output directory if missing. Never delete or empty it.
mkdirSync(outDir, { recursive: true });

const gameDir = join(here, "game");
const shotsDir = join(here, "screenshots");

if (existsSync(gameDir)) {
  cpSync(gameDir, join(outDir, "game"), { recursive: true });
}
if (existsSync(shotsDir)) {
  cpSync(shotsDir, join(outDir, "screenshots"), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(outDir, caps);
  writeFileSync(join(outDir, "dossier.json"), dossier);
} catch (err) {
  if (err instanceof DossierError) {
    console.error("DossierError: " + err.message);
    process.exit(1);
  }
  throw err;
}
