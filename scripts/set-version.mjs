// Writes the release's version into the extension's manifest (open20-release's prepare step; it writes package.json).
// Only its "version" line: the rest keeps its format.
import fs from "node:fs";

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) throw new Error(`versión inválida: ${version}`);
const file = "extension/manifest.json";
const text = fs.readFileSync(file, "utf8");
const next = text.replace(/("version":\s*)"[^"]*"/, `$1"${version}"`);
if (next === text && !text.includes(`"version": "${version}"`)) throw new Error(`sin "version" en ${file}`);
fs.writeFileSync(file, next);
