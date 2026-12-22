/** runner — les commandes qui lancent le projet d'un agent (onglet Processus
 *  de VibeCoder), lues dans son fichier du projet (`{ commands: [{ name, run,
 *  cwd? }], shell?, prefix?, setup?, worktree?: { create?, remove?, dir? } }`,
 *  écrit par l'utilisateur ou par l'agent à sa demande). Une commande se
 *  désigne par son rang ou son nom dans ce fichier, jamais par un texte : son
 *  argv est le préfixe (commandPrefix : celui du fichier, sinon le réglage
 *  vibeCommandPrefix, sinon la box de l'agent si sa commande passe par
 *  `distrobox enter <box> --`), puis le shell du fichier (`bash -ic` par
 *  défaut : alias et fonctions de l'utilisateur ; seule exception à I-27,
 *  limitée à ces commandes et à la recette). La fin d'un journal, sans couleurs.
 *  Ne connaît pas : le disque, les processus, Electron.
 *  Utilisé par : app/controllers (processes, recipe, ops), core/runner/recipe. */
import { splitCommand } from 'helpers';

export type ProjectCommand = { name: string; run: string; cwd?: string };
export type Project = {
  commands: ProjectCommand[]; shell: string[]; prefix?: string;
  setup?: string[]; worktree?: { create?: string; remove?: string; dir?: string };
};

export const DEFAULT_SHELL = ['bash', '-ic'];
const NAME = /^[A-Za-z0-9](?:[\w. -]{0,38}[\w.-])?$/;   // il nomme un fichier : <nom>.log ; des espaces au milieu
const RUN_MAX = 4000;
const okText = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= max && !v.includes('\0');

// Le fichier du projet (JSON) → ses commandes valides, dans leur ordre (une
// entrée mal formée ou un nom déjà vu : ignorés), et ses autres clés valides
// (une valeur mal formée : ignorée, comme absente) ; null s'il manque ou n'est
// pas un objet à liste `commands`.
export function parseProject(text: string | null | undefined): Project | null {
  let raw: unknown;
  try { raw = JSON.parse(text ?? ''); } catch { return null; }
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { commands?: unknown }).commands)) return null;
  const { commands, shell, prefix, setup, worktree } = raw as Record<string, unknown> & { commands: unknown[] };
  const names = new Set<string>();
  const list = commands.flatMap((c): ProjectCommand[] => {
    const { name, run, cwd } = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
    if (typeof name !== 'string' || !NAME.test(name) || names.has(name) || !okText(run, RUN_MAX)
      || (cwd !== undefined && !okText(cwd, 1000))) return [];
    names.add(name);
    return [cwd === undefined ? { name, run } : { name, run, cwd }];
  });
  const okShell = Array.isArray(shell) && shell.length > 0 && shell.length <= 5 && shell.every((s) => okText(s, 200));
  const own = typeof prefix === 'string' && prefix.length <= 1000 && !prefix.includes('\0') ? { prefix } : {};
  // setup : une liste ordonnée, gardée entière ou pas du tout (une étape qui manque fausserait la suite).
  const okSetup = Array.isArray(setup) && setup.length > 0 && setup.every((s) => okText(s, RUN_MAX));
  const w = (worktree && typeof worktree === 'object' ? worktree : {}) as Record<string, unknown>;
  const recipe = Object.fromEntries((['create', 'remove', 'dir'] as const)
    .filter((k) => okText(w[k], k === 'dir' ? 1000 : RUN_MAX)).map((k) => [k, w[k] as string]));
  return {
    commands: list, shell: okShell ? shell as string[] : DEFAULT_SHELL, ...own,
    ...(okSetup ? { setup: setup as string[] } : {}),
    ...(Object.keys(recipe).length ? { worktree: recipe } : {}),
  };
}

// `distrobox enter <box> … --` en tête de la commande de l'agent : ce préfixe ; sinon [].
export function boxPrefix(agentCommand: unknown): string[] {
  const argv = splitCommand(agentCommand);
  const end = argv.indexOf('--');
  return /(^|[\\/])distrobox$/.test(argv[0] ?? '') && argv[1] === 'enter' && end > 1 ? argv.slice(0, end + 1) : [];
}

// Ce qui précède une commande lancée pour le projet (ses commandes, git) : le
// `prefix` du fichier du projet s'il en a un ('' : aucun) ; sinon le réglage
// vibeCommandPrefix s'il n'est pas vide ; sinon la box de l'agent (boxPrefix).
export function commandPrefix(project: Project | null, setting: unknown, agentCommand: unknown): string[] {
  if (project?.prefix !== undefined) return splitCommand(project.prefix);
  const own = splitCommand(setting);
  return own.length ? own : boxPrefix(agentCommand);
}

// La commande au rang `index` du fichier (un entier, rien d'autre) : son nom,
// son argv (préfixe, shell, la commande), son dossier tel qu'écrit ; sinon null.
export function commandAt(project: Project | null, index: unknown, agentCommand: unknown, setting: unknown = '') {
  const c = project && Number.isInteger(index) ? project.commands[index as number] : undefined;
  return c ? { name: c.name, argv: [...commandPrefix(project, setting, agentCommand), ...project!.shell, c.run], cwd: c.cwd } : null;
}

// Les `lines` dernières lignes d'un journal, sans séquences ANSI (couleurs) ;
// une ligne réécrite par \r (barre de progression) : son dernier état. Un
// `bash -i` sans terminal s'en plaint à chaque commande : ces lignes n'y sont pas.
const NO_TERMINAL = /^bash: .*(ioctl|job control|contrôle de tâche)/i;
export function logTail(text: string, lines: number): string {
  const clean = text.replace(/\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '').split('\n')
    .map((l) => l.replace(/\r+$/, '').split('\r').at(-1)!).filter((l) => !NO_TERMINAL.test(l));
  if (clean.at(-1) === '') clean.pop();
  return clean.slice(-lines).join('\n');
}
