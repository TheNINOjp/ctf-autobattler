// npm run audio:check — lists which audio slots have files in public/audio/ and which are still empty,
// and flags files in public/audio/ that no slot uses (usually a typo in the file name).
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { AUDIO_MANIFEST, manifestFiles } from "../src/audio/manifest.js";

const root = fileURLToPath(new URL("../public/audio/", import.meta.url));
const AUDIO_EXT = /\.(mp3|wav|ogg|m4a|opus|flac)$/i;

let ready = 0;
const rows = [];
for (const [key, slot] of Object.entries(AUDIO_MANIFEST)) {
  const have = slot.files.filter((f) => existsSync(join(root, f)));
  if (have.length) ready++;
  rows.push(`${have.length ? "✓" : "·"} ${key.padEnd(24)} ${have.length}/${slot.files.length}  ${slot.files.join(", ")}`);
}
console.log(rows.join("\n"));
console.log(`\n${ready}/${Object.keys(AUDIO_MANIFEST).length} slots have at least one file.`);

const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
const known = new Set(manifestFiles());
const extra = walk(root).map((p) => relative(root, p).replaceAll("\\", "/")).filter((p) => AUDIO_EXT.test(p) && !known.has(p));
if (extra.length) {
  console.log("\nFiles no slot uses (rename them or add them to src/audio/manifest.js):");
  for (const p of extra) console.log("  " + p);
}
