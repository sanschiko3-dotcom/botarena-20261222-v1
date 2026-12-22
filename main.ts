// BotArena hand-in program.
//
// Copies the static arena (game/) and its screenshots into
// MAKEFUN_OUTPUT_DIR and writes dossier.json describing the entry.
// No network, no timestamps: same repo in, byte-identical output out.

import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const repoDir = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? ".";
mkdirSync(outputDir, { recursive: true });

for (const part of ["game", "screenshots"]) {
  const source = join(repoDir, part);
  if (existsSync(source)) {
    cpSync(source, join(outputDir, part), { recursive: true });
  }
}

function listFiles(dir: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(...listFiles(path));
    else found.push(relative(outputDir, path));
  }
  return found;
}

const dossier = {
  name: "BotArena",
  summary:
    "Replayable sealed-bid duel arena for autonomous bots: 30 orders, " +
    "24 capacity each, cost 3/unit, lowest valid bid wins, Seat A wins " +
    "ties, every sequence played twice with seats swapped.",
  entry: "game/index.html",
  files: listFiles(outputDir)
    .sort()
    .map((file) => ({
      path: file,
      sha256: createHash("sha256")
        .update(readFileSync(join(outputDir, file)))
        .digest("hex"),
    })),
};

writeFileSync(join(outputDir, "dossier.json"), JSON.stringify(dossier, null, 2) + "\n");
console.log(`BotArena dossier written: ${dossier.files.length} files`);
