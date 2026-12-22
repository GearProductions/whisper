/** guard — le garde-fou, avant chaque outil d'un agent, quel que soit son mode :
 *  peu de règles, sûres. Refusé : un git push forcé sans --force-with-lease.
 *  Demandé à l'utilisateur : ce qui ne se défait pas hors de la machine
 *  (fusionner une PR, publier ou supprimer une release, supprimer une branche ou
 *  un tag du dépôt distant), et modifier un fichier protégé (isProtected :
 *  les tests d'invariants) que la branche n'a pas créé.
 *  Pur. Ne connaît pas : git (l'appelant dit si le fichier est de la base),
 *  l'agent, Electron.
 *  Utilisé par : app/controllers/agents. */
import type { Verdict } from 'core/agents';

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

export function guardCommand(command: string): Verdict {
  for (const [program, ...rest] of calls(command)) {
    if (program === 'gh') {
      const what = rest.slice(0, 2).join(' ');
      if (/^(pr merge|release (create|delete|edit)|repo delete)$/.test(what)) return { ask: `gh ${what} : à confirmer, cela ne se défait pas.`, key: '' };
      continue;
    }
    const [sub, ...args] = gitArgs(rest);
    if (sub !== 'push') continue;
    if (args.some((a) => a === '--force' || /^-[a-z]*f[a-z]*$/.test(a) || /^\+/.test(a))) {
      return { deny: 'git push --force is refused here: use --force-with-lease, which keeps what someone else pushed.' };
    }
    if (args.some((a) => a === '--delete' || a === '-d' || /^:./.test(a) || a === '--mirror')) {
      return { ask: 'git push qui supprime une branche ou un tag du dépôt distant : à confirmer.', key: '' };
    }
  }
  return null;
}

// Un fichier protégé, d'après son chemin dans le dépôt (en \ sous Windows).
export const isProtected = (rel: string) => /(^|[\\/])tests[\\/]invariants[\\/]/.test(rel);
export const askProtected = (rel: string): Verdict => (
  { ask: `Test d'invariant d'avant ce ticket : ${rel}. Le modifier change une règle du projet.`, key: rel });
