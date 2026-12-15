#!/usr/bin/env node
// measure — le script du skill mesure : lit sa ligne (parseArgs) ; les
// transcriptions de Claude Code du dépôt et de ses worktrees
// (<CLAUDE_CONFIG_DIR ou ~/.claude>/projects/<dossier>/**/*.jsonl, sous-agents
// compris), en lecture seule, ligne par ligne (parseLine) ; la liste des tickets
// de référence, rapport/references.txt du dossier d'artefacts, lue sans jamais
// l'écrire ; measure, withGaps, renderPage ; écrit rapport/gains.html du dossier
// d'artefacts, le seul fichier écrit, réécrit à chaque passage. Aucun programme
// lancé, aucun appel réseau. Usage : code 2.
// Ne connaît pas : TypeScript, l'appli, git (le dépôt et la branche de base lui
// sont donnés).
// Utilisé par : le skill mesure (node "${CLAUDE_SKILL_DIR}/../../bin/measure.mjs") ;
// ses tests (tests/cli/measure.test.ts, tests/invariants/).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { measure, parseArgs, parseLine, parseReferences, pathSpellings, transcriptDirs, withGaps } from './measure-calc.mjs';
import { renderPage } from './measure-page.mjs';

const args = parseArgs(process.argv.slice(2));
if (args.usage) {
  process.stderr.write(`${args.usage}\n`);
  process.exit(2);
}

const readOrNull = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };
const since = args.since ? Date.parse(args.since) : 0;

// Les .jsonl de chaque dossier, sous-agents compris (un lien n'est jamais suivi) ; un fichier plus vieux que --depuis n'a rien à donner.
const files = [];
const projects = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
let names = [];
try { names = fs.readdirSync(projects); } catch { /* aucun dossier de transcriptions : une page vide */ }
// Le chemin du dépôt sous ses deux écritures : tel quel, et réécrit entre le dossier personnel et son chemin réel
// (/home/… et /var/home/…) : Claude Code range les transcriptions d'après le chemin par lequel il a été lancé.
const repo = path.resolve(args.project);
const home = os.homedir();
let realHome = home;
try { realHome = fs.realpathSync(home); } catch { /* pas de dossier personnel lisible : une seule écriture */ }
for (const name of new Set(pathSpellings(repo, home, realHome, path.sep).flatMap((r) => transcriptDirs(names, r)))) {
  const dir = path.join(projects, name);
  for (const e of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const file = path.join(e.parentPath, e.name);
    if (e.isFile() && e.name.endsWith('.jsonl') && fs.statSync(file).mtimeMs >= since) files.push(file);
  }
}

// Ligne par ligne : une transcription pèse des dizaines de Mo.
const lines = [];
for (const file of files) {
  const input = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const text of input) {
    const line = parseLine(text);
    if (line) lines.push(line);
  }
}

const references = parseReferences(readOrNull(path.join(args.artifacts, 'rapport', 'references.txt')));
const rows = withGaps(measure(lines, args.since), references, args.base);
const html = renderPage(rows, { measuredAt: new Date().toISOString().slice(0, 10), base: args.base, references });
fs.mkdirSync(path.join(args.artifacts, 'rapport'), { recursive: true });
fs.writeFileSync(path.join(args.artifacts, 'rapport', 'gains.html'), html);
console.log(`${rows.length} branch(es) measured: ${path.join(args.artifacts, 'rapport', 'gains.html')}`);
