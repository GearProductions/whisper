/** processes — les commandes qui lancent le projet d'un agent (onglet
 *  Processus, et l'outil `process` de l'agent) : lues dans le fichier du projet
 *  (<dossier du parent>/.vibecoder/project.json, core/runner), que git ignore
 *  (.git/info/exclude), lancées dans le dossier de l'agent, détachées et
 *  marquées (technicals/process), leur sortie dans <sorties>/run/<nom>.log. Une
 *  commande ne tourne qu'à un endroit de la famille : lancée ailleurs, l'écran
 *  demande avant de l'y arrêter ; l'outil de l'agent le lui dit. Une commande
 *  retirée du fichier est arrêtée.
 *  La page ne donne qu'un rang du dernier relevé, l'agent un nom : jamais un
 *  texte à lancer.
 *  Ne connaît pas : la page (seulement ce que demande controllers/survey).
 *  Utilisé par : controllers (survey, tools, recipe, ops, agents), app/lifecycle. */
import fs from 'node:fs';
import path from 'node:path';
import { dialog } from 'electron';
import type { VibeProcess, VibeRecipe } from 'shared/bridge';
import type { AgentConfig } from 'core/agents';
import { agentList, type Config } from 'core/config';
import { branchOf, familyOwner, heldBy } from 'core/family';
import { commandAt, commandPrefix, logTail, parseProject, projectPath, withExclude, type Project } from 'core/runner';
import { say } from 'helpers';
import { findEditor } from 'technicals/editor';
import { createProcesses, readTail, writeNew } from 'technicals/process';
import { agentOutPath } from 'app/settings';
import { prepare, recipeView } from './recipe';

const LOG_BYTES = 32 * 1024;   // la fin du journal lue à chaque relevé…
const LOG_LINES = 200;         // … et ses dernières lignes, à l'écran
const READ_MAX = 1024 * 1024;  // un fichier plus gros n'est pas lu
// « Modifier les commandes » sans fichier : un exemple, à remplacer.
const EXAMPLE = `${JSON.stringify({ commands: [{ name: 'dev', run: 'npm run dev' }] }, null, 2)}\n`;

export type ProcessOp = 'start' | 'stop' | 'restart';

const procs = createProcesses();
const key = (agentId: string, name: string) => `${agentId}/${name}`;
const logOf = (agentId: string, name: string) => path.join(agentOutPath(agentId), 'run', `${name}.log`);

// Un fichier ordinaire (pas un lien) d'au plus READ_MAX octets : son texte ; null s'il manque ou ne se lit pas.
export function readFile(file: string): string | null {
  try {
    const st = fs.lstatSync(file);
    return st.isFile() && st.size <= READ_MAX ? fs.readFileSync(file, 'utf8') : null;
  } catch { return null; }
}

// Les dossiers dont l'exclusion a été écrite dans la session.
const excluded = new Set<string>();

// Le fichier du projet du dossier `home` ; à sa première lecture, .vibecoder/ ajouté à .git/info/exclude (la copie
// principale : .git est un dossier).
export function projectFile(home: string) {
  if (!excluded.has(home)) {
    excluded.add(home);
    try {
      if (fs.statSync(path.join(home, '.git')).isDirectory()) {
        const exclude = path.join(home, '.git', 'info', 'exclude');
        const next = withExclude(fs.existsSync(exclude) ? fs.readFileSync(exclude, 'utf8') : null);
        if (next !== null) {
          fs.mkdirSync(path.dirname(exclude), { recursive: true });
          fs.writeFileSync(exclude, next);
        }
      }
    } catch { /* pas de .git, ou illisible : rien (I-29) */ }
  }
  return projectPath(home);
}

// Le dossier du parent de la famille de `agent` ; null : un enfant dont le parent est parti, il n'a pas de projet.
export const homeOf = (agent: AgentConfig, cfg: Config) => familyOwner(agent, agentList(cfg))?.dir ?? null;
export const familyFile = (agent: AgentConfig, cfg: Config) => {
  const home = homeOf(agent, cfg);
  return home ? projectFile(home) : null;
};
// Le projet du dossier `home` ; null sans fichier valide.
export const projectAt = (home: string) => parseProject(readFile(projectFile(home)));
const projectOf = (agent: AgentConfig, cfg: Config): Project | null => {
  const file = familyFile(agent, cfg);
  return file ? parseProject(readFile(file)) : null;
};

// Ce qui précède git pour cet agent : comme ses commandes (core/runner, commandPrefix).
export const agentPrefix = (agent: AgentConfig, cfg: Config) =>
  commandPrefix(projectOf(agent, cfg), cfg.vibeCommandPrefix, cfg.agentCommand);

const isRunning = (agentId: string, name: string) => procs.state(key(agentId, name))?.status === 'running';
// L'agent de la famille, lui excepté, où `name` tourne.
const holderOf = (agent: AgentConfig, cfg: Config, name: string) => heldBy(name, agent, agentList(cfg), isRunning);

// L'état des commandes de l'agent ; celles que le fichier n'a plus, arrêtées.
export function processView(agent: AgentConfig, cfg: Config): { processes: VibeProcess[]; projectFile: boolean; setup: boolean; recipe: VibeRecipe | null } {
  const file = familyFile(agent, cfg);
  const p = projectOf(agent, cfg);
  const names = new Set(p?.commands.map((c) => c.name));
  for (const k of procs.keys()) {
    if (k.startsWith(`${agent.id}/`) && !names.has(k.slice(agent.id.length + 1)) && procs.state(k)?.status === 'running') void procs.stop(k);
  }
  return {
    projectFile: !!file && fs.existsSync(file),
    setup: !!p?.setup,
    recipe: recipeView(agent, cfg),
    processes: (p?.commands ?? []).map((c) => {
      const s = procs.state(key(agent.id, c.name));
      return {
        name: c.name, run: c.run, status: s?.status ?? 'stopped', since: s?.since ?? null, exit: s?.exit ?? null,
        log: logTail(readTail(logOf(agent.id, c.name), LOG_BYTES), LOG_LINES),
      };
    }),
  };
}

// Lance, arrête ou relance la commande `name` du fichier du projet ; rend ce qui l'empêche, sinon null.
export async function processOp(agent: AgentConfig, cfg: Config, name: string, op: ProcessOp): Promise<string | null> {
  const p = projectOf(agent, cfg);
  const c = commandAt(p, p?.commands.findIndex((x) => x.name === name) ?? -1, cfg.agentCommand, cfg.vibeCommandPrefix);
  if (!c) return `no command named "${name}" in the project file`;
  const holder = op === 'stop' ? null : holderOf(agent, cfg, name);
  if (holder) return `"${name}" already runs in ${holder.name}`;
  if (op !== 'start') await procs.stop(key(agent.id, name));
  if (op !== 'stop') procs.start(key(agent.id, name), { argv: c.argv, cwd: path.resolve(agent.dir, c.cwd ?? '.'), log: logOf(agent.id, name) });
  return null;
}

// Ce que demande la page : 'edit' (le fichier du projet dans l'éditeur), 'setup' (préparer le projet, sans l'attendre),
// ou une commande par son rang dans le dernier relevé (`shown`), qui doit être celle du fichier à ce rang.
export async function processAction(agent: AgentConfig, cfg: Config, op: unknown, index: unknown, shown: VibeProcess[]) {
  const file = familyFile(agent, cfg);
  if (!file) return;
  const open = (f: string) => { if (fs.existsSync(f)) findEditor(cfg.editorCommand)?.openFile(f); };
  if (op === 'edit') {
    writeNew(file, EXAMPLE);
    return open(file);
  }
  const p = projectOf(agent, cfg);
  if (op === 'setup') {
    if (p?.setup) void prepare(agent, cfg);
    return;
  }
  const name = Number.isInteger(index) ? p?.commands[index as number]?.name : undefined;
  if (!name || shown[index as number]?.name !== name) return;
  if (op === 'log') return open(logOf(agent.id, name));
  if (op !== 'start' && op !== 'stop' && op !== 'restart') return;
  const holder = op === 'stop' ? null : holderOf(agent, cfg, name);
  if (holder) {
    const where = branchOf(holder.dir, readFile) ?? holder.name;
    const { response } = await dialog.showMessageBox({
      type: 'question', buttons: say({ fr: ['Non', 'Arrêter et lancer ici'], en: ['No', 'Stop it and run it here'] }), defaultId: 0, cancelId: 0,
      message: say({ fr: `${name} tourne dans ${where} : l'arrêter et le lancer ici ?`, en: `${name} is running in ${where}: stop it and run it here?` }),
    });
    if (response !== 1) return;
    await procs.stop(key(holder.id, name));
  }
  await processOp(agent, cfg, name, op);
}

// À la sortie : tout ce qui a été lancé, arrêté (SIGKILL après 5 s).
export const stopProcesses = () => procs.stopAll();
export const processesRunning = () => procs.running();

// Un agent retiré : ses commandes, arrêtées (elles tourneraient en double).
export const stopAgentProcesses = (agentId: string) => {
  for (const k of procs.keys()) if (k.startsWith(`${agentId}/`)) void procs.stop(k);
};
