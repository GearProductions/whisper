/** git — lire un dépôt, sans jamais le modifier : `git` lancé sans shell
 *  (execFile, I-27), 5 s au plus (ou le délai donné), null s'il manque ou
 *  échoue (I-29) ; une liste fermée de sous-commandes en lecture (GIT_READ),
 *  plus `worktree list` seul ; aucun ref ni chemin venu d'ailleurs ne peut
 *  devenir une option ; sans programme externe (--no-ext-diff, --no-textconv),
 *  sans verrou (--no-optional-locks : status ne réécrit pas l'index). Les faits
 *  d'une branche (facts) : son nom, sa base (origin/HEAD, sinon main ou
 *  master), les fichiers changés — sans un chemin que git cite ou qui contient
 *  un caractère de contrôle. exists : un fichier à un ref. Les branches locales
 *  (branches). L'état de Tirer, Pousser et Rebaser (sync). Les fichiers ignorés
 *  d'un dossier (ignored).
 *  Ne connaît pas : VibeCoder, Electron.
 *  Utilisé par : app/controllers (survey, agents, worktrees, recipe). */
import { execFile } from 'node:child_process';
import { okRef } from 'helpers';

// Les seules sous-commandes lancées : toutes en lecture.
export const GIT_READ = ['rev-parse', 'status', 'diff', 'log', 'for-each-ref'] as const;

// Lance git (args[0] : la sous-commande) → sa sortie, ou null.
export type Run = (args: string[]) => Promise<string | null>;

export type GitFacts = {
  branch: string;
  base: string;                // '' : ni origin/HEAD, ni main, ni master
  changed: string[];           // par la branche, et hors de tout commit
  dirty: string[];             // hors de tout commit (status)
  added: string[];             // parmi eux, les nouveaux : pas suivis (??) ou ajoutés (A)
};

// git -C <dir> --no-optional-locks <args> : sans shell, `timeout` ms, null en cas
// d'échec ; une sous-commande hors de GIT_READ n'est pas lancée, sauf
// `worktree list` (worktree seul : add, remove, prune… écrivent).
export function gitRun(dir: string, timeout = 5000): Run {
  return (args) => new Promise((resolve) => {
    const ok = (GIT_READ as readonly string[]).includes(args[0]) || (args[0] === 'worktree' && args[1] === 'list');
    if (!ok) return resolve(null);
    try {
      execFile('git', ['-C', dir, '--no-optional-locks', ...args], { timeout, maxBuffer: 64 * 1024 * 1024, windowsHide: true },
        (err, stdout) => resolve(err ? null : stdout));
    } catch {
      resolve(null);   // un argument que execFile refuse d'emblée
    }
  });
}

// Un ref : okRef ; un chemin : ni « - » en tête, ni NUL.
const okPath = (path: string) => path !== '' && !path.startsWith('-') && !path.includes('\0');
const NO_PROGRAM = ['--no-ext-diff', '--no-textconv'];
// Un chemin que git rend cité (« "… ») ou qui contient un caractère de contrôle
// (saut de ligne…) : écarté, il finirait dans un message à l'agent.
const plainPath = (path: string) => path !== '' && !path.startsWith('"') && !/[\0-\x1f\x7f]/.test(path);
// status -z : « XY chemin », suivi du chemin d'origine pour un renommage ou une copie (sauté) ;
// les chemins hors de plainPath écartés.
function statusEntries(out: string): { xy: string; path: string }[] {
  const tokens = out.split('\0');
  const entries: { xy: string; path: string }[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].length < 4) continue;
    const [xy, path] = [tokens[i].slice(0, 2), tokens[i].slice(3)];
    if (plainPath(path)) entries.push({ xy, path });
    if (/[RC]/.test(xy)) i++;
  }
  return entries;
}

// Un ref ou un chemin refusé : null sans lancer git ; --end-of-options là où git le permet.
export function gitReader(run: Run) {
  const known = async (ref: string) => (await run(['rev-parse', '--verify', '--quiet', '--end-of-options', ref])) !== null;
  const base = async () => (await run(['rev-parse', '--abbrev-ref', 'origin/HEAD']))?.trim()
    || ((await known('main')) ? 'main' : (await known('master')) ? 'master' : '');
  const count = async (range: string) => {
    const out = await run(['log', '--format=%H', ...NO_PROGRAM, '--end-of-options', range, '--']);
    return out === null ? null : out.split('\n').filter(Boolean).length;
  };
  return {
    base,
    async facts(): Promise<GitFacts | null> {
      const branch = (await run(['rev-parse', '--abbrev-ref', 'HEAD']))?.trim();
      if (!branch) return null;
      const from = await base();
      const [diff, status] = await Promise.all([
        from ? run(['diff', '--name-only', '-z', '-M', ...NO_PROGRAM, '--end-of-options', `${from}...HEAD`, '--']) : null,
        run(['status', '--porcelain', '-z', '--untracked-files=all']),
      ]);
      const entries = statusEntries(status ?? '');
      return {
        branch, base: from,
        changed: [...new Set([...(diff ?? '').split('\0').filter(plainPath), ...entries.map((e) => e.path)])],
        dirty: entries.map((e) => e.path),
        added: entries.filter((e) => /^\?\?|A/.test(e.xy)).map((e) => e.path),
      };
    },
    // `path` (relatif au dépôt) est dans l'arbre de `ref`.
    exists: async (ref: string, path: string) => okRef(ref) && okPath(path) && known(`${ref}:${path}`),
    async branches(): Promise<string[] | null> {
      const out = await run(['for-each-ref', '--format=%(refname:short)', 'refs/heads/']);
      return out === null ? null : out.split('\n').filter((name) => name && okRef(name));
    },
    // behind, ahead : par rapport à la branche suivie (null : aucune) ; baseAhead : les commits de la base absents de HEAD.
    async sync(from: string) {
      const [behind, ahead, baseAhead] = await Promise.all([
        count('HEAD..@{u}'), count('@{u}..HEAD'), okRef(from) ? count(`HEAD..${from}`) : null]);
      return { behind, ahead, baseAhead };
    },
    // Les fichiers de `dir` (relatif au dépôt) que git ignore, un par un.
    async ignored(dir: string): Promise<string[] | null> {
      if (!okPath(dir)) return null;
      const out = await run(['status', '--porcelain', '-z', '--ignored', '--untracked-files=all', '--', dir]);
      return out === null ? null : statusEntries(out).filter((e) => e.xy === '!!').map((e) => e.path);
    },
  };
}
