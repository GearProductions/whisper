/** direct — les opérations git que l'appli fait elle-même, sans agent ni
 *  modèle, au clic : aller sur une branche ou la créer (le dossier propre
 *  vérifié par l'appelant), récupérer le distant, Tirer la branche suivie
 *  (--ff-only), Pousser (--force-with-lease, jamais --force), Rebaser (un échec
 *  → git rebase --abort aussitôt).
 *  Une liste fermée de sous-commandes (DIRECT_GIT), aux arguments fixes ou à un
 *  ref sûr (okRef) ; git au dossier du dépôt, derrière le préfixe du projet (sa
 *  box : les hooks y trouvent leurs outils), sans shell (I-27).
 *  Ne connaît pas : VibeCoder, Electron, l'état du dossier.
 *  Utilisé par : app/controllers/ops. */
import { execFile } from 'node:child_process';
import type { VibeLang } from 'shared/bridge';
import { okRef } from 'helpers';

export const DIRECT_GIT = ['fetch', 'switch', 'pull', 'rebase', 'push'] as const;

// Lance argv (sans shell) au dossier `cwd` → son code de sortie (null : pas lancé, tué, trop long) et ses sorties.
export type Launch = (argv: string[], cwd: string) => Promise<{ exit: number | null; stdout: string; stderr: string }>;
// ok, une ligne à montrer, le détail (les commandes et leurs sorties).
export type DirectResult = { ok: boolean; line: string; detail: string };

export const launchFile: Launch = (argv, cwd) => new Promise((resolve) => {
  try {
    execFile(argv[0], argv.slice(1), {
      cwd, timeout: 120_000, maxBuffer: 8 * 1024 * 1024, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    }, (err, stdout, stderr) => resolve({
      exit: !err ? 0 : typeof err.code === 'number' ? err.code : null, stdout: String(stdout), stderr: String(stderr || (err ? err.message : '')),
    }));
  } catch (err) {
    resolve({ exit: null, stdout: '', stderr: err instanceof Error ? err.message : String(err) });   // un dossier qui manque…
  }
});

const TEXT = {
  fr: {
    refused: 'Refusé : branche absente ou nom refusé.', done: 'Fait.', failed: (sub: string) => `git ${sub} a échoué.`,
    fetched: 'Dépôt distant relu.', on: (b: string) => `Sur ${b}.`, pushed: 'Poussée.', rebased: (b: string) => `Rebasée sur ${b}.`,
    aborted: ' (rebase annulé)', notAborted: ' (l’annulation du rebase a échoué aussi)',
  },
  en: {
    refused: 'Refused: branch missing or unsafe.', done: 'Done.', failed: (sub: string) => `git ${sub} failed.`,
    fetched: 'Remote repository read.', on: (b: string) => `On ${b}.`, pushed: 'Pushed.', rebased: (b: string) => `Rebased on ${b}.`,
    aborted: ' (rebase aborted)', notAborted: ' (git rebase --abort failed too)',
  },
};
const isRef = (v: unknown): v is string => typeof v === 'string' && okRef(v);

export function directGit({ dir, prefix, lang, launch = launchFile }: { dir: string; prefix: string[]; lang: VibeLang; launch?: Launch }) {
  const say = TEXT[lang];
  const done: string[] = [];   // le détail : chaque commande et sa sortie
  async function git(sub: (typeof DIRECT_GIT)[number], ...args: string[]) {
    const r = await launch([...prefix, 'git', '-C', dir, sub, ...args], dir);
    const output = `${r.stdout}${r.stderr}`.trim();
    done.push(`$ git ${[sub, ...args].join(' ')}  (exit ${r.exit ?? '-'})${output ? `\n${output}` : ''}`);
    // La première ligne utile (en échec : d'abord l'erreur).
    const first = (r.exit === 0 ? `${r.stdout}\n${r.stderr}` : `${r.stderr}\n${r.stdout}`).split('\n').map((l) => l.trim()).find(Boolean);
    return { ok: r.exit === 0, line: first ?? (r.exit === 0 ? say.done : say.failed(sub)) };
  }
  const result = (ok: boolean, line: string): DirectResult => ({ ok, line, detail: done.splice(0).join('\n\n') });

  return {
    async fetch() {
      const r = await git('fetch', '--prune', 'origin');
      return result(r.ok, r.ok ? say.fetched : r.line);
    },
    // `start` : la créer depuis ce point ; sans lui, une branche qui existe.
    async switchTo(branch: unknown, start?: unknown) {
      if (!isRef(branch) || (start !== undefined && !isRef(start))) return result(false, say.refused);
      const r = await git('switch', ...(start === undefined ? [branch] : ['-c', branch, '--no-track', start]));
      return result(r.ok, r.ok ? say.on(branch) : r.line);
    },
    async pull() {
      const r = await git('pull', '--ff-only', '--autostash');
      return result(r.ok, r.line);
    },
    // La branche suivie est posée au premier envoi. Après un rebase, il faut forcer : jamais ce qu'un autre a poussé,
    // même déjà récupéré ici (--force-if-includes).
    async push() {
      const r = await git('push', '--force-with-lease', '--force-if-includes', '-u', 'origin', 'HEAD');
      return result(r.ok, r.ok ? say.pushed : r.line);
    },
    // Le distant d'abord ; un rebase qui échoue est annulé.
    async rebase(onto: unknown) {
      if (!isRef(onto)) return result(false, say.refused);
      const f = await git('fetch', 'origin');
      if (!f.ok) return result(false, f.line);
      const r = await git('rebase', '--autostash', onto);
      if (r.ok) return result(true, say.rebased(onto));
      const a = await git('rebase', '--abort');
      return result(false, r.line + (a.ok ? say.aborted : say.notAborted));
    },
  };
}
