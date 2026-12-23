/** guard — le garde-fou, avant chaque outil d'un agent, quel que soit son mode :
 *  peu de règles, sûres. Refusé : un git push forcé sans --force-with-lease.
 *  Demandé à l'utilisateur : ce qui ne se défait pas hors de la machine
 *  (fusionner une PR, publier ou supprimer une release, supprimer une branche ou
 *  un tag du dépôt distant), et modifier un fichier protégé (isProtected :
 *  les tests d'invariants) que la branche n'a pas créé.
 *  Pur, à la langue près (say). Ne connaît pas : git (l'appelant dit si le fichier est de la base),
 *  l'agent, Electron.
 *  Utilisé par : app/controllers/agents. */
import type { VibeLang } from 'shared/bridge';
import type { Verdict } from 'core/agents';
import { say } from 'helpers';

// Les commandes d'une ligne de shell, à leurs séparateurs ; ce qui précède git ou gh (cd, env, distrobox…) sauté. Un
// texte entre guillemets ou un heredoc (un message de commit) n'est pas une commande.
function calls(command: string): string[][] {
  const bare = command.replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2(?=\s|$)/g, ' ').replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, 'texte');
  return bare.split(/&&|\|\||[;|\n&]/).flatMap((part) => {
    const w = part.split(/\s+/).filter(Boolean);
    const at = w.findIndex((x) => /(^|\/)(git|gh)$/.test(x));
    return at < 0 ? [] : [[w[at].replace(/^.*\//, ''), ...w.slice(at + 1)]];
  });
}
// Les arguments de git après ses options globales (-C <dossier>, -c <clé=valeur>…).
function gitArgs(w: string[]): string[] {
  let i = 0;
  while (w[i]?.startsWith('-')) i += w[i] === '-C' || w[i] === '-c' ? 2 : 1;
  return w.slice(i);
}

// Pourquoi la demande, même en auto : ce que l'utilisateur lit dessus.
type What = Record<VibeLang, string>;
const confirm = (what: What): Verdict => ({ key: '', ask: say({
  fr: `${what.fr} ne se défait pas : VibeCoder le fait confirmer dans tous les modes, même en auto.`,
  en: `${what.en} cannot be undone: VibeCoder asks you to confirm it in every mode, even auto.`,
}) });

const GH = new Map<string, What>([
  ['pr merge', { fr: 'Fusionner une PR', en: 'Merging a PR' }],
  ['release create', { fr: 'Publier une release', en: 'Publishing a release' }],
  ['release edit', { fr: 'Modifier une release publiée', en: 'Editing a published release' }],
  ['release delete', { fr: 'Supprimer une release', en: 'Deleting a release' }],
  ['repo delete', { fr: 'Supprimer un dépôt', en: 'Deleting a repository' }],
]);

export function guardCommand(command: string): Verdict {
  for (const [program, ...rest] of calls(command)) {
    if (program === 'gh') {
      const what = GH.get(rest.slice(0, 2).join(' '));
      if (what) return confirm(what);
      continue;
    }
    const [sub, ...args] = gitArgs(rest);
    if (sub !== 'push') continue;
    if (args.some((a) => a === '--force' || /^-[a-z]*f[a-z]*$/.test(a) || /^\+/.test(a))) {
      return { deny: 'git push --force is refused here: use --force-with-lease, which keeps what someone else pushed.' };
    }
    if (args.some((a) => a === '--delete' || a === '-d' || /^:./.test(a) || a === '--mirror')) {
      return confirm({ fr: 'Supprimer une branche ou un tag du dépôt distant', en: 'Deleting a branch or a tag of the remote repository' });
    }
  }
  return null;
}

// Un fichier protégé, d'après son chemin dans le dépôt (en \ sous Windows).
export const isProtected = (rel: string) => /(^|[\\/])tests[\\/]invariants[\\/]/.test(rel);
export const askProtected = (rel: string): Verdict => ({ key: rel, ask: `${say({
  fr: 'Un test d\'invariant d\'avant ce ticket est une règle du projet : VibeCoder fait confirmer sa modification dans tous les modes, même en auto.',
  en: 'An invariant test from before this ticket is a rule of the project: VibeCoder asks you to confirm any change to it in every mode, even auto.',
})} ${rel}` });
