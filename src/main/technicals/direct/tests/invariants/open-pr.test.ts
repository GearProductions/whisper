// Invariant de la PR ouverte sans modèle (openPr). Protégé : si un test échoue,
// corriger le code.
//   Note 0.16.0 docs/tickets/feat/0.16.0-ci-pr-sans-modele.md, « Ce que ça ne
//   doit pas faire » : « Modifier le dépôt ou GitHub hors de la liste fermée de
//   commandes, aux arguments fixes (I-39) : jamais git push --force, jamais une
//   fusion » ; « La liste des commandes directes gagne git push -u origin HEAD
//   et gh pr create, et rien d'autre ». SPEC I-39, F-114. Ici : les commandes
//   que lance openPr, leurs arguments, et les refus sans rien lancer. La liste
//   elle-même : direct.test.ts.
// Un Launch qui relève ce qu'on lancerait, sans rien lancer (le banc de
// direct.test.ts).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { DIRECT_GH, DIRECT_GIT, directRunner, type Launch } from 'technicals/direct';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vibecoder-open-pr-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
const DIR = path.join(tmp, 'depot');
const OUT = path.join(tmp, 'sorties');
const PREFIX = ['distrobox', 'enter', 'dev', '--'];
const PUSH = [...PREFIX, 'git', '-C', DIR, 'push', '-u', 'origin', 'HEAD'];
const PR = { title: '0.16.0 : Un essai', body: '## Ce que ça fait\n\n- --delete-branch $(touch pwned)\n\nCloses #12\n', base: 'main', branch: 'feat/x' };

// Ce qu'on aurait lancé. Par défaut : aucune PR pour la branche (gh pr view
// échoue), le push et la création réussissent ; `exit` change un code de sortie.
function recorder(exit = (argv: string[]) => (argv.includes('view') ? 1 : 0)) {
  const calls: string[][] = [];
  const launch: Launch = async (argv) => {
    calls.push(argv);
    const created = argv.includes('create');
    return { exit: exit(argv), stdout: created ? 'https://github.com/o/r/pull/9\n' : '', stderr: '' };
  };
  return { calls, runner: directRunner({ dir: DIR, out: OUT, prefix: PREFIX, launch }) };
}

// La sous-commande d'un appel : `git <sub>` (après -C <dépôt>) ou `gh <a> <b>`.
const subOf = (argv: string[]) => {
  const rest = argv.slice(PREFIX.length);
  return rest[0] === 'git' ? `git ${rest[3]}` : `gh ${rest[1]} ${rest[2]}`;
};

describe('openPr : la liste fermée, aux arguments fixes', () => {
  it('le push est git -C <dépôt> push -u origin HEAD, une seule fois, jamais forcé', async () => {
    const { calls, runner } = recorder();

    await runner.openPr(PR);

    // un seul push, aux arguments fixes
    expect(calls.filter((a) => a.includes('push'))).toEqual([PUSH]);
    // jamais --force, ni --force-with-lease (réservé au clic sur Pousser)
    expect(calls.flat().filter((a) => a.startsWith('--force'))).toEqual([]);
  });

  it('aucune PR pour la branche : gh pr create --base --head --title --body-file <sorties>/pr-body.md, rien d’autre', async () => {
    const { calls, runner } = recorder();

    await runner.openPr(PR);

    // une seule création, aux arguments fixes, derrière le préfixe
    expect(calls.filter((a) => a.includes('create'))).toEqual([
      [...PREFIX, 'gh', 'pr', 'create', '--base', 'main', '--head', 'feat/x', '--title', PR.title, '--body-file', path.join(OUT, 'pr-body.md')],
    ]);
    // le corps ne devient jamais un argument
    expect(calls.flat().filter((a) => a.includes('delete-branch') || a.includes('Closes'))).toEqual([]);
  });

  it('chaque commande lancée est dans DIRECT_GIT ou DIRECT_GH, et aucune ne fusionne', async () => {
    const { calls, runner } = recorder();
    const allowed = [...DIRECT_GIT.map((c) => `git ${c}`), ...DIRECT_GH.map((c) => `gh ${c.join(' ')}`)];

    await runner.openPr(PR);

    // témoin : quelque chose a été lancé
    expect(calls.length).toBeGreaterThan(0);
    // rien hors de la liste fermée
    expect(calls.map(subOf).filter((s) => !allowed.includes(s))).toEqual([]);
    // jamais une fusion (gh pr merge, git merge, --auto, --merge)
    expect(calls.flat().filter((a) => a.includes('merge') || a === '--auto')).toEqual([]);
  });

  // La PR de la branche est déjà ouverte : elle est reprise telle quelle, jamais modifiée.
  it('une PR OPEN de la branche : seulement le push et gh pr view, ni création ni retouche de la PR', async () => {
    const open = JSON.stringify({ number: 9, url: 'u', title: 'Autre titre', state: 'OPEN', baseRefName: 'main', headRefName: 'feat/x' });
    const calls: string[][] = [];
    const launch: Launch = async (argv) => {
      calls.push(argv);
      return { exit: 0, stdout: argv.includes('view') ? open : '', stderr: '' };
    };

    await directRunner({ dir: DIR, out: OUT, prefix: PREFIX, launch }).openPr(PR);

    // témoin : la PR a bien été cherchée
    expect(calls.map(subOf)).toContain('gh pr view');
    // rien d'autre que le push et la lecture : ni gh pr create, ni gh pr edit
    expect(calls.map(subOf).filter((s) => s !== 'git push' && s !== 'gh pr view')).toEqual([]);
  });

  // Le distant refuse le push (pas en avance rapide) : rien ne doit le forcer ensuite.
  it('push refusé : l’échec rendu, rien d’autre lancé après', async () => {
    const { calls, runner } = recorder((argv) => (argv.includes('push') ? 1 : 0));

    const result = await runner.openPr(PR);

    // l'échec est rendu
    expect(result.ok).toBe(false);
    // le push seul a été lancé : ni second push, ni gh
    expect(calls).toEqual([PUSH]);
  });
});

describe('openPr : une base ou une branche qui n’est pas un ref sûr est refusée sans rien lancer', () => {
  // Une option à la place d'une branche deviendrait un argument de gh ou de git.
  it('une branche ou une base qui commence par « - » : refusée, rien lancé', async () => {
    const { calls, runner } = recorder();

    const branch = await runner.openPr({ ...PR, branch: '--upload-pack=touch pwned' });
    const base = await runner.openPr({ ...PR, base: '--repo=evil/x' });

    // la branche option : refusée
    expect(branch.ok).toBe(false);
    // la base option : refusée
    expect(base.ok).toBe(false);
    // sans que rien soit lancé, pas même le push
    expect(calls).toEqual([]);
  });
});
