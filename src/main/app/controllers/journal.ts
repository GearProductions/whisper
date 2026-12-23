/** journal — le journal de chaque branche des projets de l'appli, gardé dans
 *  <artefacts du projet>/journal/<branche>.jsonl : ce qu'ont fait l'agent et ses
 *  sous-agents (core/journal), relevé dans la même lecture que les métriques.
 *  Une transcription effacée par Claude Code y laisse ses événements (I-65).
 *  Un projet : la racine du dépôt d'un agent de l'appli, et les worktrees rangés
 *  à côté (<dépôt>-worktrees/), même supprimés depuis. Aucun lien suivi ; un
 *  journal qui ne se lit pas n'est jamais remplacé.
 *  Ne connaît pas : quand relever (controllers/metrics), ce qu'en montre le
 *  panneau. Utilisé par : controllers (metrics, panels, tools). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AgentConfig } from 'core/agents';
import { agentList, type Config } from 'core/config';
import { branchOf } from 'core/family';
import { digest, journalReader, readEvents, withEvents, type JournalEvent } from 'core/journal';
import { projectRoot } from 'core/metrics';
import { branchPath, JOURNAL_DIR, noLinkPath } from 'core/vibecoder';
import { projectArtifactsPath } from './artifacts';
import { readFile } from './processes';

const MAX = 2_000_000;   // au-delà, les lectures puis les plus anciens partent
const lstat = (p: string) => fs.lstatSync(p, { throwIfNoEntry: false });

// Le même chemin pour le même dossier : /home/x et /var/home/x sont un seul home (un lien, ou deux montages dans un
// conteneur), et Claude Code écrit l'un ou l'autre.
const home = os.homedir();
const same = (p: string) => {
  try { const a = fs.statSync(home), b = fs.statSync(p); return a.ino === b.ino && a.dev === b.dev; } catch { return false; }
};
const aliases = [`/var${home}`, home.replace(/^\/var(?=\/)/, '')].filter((p) => p !== home && same(p));
const tidy = (p: string) => {
  const alias = aliases.find((a) => p.startsWith(a + path.sep));
  return alias ? home + p.slice(alias.length) : p;
};

export type JournalProjects = Map<string, string>;   // la racine d'un projet → son dossier d'artefacts
export const journalProjects = (cfg: Config): JournalProjects =>
  new Map(agentList(cfg).map((a) => [tidy(projectRoot(a.dir)), projectArtifactsPath(a.dir)]));

const fileOf = (branch: string | null) => branchPath(`${JOURNAL_DIR}/{branch}.jsonl`, branch);
// null : pas de journal (ni lien) ; un journal illisible lance.
const read = (artifacts: string, rel: string) => {
  const file = noLinkPath(artifacts, rel, lstat);
  return file && fs.readFileSync(file, 'utf8');
};

// Les événements d'une transcription, ajoutés au journal `rel` ; lance s'il ne se lit ou ne s'écrit pas.
function keep(folder: string, rel: string, events: JournalEvent[]) {
  fs.mkdirSync(path.join(folder, JOURNAL_DIR), { recursive: true });
  if (!noLinkPath(folder, JOURNAL_DIR, lstat)) return;
  const kept = read(folder, rel);
  const text = withEvents(kept, events, MAX);
  if (text === kept) return;
  const file = path.join(folder, rel);
  fs.rmSync(`${file}.tmp`, { force: true });   // un lien posé là, compris
  fs.writeFileSync(`${file}.tmp`, text, { flag: 'wx' });
  fs.renameSync(`${file}.tmp`, file);
}

// Le journal d'une transcription, lue ligne à ligne : ours, un projet de l'appli (undefined : pas encore su) ; root, la
// racine de son projet ; save : ses événements écrits dans le journal de chaque branche. line et save lancent.
export function journalOf(projects: JournalProjects, src: string, who: string) {
  let folder: string | undefined;
  let reader: ReturnType<typeof journalReader> | null = null;
  const log = {
    ours: undefined as boolean | undefined,
    root: undefined as string | undefined,
    line(text: string) {
      if (log.ours === undefined) {
        const cwd = /"cwd":("(?:[^"\\]|\\.)*")/.exec(text)?.[1];
        if (!cwd) return;
        const dir = tidy(JSON.parse(cwd) as string);
        log.root = projectRoot(dir);
        folder = projects.get(log.root);
        log.ours = !!folder;
        const short = (file: string) => {
          const rel = path.relative(dir, tidy(file));
          return rel.startsWith('..') || path.isAbsolute(rel) ? tidy(file).replace(home, '~') : rel;
        };
        if (folder) reader = journalReader(src, who, short);
      }
      reader?.line(text);
    },
    save() {
      let failed: unknown;
      for (const [branch, events] of reader?.done() ?? []) {
        // ponytail: un sous-agent isolé dans sa copie a sa propre branche (worktree-agent-…) : pas de journal (dit dans la note) ; rattacher à la branche du parent si on s'en sert
        const rel = branch.startsWith('worktree-agent-') ? null : fileOf(branch);
        if (!rel || !folder) continue;
        try { keep(folder, rel, events); } catch (err) { failed = err; }   // les autres branches, quand même
      }
      if (failed) throw failed;
    },
  };
  return log;
}

// Le journal de la branche de l'agent : son fichier et son texte ('' : rien encore) ; null sans branche.
export function branchJournal(agent: AgentConfig): { file: string; text: string } | null {
  const rel = fileOf(branchOf(agent.dir, readFile));
  const folder = projectArtifactsPath(agent.dir);
  if (!rel) return null;
  let text: string | null = null;
  try { text = read(folder, rel); } catch { /* illisible en ce moment */ }
  return { file: path.join(folder, rel), text: text ?? '' };
}

export function journalDigest(agent: AgentConfig): string {
  const j = branchJournal(agent);
  return j ? digest(readEvents(j.text), j.file) : 'This folder is on no branch.';
}
